// =====================================================================================
// authBridge.js — 藥劑部班表系統：改用 Firebase Authentication（Email/密碼）
// -------------------------------------------------------------------------------------
// 設計重點
//  1. 同仁照舊輸入「員編 + 原本的密碼」，程式在背後轉成：
//       email    = 員編 + "@ylh.gov.tw"（醫院真實信箱）  例：Y00329@ylh.gov.tw
//       password = 原密碼 + AUTH_PWD_SUFFIX         例：1234#rx-auth（滿足 Firebase 至少 6 碼）
//  2. 首次登入（或管理員在 Firebase 主控台刪除帳號後）→ 輸入的密碼自動成為新密碼。
//     忘記密碼 → 同仁聯絡門診組長，由管理員在 Firebase 主控台刪除帳號，同仁下次登入輸入的密碼即為新密碼。
//  3. 過渡期：roster 裡仍留有舊明文密碼的人，必須輸入舊密碼才能建立帳號；
//     建立成功後自動把該員的明文密碼欄位刪除。
//  4. AUTH_EMAIL_DOMAIN 與 AUTH_PWD_SUFFIX 之後「門診績效系統」也會共用，請勿任意更改，
//     否則所有人都會無法登入。
// =====================================================================================

import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  setPersistence,
  browserSessionPersistence,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import { getDoc, runTransaction } from 'firebase/firestore';

export const AUTH_EMAIL_DOMAIN = 'ylh.gov.tw';
export const AUTH_PWD_SUFFIX = '#rx-auth';

export const toAuthEmail = (empId) => `${String(empId).trim().toUpperCase()}@${AUTH_EMAIL_DOMAIN}`;
export const fromAuthEmail = (email) =>
  email && email.toLowerCase().endsWith(`@${AUTH_EMAIL_DOMAIN}`) ? email.split('@')[0].toUpperCase() : null;
export const toAuthPassword = (pwd) => `${pwd}${AUTH_PWD_SUFFIX}`;

const getCampus = (emp) => (emp && emp.campus ? emp.campus : '斗六');
const SIGNIN_FAILED = new Set([
  'auth/invalid-credential',
  'auth/invalid-login-credentials',
  'auth/user-not-found',
  'auth/wrong-password',
]);

const friendlyError = (e) => {
  switch (e?.code) {
    case 'auth/too-many-requests':
      return '嘗試次數過多，請稍候幾分鐘再試。';
    case 'auth/network-request-failed':
      return '網路連線異常，請確認網路後再試。';
    case 'auth/operation-not-allowed':
      return '系統尚未啟用 Email/密碼登入，請聯絡管理員。';
    case 'auth/expired-action-code':
      return '重設連結已過期，請回登入頁重新申請。';
    case 'auth/invalid-action-code':
      return '重設連結無效或已使用過，請回登入頁重新申請。';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return '密碼不符合系統規則，請換一組密碼。';
    default:
      console.error('[authBridge]', e);
      return '登入時發生錯誤，請重新嘗試。';
  }
};

/** 同一台公用電腦輪流使用：關閉分頁/瀏覽器即登出，重新整理則保持登入。 */
export async function initAuthPersistence(auth) {
  try {
    await setPersistence(auth, browserSessionPersistence);
  } catch (e) {
    console.warn('[authBridge] setPersistence 失敗：', e);
  }
}

/** 從 roster 的 employees 陣列中，移除指定員編的明文密碼欄位。 */
async function clearLegacyPasswords(db, mainDocRef, ids) {
  const idSet = new Set(ids);
  if (idSet.size === 0) return;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mainDocRef);
    if (!snap.exists()) return;
    const employees = snap.data().employees || [];
    const next = employees.map((e) => {
      if (!idSet.has(e.id)) return e;
      // eslint-disable-next-line no-unused-vars
      const { password, ...rest } = e;
      return { ...rest, authMigrated: true };
    });
    tx.set(mainDocRef, { employees: next }, { merge: true });
  });
}

/**
 * 同仁登入。
 * @returns {Promise<{ok: boolean, msg?: string, emp?: object, firstTime?: boolean}>}
 */
