// =====================================================================================
// AuthMigrationPanel.jsx — 管理員專用：一次性帳號轉換 + 忘記密碼處理說明
// 放在「帳號管理」頁面最上方，只有 role === '0' 才渲染。
// =====================================================================================
import React, { useState } from 'react';
import { migrateAllAccounts, toAuthEmail } from './authBridge.js';

const STATUS_LABEL = {
  created: { text: '已建立', cls: 'bg-emerald-100 text-emerald-700' },
  exists: { text: '已存在', cls: 'bg-sky-100 text-sky-700' },
  'exists-different-password': { text: '已存在（密碼與名冊不同，以帳號為準）', cls: 'bg-amber-100 text-amber-700' },
  'rate-limited': { text: '頻率限制，請稍後再按一次', cls: 'bg-rose-100 text-rose-700' },
};

const downloadJson = (obj, filename) => {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export default function AuthMigrationPanel({ app, db, mainDocRef, employees = [], currentUser }) {
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState('');
  const [lookupId, setLookupId] = useState('');

  if (currentUser?.role !== '0') return null;

  const pendingCount = employees.filter(
    (e) => !e.isSeparator && !e.isNightClinic && typeof e.password === 'string' && e.password !== ''
  ).length;

  const run = async () => {
    if (!window.confirm(
      `即將為 ${pendingCount} 位仍有舊密碼的同仁建立 Firebase 登入帳號，完成後會刪除名冊中的明文密碼。\n` +
      '開始前會自動下載一份名冊備份檔，請妥善保存。\n\n確定開始？'
    )) return;
    setRunning(true);
    setRows([]);
    setSummary('');
    try {
      const { backup, results, stoppedEarly } = await migrateAllAccounts({
        app, db, mainDocRef,
        onProgress: (row) => setRows((prev) => [...prev, row]),
      });
      downloadJson(backup, `roster-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.json`);
      const ok = results.filter((r) => r.status === 'created' || r.status.startsWith('exists')).length;
      setSummary(
        stoppedEarly
          ? `已處理 ${ok} 人，因 Firebase 頻率限制中斷。請等 1 小時後再按一次「開始轉換」，已完成者會自動略過。`
          : `完成！共處理 ${results.length} 人，成功 ${ok} 人。名冊中的明文密碼已移除。`
      );
    } catch (e) {
      console.error(e);
      setSummary(`轉換失敗：${e.message || e}`);
    } finally {
      setRunning(false);
    }
  };

  const lookupEmp = employees.find((e) => e.id === lookupId.trim().toUpperCase());

  return (
    <div className="bg-white border rounded-3xl p-5 mb-6 shadow-sm space-y-5">
      {/* 一次性帳號轉換 */}
      <section>
        <h3 className="font-black text-gray-800 mb-1">🔐 登入帳號轉換（Firebase Auth）</h3>
        <p className="text-xs text-gray-500 mb-3">
          尚有 <b className="text-blue-600">{pendingCount}</b> 位同仁的密碼仍以明文存在名冊中。
          轉換後同仁照原本的密碼登入即可；尚未設定密碼的同仁，首次登入輸入的密碼即成為新密碼。
        </p>
        <button
          onClick={run}
          disabled={running || pendingCount === 0}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-black disabled:opacity-40"
        >
          {running ? '轉換中…' : pendingCount === 0 ? '已全部轉換完成' : '開始轉換'}
        </button>
        {summary && <div className="mt-3 text-sm font-bold text-gray-700">{summary}</div>}
        {rows.length > 0 && (
          <div className="mt-3 max-h-64 overflow-y-auto border rounded-xl">
            <table className="w-full text-xs">
              <tbody>
                {rows.map((r) => {
                  const s = STATUS_LABEL[r.status] || { text: r.status, cls: 'bg-gray-100 text-gray-600' };
                  return (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="p-2 font-mono">{r.id}</td>
                      <td className="p-2">{r.name}</td>
                      <td className="p-2 text-right">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${s.cls}`}>{s.text}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 忘記密碼處理 */}
      <section className="border-t pt-4">
        <h3 className="font-black text-gray-800 mb-1">🔑 同仁忘記密碼</h3>
        <p className="text-xs text-gray-500 mb-2">
          登入頁會提示「忘記密碼請聯絡門診組長」。組長轉告管理員後，依下列步驟處理：
        </p>
        <ol className="text-xs text-gray-600 list-decimal ml-5 space-y-1 mb-3">
          <li>輸入該同仁員編，複製下方的登入帳號。</li>
          <li>開啟 Firebase 主控台 → Authentication → 使用者，貼上帳號搜尋，刪除該使用者。</li>
          <li>通知同仁：下次登入時輸入的密碼，就會成為新密碼。（班表、績效等資料都不受影響）</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value.toUpperCase())}
            placeholder="員編"
            className="border-2 rounded-xl px-3 py-1.5 text-sm font-mono w-32"
          />
          {lookupId && (
            <>
              <code className="text-sm bg-gray-100 px-2 py-1 rounded-lg">{toAuthEmail(lookupId)}</code>
              <span className="text-xs text-gray-500">{lookupEmp ? lookupEmp.name : '（名冊中查無此員編）'}</span>
              <button
                onClick={() => navigator.clipboard?.writeText(toAuthEmail(lookupId))}
                className="px-3 py-1.5 rounded-xl bg-gray-800 text-white text-xs font-bold"
              >
                複製帳號
              </button>
              <a
                href="https://console.firebase.google.com/project/pharmacy-scheduling-e20ad/authentication/users"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold"
              >
                開啟 Firebase 主控台
              </a>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