export async function loginEmployee({ auth, db, mainDocRef, empId, pwd }) {
  const id = String(empId || '').trim().toUpperCase();
  if (!id) return { ok: false, msg: '請輸入員編！' };
  if (!pwd) return { ok: false, msg: '請輸入密碼！' };

  // 1) 讀取雲端最新名冊，確認員編存在且可登入
  let emp;
  try {
    const snap = await getDoc(mainDocRef);
    const employees = snap.exists() ? snap.data().employees || [] : [];
    emp = employees.find((e) => e.id === id && !e.isSeparator && !e.isNightClinic);
  } catch (e) {
    return { ok: false, msg: friendlyError(e) };
  }
  if (!emp) return { ok: false, msg: '無此員編權限。' };
  if (getCampus(emp) === '虎尾') return { ok: false, msg: '此帳號屬於虎尾院區，目前未開放登入系統。' };

  const email = toAuthEmail(id);
  const authPwd = toAuthPassword(pwd);

  // 2) 一般登入
  try {
    await signInWithEmailAndPassword(auth, email, authPwd);
    return { ok: true, emp, firstTime: false };
  } catch (e) {
    if (!SIGNIN_FAILED.has(e.code)) return { ok: false, msg: friendlyError(e) };
  }

  // 3) 登入失敗：可能是密碼錯，也可能是還沒有帳號（首次登入／被管理員刪除重設）
  const legacy = typeof emp.password === 'string' ? emp.password : '';
  if (legacy && legacy !== pwd) return { ok: false, msg: '密碼錯誤！' };

  try {
    await createUserWithEmailAndPassword(auth, email, authPwd);
  } catch (e) {
    if (e.code === 'auth/email-already-in-use') return { ok: false, msg: '密碼錯誤！' };
    return { ok: false, msg: friendlyError(e) };
  }

  // 4) 帳號建立成功 → 刪除舊的明文密碼欄位
  if ('password' in emp) {
    try {
      await clearLegacyPasswords(db, mainDocRef, [id]);
    } catch (e) {
      console.warn('[authBridge] 清除舊密碼欄位失敗（不影響登入）：', e);
    }
  }
  // eslint-disable-next-line no-unused-vars
  const { password, ...cleanEmp } = emp;
  return { ok: true, emp: { ...cleanEmp, authMigrated: true }, firstTime: true };
}

/** 登出。登出後 onAuthStateChanged 會收到 null，由 App 自動改回匿名登入以瀏覽公開頁面。 */
export async function logoutEmployee(auth) {
  await signOut(auth);
}

/** 同仁自行修改密碼（需輸入舊密碼）。 */
export async function changeOwnPassword(auth, oldPwd, newPwd) {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return { ok: false, msg: '請先登入。' };
  if (!newPwd) return { ok: false, msg: '請輸入新密碼。' };
  try {
    const cred = EmailAuthProvider.credential(user.email, toAuthPassword(oldPwd));
    await reauthenticateWithCredential(user, cred);
    await updatePassword(user, toAuthPassword(newPwd));
    return { ok: true };
  } catch (e) {
    if (SIGNIN_FAILED.has(e.code)) return { ok: false, msg: '舊密碼錯誤！' };
    return { ok: false, msg: friendlyError(e) };
  }
}

/**
 * 管理員一次性「帳號轉換」：把 roster 裡所有仍有明文密碼的人，建立成 Firebase Auth 帳號，
 * 成功後刪除明文密碼。可重複執行（已轉換者會自動略過）。
 * 使用「第二個 Firebase App 實例」建立帳號，管理員自己的登入狀態不受影響。
 *
 * @param {object} p
 * @param {import('firebase/app').FirebaseApp} p.app  主程式的 Firebase app
 * @param {*} p.db
 * @param {*} p.mainDocRef
 * @param {(row: object) => void} [p.onProgress]  每處理一人回報一次
 * @returns {Promise<{backup: object[], results: object[], stoppedEarly: boolean}>}
 */
export async function migrateAllAccounts({ app, db, mainDocRef, onProgress = () => {} }) {
  const snap = await getDoc(mainDocRef);
  const employees = snap.exists() ? snap.data().employees || [] : [];
  const backup = JSON.parse(JSON.stringify(employees)); // 轉換前完整備份

  const secondary =
    getApps().find((a) => a.name === 'auth-migration') || initializeApp(app.options, 'auth-migration');
  const secAuth = getAuth(secondary);

  const targets = employees.filter(
    (e) => !e.isSeparator && !e.isNightClinic && typeof e.password === 'string' && e.password !== ''
  );

  const results = [];
  const doneIds = [];
  let stoppedEarly = false;

  for (const emp of targets) {
    const email = toAuthEmail(emp.id);
    const authPwd = toAuthPassword(emp.password);
    let status;
    try {
      await createUserWithEmailAndPassword(secAuth, email, authPwd);
      status = 'created';
      doneIds.push(emp.id);
    } catch (e) {
      if (e.code === 'auth/email-already-in-use') {
        try {
          await signInWithEmailAndPassword(secAuth, email, authPwd);
          status = 'exists';
        } catch {
          status = 'exists-different-password';
        }
        doneIds.push(emp.id); // 帳號已存在，以 Firebase Auth 為準，明文密碼一律移除
      } else if (e.code === 'auth/too-many-requests') {
        status = 'rate-limited';
        stoppedEarly = true;
      } else {
        status = `error:${e.code || e.message}`;
      }
    }
    try {
      await signOut(secAuth);
    } catch {
      /* ignore */
    }
    const row = { id: emp.id, name: emp.name, email, status };
    results.push(row);
    onProgress(row);
    if (stoppedEarly) break;
    await new Promise((r) => setTimeout(r, 400)); // 放慢速度，避免觸發 Firebase 建帳號頻率限制
  }

  await clearLegacyPasswords(db, mainDocRef, doneIds);
  return { backup, results, stoppedEarly };
}
