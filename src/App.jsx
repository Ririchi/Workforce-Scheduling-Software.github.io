import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { initAuthPersistence, loginEmployee, logoutEmployee, fromAuthEmail } from './authBridge.js';
import AuthMigrationPanel from './AuthMigrationPanel.jsx';
import { getFirestore, doc, setDoc, getDoc, getDocs, onSnapshot, collection, query, updateDoc, deleteDoc, runTransaction, deleteField } from 'firebase/firestore';
import {
  Home, UserCog, CalendarRange, ArrowLeftRight, Clock, LayoutGrid, Download, Upload, LogIn, LogOut,
  GripVertical, Plus, Trash2, Save, UserPlus, AlertCircle, Calendar as CalendarIcon, CheckCircle2,
  XCircle, Undo2, Redo2, Copy, FileText, SeparatorHorizontal, Info, ChevronLeft, ChevronRight, PaintBucket,
  RefreshCcw, Eye, EyeOff, ShieldCheck, ShieldAlert, BarChart3, History, Search, Check, X, ClipboardList, MessageSquare, User, Circle, Settings, Dice5, Lock, TrendingUp, KeyRound as ResetPasswordIcon, Link as LinkIcon, ChevronDown, ChevronUp
} from 'lucide-react';
import RotationView from './RotationView.jsx';

// --- 常數定義與初始資料 ---
// 版本記錄：V1.9 - 修正多人並發資料覆蓋問題、Firestore 依月份分文件儲存、員工自助改密碼
const WEEKDAYS_MAP = ["日", "一", "二", "三", "四", "五", "六"];
const PALETTE = [
  { name: '白', class: 'bg-white'},
  { name: '黃', class: 'bg-yellow-200' },
  { name: '藍', class: 'bg-blue-200' },
  { name: '綠', class: 'bg-green-200' },
  { name: '紫', class: 'bg-purple-200' },
  { name: '週六橘', class: 'bg-[#FFB366]' },
  { name: '週日粉', class: 'bg-[#FFB3D9]' }
];

const INITIAL_EMPLOYEES = [
  { id: "Y04409", name: "謝承穎", role: "0", labor: "N" },
  { id: "SEP1", isSeparator: true },
  { id: "Y06100", name: "陳麗珺", role: "0", labor: "N" },
  { id: "Y00243", name: "黃永成", role: "1", labor: "N" },
  { id: "SEP2", isSeparator: true },
  { id: "Y00326", name: "沈倩如", role: "1", labor: "Y" },
  { id: "Y08215", name: "王玟璇", role: "1", labor: "Y" },
  { id: "SEP_NC", isSeparator: true },
  { id: "E1", name: "夜診18", role: "2", labor: "N", isNightClinic: true },
  { id: "E2", name: "夜診18.5", role: "2", labor: "N", isNightClinic: true },
  { id: "E3", name: "夜診支援", role: "2", labor: "N", isNightClinic: true }
];

const INITIAL_SHIFTS = [
  { id: "S1", name: "DI", code: "1", isRegular: "Y", regularDays: ["一", "二", "三", "四", "五"] },
  { id: "S2", name: "B8", code: "1", isRegular: "Y", regularDays: ["一", "二", "三", "四", "五"] },
  { id: "S3", name: "例", code: "-3", isRegular: "Y", regularDays: ["六", "日"] },
  { id: "S4", name: "國", code: "-2", isRegular: "Y", regularDays: ["國"] }
];

const INITIAL_PERSON_DAY_RULES = [
  { id: 1, pattern: '/5', value: '0', mode: 'suffix' },
  { id: 2, pattern: '/6', value: '0', mode: 'suffix' },
  { id: 3, pattern: '/7', value: '0', mode: 'suffix' },
  { id: 4, pattern: 'B4(國)', value: '0.5', mode: 'exact' },
  { id: 5, pattern: 'B4', value: '0.5', mode: 'exact' },
  { id: 6, pattern: 'B4#', value: '0.5', mode: 'exact' },
  { id: 7, pattern: 'SL', value: '0.5', mode: 'exact' },
  { id: 8, pattern: 'SL#', value: '0.5', mode: 'exact' },
  { id: 9, pattern: '/1', value: '0.5', mode: 'suffix' },
  { id: 10, pattern: '/2', value: '0.5', mode: 'suffix' },
  { id: 11, pattern: '/3', value: '0.5', mode: 'suffix' },
  { id: 12, pattern: '/4', value: '0.5', mode: 'suffix' }
];

// 💡 各班別上班時段參考表：不需登入即可檢視，管理員可編輯
const INITIAL_SHIFT_TIME_TABLE = [
  {
    id: 'sec-1', title: '門急診作業',
    rows: [
      { id: 'r1', name: '黃', start: '7:00', rest: '11:00-11:30', end: '15:30', hours: '8' },
      { id: 'r2', name: '紅', start: '8:30', rest: '12:30-13:30', end: '17:30', hours: '8' },
      { id: 'r3', name: '藍', start: '7:30', rest: '12:00-12:30', end: '16:00', hours: '8' },
      { id: 'r4', name: '磨粉', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r5', name: 'B9班', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r6', name: 'B8班', start: '7:30', rest: '12:30-13:30', end: '16:30', hours: '8' },
      { id: 'r7', name: '發1', start: '8:00', rest: '11:30-12:30', end: '17:00', hours: '8' },
      { id: 'r8', name: '發2', start: '9:00', rest: '12:30-13:30', end: '18:00', hours: '8' },
      { id: 'r9', name: 'CK1', start: '8:00', rest: '11:30-12:30', end: '17:00', hours: '8' },
      { id: 'r10', name: 'CK2', start: '9:00', rest: '12:30-13:30', end: '18:00', hours: '8' },
      { id: 'r11', name: 'V8', start: '8:00', rest: '11:30-12:30', end: '17:00', hours: '8' },
      { id: 'r12', name: 'DI', start: '8:00', rest: '12:00-13:00', end: '17:00', hours: '8' }
    ]
  },
  {
    id: 'sec-2', title: '住診作業',
    rows: [
      { id: 'r13', name: 'U', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r14', name: 'U81', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r15', name: 'U82', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r16', name: 'U83', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r17', name: 'U84', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r18', name: 'U85', start: '8:00', rest: '12:30-13:30', end: '17:00', hours: '8' },
      { id: 'r19', name: 'U85-2', start: '8:00', rest: '11:30-12:30', end: '17:00', hours: '8' },
      { id: 'r20', name: 'U91', start: '9:00', rest: '12:00-13:00', end: '18:00', hours: '8' },
      { id: 'r21', name: 'U92', start: '9:00', rest: '12:30-13:30', end: '18:00', hours: '8' },
      { id: 'r22', name: 'U7.5', start: '7:30', rest: '11:30-12:30', end: '16:30', hours: '8' },
      { id: 'r23', name: 'U86', start: '8:00', rest: '12:00-13:00', end: '17:00', hours: '8' }
    ]
  },
  {
    id: 'sec-3', title: '假日/大小夜',
    rows: [
      { id: 'r24', name: 'SD/HD', start: '7:00', rest: '無', end: '15:00', hours: '8' },
      { id: 'r25', name: 'HL/7.5-15.5', start: '7:30', rest: '無', end: '15:30', hours: '8' },
      { id: 'r26', name: 'SA1/HA1', start: '15:00', rest: '無', end: '23:00', hours: '8' },
      { id: 'r27', name: 'SA2/HA2', start: '15:00', rest: '無', end: '23:00', hours: '8' },
      { id: 'r28', name: 'P/SP/HP', start: '23:00', rest: '無', end: '7:00', hours: '8' },
      { id: 'r29', name: 'SL/B4', start: '8:30', rest: '無', end: '12:30', hours: '4' },
      { id: 'r30', name: 'A1', start: '14:30', rest: '17:30-18:00', end: '23:00', hours: '8' },
      { id: 'r31', name: 'A2', start: '14:30', rest: '17:00-17:30', end: '23:00', hours: '8' },
      { id: 'r32', name: 'A3', start: '14:30', rest: '17:30-18:00', end: '23:00', hours: '8' }
    ]
  }
];

// Firebase 配置
const firebaseConfig = {
  apiKey: "AIzaSyApEBgpAFaytqPBtPTEXE-fr8o4LdzKzPA",
  authDomain: "pharmacy-scheduling-e20ad.firebaseapp.com",
  projectId: "pharmacy-scheduling-e20ad",
  storageBucket: "pharmacy-scheduling-e20ad.firebasestorage.app",
  messagingSenderId: "779276168089",
  appId: "1:779276168089:web:c57dfd4db57beef3804108",
  measurementId: "G-BVDVEYZEDT"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
// =====================================================================================
// 💡 測試專用開關：
//    - 留空字串 "" → 正式環境行為（optional __app_id 或固定 'pharmacy-system-v1-8'）
//    - 填入例如 "pharmacy-system-TEST" → 不論在哪個環境測試，永遠固定使用這個路徑，
//      跟正式資料(pharmacy-system-v1-8)完全隔開，也不會受測試平台隨機注入的 __app_id 影響，
//      你可以直接去 Firebase Console 找 artifacts/pharmacy-system-TEST/... 這個固定路徑確認資料
//    測試完成、準備上線前，記得改回空字串 "" 再推上 GitHub！
// =====================================================================================
const FORCE_APP_ID_FOR_TESTING = "";

const rawAppId = FORCE_APP_ID_FOR_TESTING || (typeof __app_id !== 'undefined' ? __app_id : 'pharmacy-system-v1-8');
// 💡 修正：某些執行環境注入的 __app_id 本身可能帶有 "/" 或其他不能出現在 Firestore
// 文件路徑中的字元（例如 "c_xxx_src/App.jsx-489"），若直接拿來當路徑片段，
// Firestore 會把它誤判成多一層路徑，導致 "Invalid document reference... has 7" 之類的錯誤。
// 這裡統一把危險字元換成底線，確保 appId 永遠只是「單一路徑片段」。
const appId = rawAppId.replace(/[\/\s]+/g, '_');
// 💡 方便除錯：打開瀏覽器 Console 就能立刻確認目前連到哪個路徑，
// 若這裡顯示的不是你預期的 appId，代表資料寫到別的地方去了
console.log('[藥劑部班表系統] 目前使用的 Firestore 資料路徑 appId =', appId);

// --- 輔助函數 ---
const cleanBundleData = (source) => {
  if (!source) return source;

  // 檢查是否有 daysToSwap 且是陣列
  if (source.isBundle && Array.isArray(source.daysToSwap)) {
    // 檢查第一個元素。如果字串中不包含 "-"，代表它是舊的純數字格式（例如 [28, 29]）
    if (source.daysToSwap.length > 0 && !String(source.daysToSwap[0]).includes('-')) {

      // 取得基準月份 (例如 "2026-06")
      const monthPrefix = source.date ? source.date.substring(0, 7) : '2026-06'; 

      // 【舊轉新】自動把 [28, 29] 升級成 ["2026-06-28", "2026-06-29"]
      source.daysToSwap = source.daysToSwap.map(d => `${monthPrefix}-${String(d).padStart(2, '0')}`);
    }
  }
  return source;
};

const deepClone = (obj) => {
  if (!obj) return obj;
  return JSON.parse(JSON.stringify(obj));
};

// 💡 容錯版 JSON 解析：還原備份檔時，很常遇到「檔案完全沒被使用者動過，
// 但被作業系統/編輯器/雲端同步工具重新存檔」導致多了看不見的 BOM 字元、
// 或是多了一個結尾逗號（trailing comma），這些狀況嚴格來說都不是合法 JSON，
// 但內容其實完全沒問題，這裡自動修正這兩種最常見的狀況再解析，避免使用者反覆卡關。
const safeJSONParse = (text) => {
  let cleaned = text;
  // 1. 去除檔案開頭可能存在的 UTF-8 BOM (\uFEFF)
  if (cleaned.charCodeAt(0) === 0xFEFF) cleaned = cleaned.slice(1);
  cleaned = cleaned.trim();
  try {
    return JSON.parse(cleaned);
  } catch (firstError) {
    // 2. 去除物件/陣列結尾多餘的逗號 (例如 "a": 1, } 或 [1, 2, ] )
    const withoutTrailingCommas = cleaned.replace(/,(\s*[}\]])/g, '$1');
    try {
      return JSON.parse(withoutTrailingCommas);
    } catch (secondError) {
      // 兩種修正都救不回來，把原始錯誤丟出去，讓呼叫端顯示詳細訊息方便排查
      throw firstError;
    }
  }
};


const isCycleEnd = (dateStr) => {
  if (!dateStr) return false;
  const baseEnd = new Date('2025-12-20').getTime();
  const target = new Date(dateStr).getTime();
  const diffDays = Math.round((target - baseEnd) / (1000 * 60 * 60 * 24));
  return diffDays >= 0 && diffDays % 14 === 0;
};

const parseROCTitle = (title) => {
  if (!title) return null;
  const cleanTitle = title.replace(/["' \s　\n\r]/g, '');
  const match = cleanTitle.match(/(\d+)年(\d+)月/);
  if (match) {
    const year = parseInt(match[1]) + 1911;
    const month = match[2].padStart(2, '0');
    return `${year}-${month}`;
  }
  return null;
};

const toROCTitle = (currentMonth) => {
  if (!currentMonth) return "";
  const parts = currentMonth.split('-');
  if (parts.length < 2) return currentMonth;
  const year = parseInt(parts[0]) - 1911;
  const month = parseInt(parts[1]);
  return `${year}年${month}月`;
};

// 💡 院區：沒有 campus 欄位的既有員工一律視為「斗六」；只有「斗六」可登入、並出現在排班/預假/報表/換班等畫面。
// 「虎尾」員工只存在帳號管理名冊（作為員工資料建置用）。
const getCampus = (emp) => (emp && emp.campus) ? emp.campus : '斗六';
const getIsNightClinic = (emp) => {
  if (!emp) return false;
  return (
    emp.isNightClinic === true || 
    (emp.name && emp.name.includes("夜診")) || 
    (emp.id && (emp.id === "E1" || emp.id === "E2" || emp.id === "E3"))
  );
};

// --- 通用小組件 ---

// =====================================================================================
// KPI 表（每日 KPI 數量，依上班天數換算）／班別統計共用的小工具
// =====================================================================================
const KPI_FIELDS = [
  { key: 'err', label: '調劑錯誤' },
  { key: 'prob', label: '問處/主動建議' },
  { key: 'edu', label: '衛教' },
  { key: 'consult', label: '諮詢' },
];
const DEFAULT_KPI_ITEMS = [
  { id: 'k-clin-sub', name: '臨床藥師代班', err: '', prob: 2, edu: '', consult: 0.6 },
  { id: 'k-u81', name: 'U81', err: 0.16, prob: 4, edu: '', consult: 2 },
  { id: 'k-u82', name: 'U82', err: 0.16, prob: 4, edu: '', consult: 2 },
  { id: 'k-u83', name: 'U83', err: 0.4, prob: 2, edu: 2, consult: 0.6 },
  { id: 'k-u84', name: 'U84', err: 0.4, prob: 1, edu: 2, consult: 0.3 },
  { id: 'k-u85', name: 'U85', err: 0.4, prob: 2, edu: 2, consult: 0.6 },
  { id: 'k-u86', name: 'U86', err: 0.2, prob: 2, edu: 2, consult: 0.6 },
  { id: 'k-u852', name: 'U85-2', err: 0.4, prob: 0.4, edu: 0, consult: 0.6 },
  { id: 'k-u91', name: 'U91', err: 0.2, prob: '', edu: '', consult: '' },
  { id: 'k-u92', name: 'U92', err: 0.4, prob: 0.4, edu: '', consult: '' },
  { id: 'k-v8', name: 'V8', err: '', prob: 3, edu: '', consult: '' },
  { id: 'k-f1', name: '發1', err: 2, prob: '', edu: '', consult: '' },
  { id: 'k-f2', name: '發2', err: 2, prob: '', edu: '', consult: '' },
  { id: 'k-ck1', name: 'CK1', err: 2, prob: '', edu: '', consult: '' },
  { id: 'k-ck2', name: 'CK2', err: 2, prob: '', edu: '', consult: '' },
  { id: 'k-di', name: 'DI', err: '', prob: '', edu: '', consult: 5 },
  { id: 'k-night', name: '大夜', err: '', prob: '', edu: 3, consult: '' },
  { id: 'k-u', name: 'U', err: '', prob: '', edu: 2, consult: '' },
  { id: 'k-b75', name: 'B7.5', err: 1, prob: '', edu: '', consult: '' },
];
const normKpiName = (n) => String(n || '').trim().replace(/班$/, '');
// 「各班別上班時段」的班別名稱可寫成 A/B，逐一拆開去比對 KPI 名稱
const rowNameTokens = (name) => String(name || '').split(/[\/、,，]/).map(normKpiName).filter(Boolean);
const kpiMatchesRow = (kpiName, rowName) => rowNameTokens(rowName).includes(normKpiName(kpiName));
const kpiNum = (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };

// 班別統計：欄位順序（臨床藥師代班 → …）
const STAT_COLS = ['臨床藥師代班', 'U81', 'U82', 'U83', 'U84', 'U85', 'U86', 'U85-2', 'U91', 'U92', 'V8', 'CK/發藥', 'DI', '大夜', 'U', 'B7.5'];
const CK_NAMES = ['發1', '發2', 'CK1', 'CK2'];
const CLINICAL_U81_ID = 'Y03129'; // 只有他上 U81 不算代班
const CLINICAL_U82_ID = 'Y05306'; // 只有他上 U82 不算代班
// 依班表代碼分類（忽略 #、(國)、/數字 等後綴）；不在統計範圍的回傳 null
const classifyStatShift = (rawStr, emp) => {
  const base = String(rawStr || '').split('/')[0].replace(/\(國\)|（國）|#/g, '').trim();
  if (!base || ['-', '例', '休'].includes(base)) return null;
  if (base === 'U81') return String(emp.id) === CLINICAL_U81_ID ? 'U81' : '臨床藥師代班';
  if (base === 'U82') return String(emp.id) === CLINICAL_U82_ID ? 'U82' : '臨床藥師代班';
  if (/^S?P$/.test(base)) return '大夜';
  if (CK_NAMES.includes(base)) return 'CK/發藥';
  if (STAT_COLS.includes(base)) return base;
  return null;
};

// 換班涉及的日期（單日或整段）
const getSwapDates = (req) => {
  if (req.isBundle && Array.isArray(req.daysToSwap)) return req.daysToSwap.map(d => String(d)).filter(d => d.includes('-'));
  return req.date ? [req.date] : [];
};
const localDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const NavButton = ({ id, label, icon: Icon, colorClass, active, onClick, hasDot }) => (
  <button
    onClick={() => onClick(id)}
    className={`relative flex items-center px-3 py-1.5 text-xs font-bold transition-all shadow-sm ${
      active ? `${colorClass} text-black ring-1 ring-black scale-105` : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
    } rounded-md`}
  >
    <Icon className="w-3 h-3 mr-1" />
    {label}
    {hasDot && (
      <span className="absolute -top-1 -right-1 flex h-3 w-3">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-3 w-3 bg-red-600"></span>
      </span>
    )}
  </button>
);

const Modal = ({ isOpen, onClose, onConfirm, title, message, confirmText = "確定", cancelText = "取消", type = "danger", children }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[700] flex items-center justify-center bg-black bg-opacity-50 p-4 font-sans backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 animate-in zoom-in duration-200">
        <div className={`flex items-center mb-4 ${type === 'danger' ? 'text-red-600' : 'text-blue-600'}`}>
          <AlertCircle className="w-6 h-6 mr-2" />
          <h3 className="text-lg font-bold">{title}</h3>
        </div>
        {message && <div className="text-gray-600 mb-6 text-sm whitespace-pre-wrap leading-relaxed">{message}</div>}
        {children}
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} className="px-4 py-2 text-sm font-bold text-gray-400 hover:bg-gray-100 rounded-xl transition-all">取消</button>
          <button onClick={onConfirm} className={`px-4 py-2 text-sm font-bold text-white rounded-xl shadow-lg transition-all ${type === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
};

const SwapRequestModal = ({ isOpen, onClose, onConfirm, data, setIsModalOpen, handleSwapBack, schedule, currentMonth }) => {
  if (!isOpen || !data) return null;
  const isBundle = data.isBundle;

  return (
    <div className="fixed inset-0 z-[600] flex items-center justify-center bg-black bg-opacity-60 p-4 font-sans backdrop-blur-md">
      <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full overflow-hidden animate-in slide-in-from-bottom duration-300">
        <div className="bg-gradient-to-r from-cyan-600 to-blue-700 p-6 text-white text-center">
          <ArrowLeftRight className="mx-auto mb-2" size={32}/>
          <h3 className="text-xl font-black">換班申請</h3>
          {isBundle && <span className="inline-block mt-1 bg-yellow-400 text-blue-900 text-[10px] px-2 py-0.5 rounded-full font-black animate-pulse">整段換班</span>}
          <p className="text-blue-100 text-xs mt-1">需經所有參與人員與組長核定</p>
        </div>

        <div className="p-6 space-y-4">
          <div className="text-center bg-gray-50 p-3 rounded-2xl border border-dashed font-bold text-blue-800">
            {isBundle ? `${data.startDate} ~ ${data.endDate}` : `${data.date} (${data.dayOfWeek})`}
          </div>

          {/* 需求 1：呈現更換班別內容 A -> B */}
          {isBundle && schedule && currentMonth ? (
            <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest pl-1">每日換班對照明細 (顯示換班後的結果)</label>
              <div className="rounded-xl border border-gray-200 overflow-hidden shadow-sm">
                <table className="w-full text-center text-xs bg-white">
                  <thead className="bg-gray-100 text-gray-600 border-b border-gray-200 sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-1 font-bold">日期</th>
                      {data.participants.map(p => (
                        <th key={p.id} className="py-2 px-1 font-bold">{p.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.daysToSwap.map((dayStr) => {
                      // 1. 從 "YYYY-MM-DD" 中切出正確的 "YYYY-MM" (動態支援跨月/跨年)
                      const targetMonth = dayStr.substring(0, 7); 

                      // 2. 從 "YYYY-MM-DD" 中切出純數字的「日」(例如 "24" -> 24)
                      const dayNum = Number(dayStr.split('-')[2]);

                      return (
                        <tr key={dayStr} className="hover:bg-blue-50/50 transition-colors">
                          {/* 畫面維持顯示乾淨的數字：例如 24日 */}
                          <td className="py-2 font-black text-gray-500 bg-gray-50/50 border-r border-gray-100 w-12">{dayNum}日</td>
                          {data.participants.map((p, idx) => {
                            // 3. 💡 將原本的 [currentMonth] 改為 [targetMonth]，並用 [dayNum] 抓班別
                            // 徹底解決跨月跨年時，班別抓錯月份的問題！
                            const shift = schedule[targetMonth]?.[p.name]?.[dayNum] || "-";

                            // 抓取換班後會獲得的新班別
                            const nextPerson = data.participants[(idx + 1) % data.participants.length];
                            const nextShift = schedule[targetMonth]?.[nextPerson.name]?.[dayNum] || "-";

                          return (
                            <td key={p.id} className="py-1.5 px-1">
                              <div className="flex flex-col items-center justify-center">
                                {/* 原本的班別，打上刪除線表示即將換出 */}
                                <span className="text-gray-400 line-through text-[9px] mb-0.5">{shift}</span>
                                {/* 換進來的新班別，高亮顯示 */}
                                <span className={`px-2 py-0.5 rounded font-black text-[11px] ${nextShift === '-' ? 'bg-gray-100 text-gray-400' : 'bg-blue-100 text-blue-700 shadow-sm border border-blue-200'}`}>
                                  {nextShift}
                                </span>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest pl-1">換班連鎖路徑</label>
              <div className="space-y-2">
                {data.participants.map((p, idx) => {
                  const nextPerson = data.participants[(idx + 1) % data.participants.length];
                  return (
                    <div key={idx} className="flex justify-between items-center bg-blue-50/50 p-3 rounded-2xl border border-blue-100/50">
                      <span className="font-black text-gray-700 text-sm">{p.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-gray-400 text-[11px] font-bold">({p.oldShift})</span>
                        <ArrowLeftRight size={10} className="text-blue-400" />
                        <span className="text-blue-700 font-black text-sm bg-white px-2 py-0.5 rounded-lg shadow-sm">
                          ({nextPerson.oldShift})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="p-6 pt-0 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {/* 需求 2 的一部分：若是單日換班，提供多人換班按鈕 */}
            {!isBundle && (
              <button onClick={() => setIsModalOpen(false)} className="py-3 text-sm font-black text-blue-600 bg-blue-50 rounded-2xl hover:bg-blue-100 transition-all border border-blue-100">＋ 多人換班</button>
            )}
            <button onClick={onConfirm} className="py-3 text-sm font-black text-white bg-blue-600 rounded-2xl shadow-lg hover:bg-blue-700 transition-all">送出申請</button>
          </div>

          {/* 需求 2：回到上一步 (當選到 3 人以上時出現) */}
          {data.participants.length > 2 && (
            <button 
              onClick={handleSwapBack} 
              className="w-full py-2 text-xs font-black text-amber-600 bg-amber-50 rounded-xl hover:bg-amber-100 transition-all flex items-center justify-center gap-1 border border-amber-100"
            >
              <Undo2 size={14}/> 回到上一步 (移除最後選的人)
            </button>
          )}

          <button onClick={onClose} className="w-full py-3 text-sm font-bold text-gray-400 bg-gray-100 rounded-2xl hover:bg-gray-100 transition-colors">清空並關閉</button>
        </div>
      </div>
    </div>
  );
};

const Header = ({ currentMonth, setCurrentMonth, currentPage, handlePageChange, isLoggedIn, currentUser, handleLogout, exportScheduleCSV, swapRequests, isDirty, setEditSched, reportDot }) => {
  const isAdmin = currentUser?.role === '0';
  const hasPending = useMemo(() => {
      if (!isLoggedIn || !currentUser) return false;

      return swapRequests.some(req => {
        const adminNotice = isAdmin && req.status === 'PendingAdmin';
        const participantNotice = 
          req.status === 'WaitingParticipants' &&
          req.participants?.some(p => p.id === currentUser.id) &&
          req.creatorId !== currentUser.id &&
          req.approvals?.find(a => a.id === currentUser.id)?.status === 'Pending';
        return adminNotice || participantNotice;
      });
    }, [swapRequests, isLoggedIn, currentUser, isAdmin]);

  return (
    <header className="bg-white border-b-2 border-gray-800 p-2 sm:p-3 sticky top-0 z-[100] shadow-md">
      <div className="max-w-full flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xs font-black text-gray-800 border-r-2 border-gray-300 pr-4 leading-none cursor-pointer" onClick={() => handlePageChange('home')}>台大雲林藥劑部班表 <span className="text-[10px] text-gray-400 font-normal ml-1">V1.9</span></h1>
          <div className="flex items-center gap-2">
            <input 
              type="month" 
              value={currentMonth} 

              // 💡 利用 currentPage 與 isDirty 進行防呆攔截，避免排班編輯到一半被切走
              onChange={(e) => {
                const nextMonthVal = e.target.value;
                if (!nextMonthVal) return;

                if (currentPage === 'schedule' && isDirty) {
                  const confirmLeave = window.confirm("⚠️ 偵測到目前月份的班表已有編輯內容、尚未發佈！\n\n點擊「確定」將會放棄目前的修改並切換月份，點擊「取消」則留在原月份。");
                  if (!confirmLeave) return; // 使用者按取消，直接阻斷月份切換
                }

                if (typeof setEditSched === 'function') setEditSched({});
                setCurrentMonth(nextMonthVal);
              }} 
              className="border-2 border-gray-300 rounded px-1.5 py-0.5 text-xs font-bold focus:border-blue-500 outline-none" 
            />
            {isLoggedIn && (
              <span className="text-[11px] font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100 flex items-center gap-1">
                <User size={12}/> 哈囉, {currentUser.name}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <NavButton id="home" label="首頁" icon={Home} colorClass="bg-yellow-400" active={currentPage==='home'} onClick={handlePageChange} />
          <NavButton id="shiftTimes" label="各班別上班時段" icon={FileText} colorClass="bg-teal-200" active={currentPage==='shiftTimes'} onClick={handlePageChange} />
          {isLoggedIn && isAdmin && (
            <>
              <NavButton id="account" label="帳號管理" icon={UserCog} colorClass="bg-pink-200" active={currentPage==='account'} onClick={handlePageChange} />
              <NavButton id="shifts" label="班別管理" icon={CalendarRange} colorClass="bg-blue-100" active={currentPage==='shifts'} onClick={handlePageChange} />
            </>
          )}
          <NavButton id="swap" label="換班" icon={ArrowLeftRight} colorClass="bg-cyan-200" active={currentPage==='swap'} onClick={handlePageChange} />
          <NavButton id="records" label="紀錄" icon={History} colorClass="bg-indigo-200" active={currentPage==='records'} onClick={handlePageChange} hasDot={hasPending} />
          <NavButton id="leave" label="預假" icon={Clock} colorClass="bg-orange-200" active={currentPage==='leave'} onClick={handlePageChange} />
          <NavButton id="rotation" label="班別輪序" icon={RefreshCcw} colorClass="bg-amber-200" active={currentPage==='rotation'} onClick={handlePageChange} />
          {isLoggedIn && isAdmin && (
            <>
              <NavButton id="schedule" label="排班" icon={LayoutGrid} colorClass="bg-purple-200" active={currentPage==='schedule'} onClick={handlePageChange} />
              <NavButton id="report" label="管理報表" icon={BarChart3} colorClass="bg-emerald-200" active={currentPage==='report'} onClick={handlePageChange} hasDot={!!reportDot} />
            </>
          )}
          <div className="ml-2 pl-2 border-l border-gray-300 flex items-center gap-1">
            {!isLoggedIn ? <button onClick={() => handlePageChange('login')} className="bg-blue-600 text-white px-3 py-1 text-xs rounded font-bold hover:bg-blue-700 shadow transition">登入</button> : <button onClick={handleLogout} className="bg-gray-800 text-white px-2 py-1 text-xs rounded hover:bg-black flex items-center gap-1 shadow transition"><LogOut size={12}/> 登出</button>}
          </div>
        </div>
      </div>
    </header>
  );
};

const ScheduleTableView = ({ currentMonth, employees, schedule, cellColors, daysInMonth, onCellClick, swapRequests = [], currentPage, currentUser, swapTarget, handleSwapBack, isCycleEnd: checkCycleEnd}) => {

  const isHome = currentPage === 'home';
  const isSwap = currentPage === 'swap';
  const headerTop = onCellClick ? 'top-[44px]' : 'top-0';
  const hasSupportData = useMemo(() => {
  const supportRow = schedule[currentMonth]?.["夜診支援"] || {};
    return Object.values(supportRow).some(v => v && v !== "-" && v !== "#" && v !== "例" && v !== "");
  }, [schedule, currentMonth]);

  return (
    <div className="flex-grow flex flex-col h-full bg-gray-50 font-sans overflow-hidden">
      {onCellClick && (
        <div className="flex-none bg-[#2A85A1] text-white py-2.5 px-4 text-center font-black text-sm shadow-md z-[110]">
          <Info size={16} className="inline mr-2 mb-0.5" />
          換班系統：點選欲換人員班別即可申請換班 </div>)}

      {/*這裡才是真正會捲動的容器 */}
      <div className="flex-grow overflow-auto relative">
        <table className="w-full text-[12px] text-center border-separate border-spacing-0 table-fixed min-w-[1600px] lg:min-w-[1800px]">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-[100] bg-gray-100 p-3 w-16 font-black text-[11px] shadow-[2px_2px_5px_rgba(0,0,0,0.1)] border-b-2 border-r-2 border-gray-300">姓名</th>
              {daysInMonth.map(d => {
                const cycleEnd = isCycleEnd(d.fullDate);
                let bgClass = "bg-gray-100";
                if (d.rawDay === 0 || d.holiday) bgClass = "bg-[#FFB3D9]";
                else if (d.rawDay === 6) bgClass = "bg-[#FFB366]";
                return (
                  <th key={d.day} 
                    className={`sticky top-0 z-[90] p-1 w-12 font-bold border-b-2 border-r border-gray-300 ${bgClass} ${cycleEnd ? 'border-r-4 border-r-gray-400' : ''}`} >
                    <div className="text-[10px] opacity-60">{d.dayOfWeek}</div>
                    <div className="text-base">{d.day}</div>
                    <div className="text-[9px] text-red-600 truncate h-4 leading-none font-normal">{String(d.holiday || "")}</div>
                  </th>);})}</tr>
          </thead>

          <tbody>
            {employees.map(emp => {
              if (emp.isSeparator) return <tr key={emp.id} className="bg-gray-200 h-[2px] border-y-0"><td colSpan={daysInMonth.length + 1}></td></tr>;
              const isNC = getIsNightClinic(emp);
              if (isSwap && (isNC || emp.role === '2' || emp.role === '3')) return null;
              if (currentPage !== 'schedule' && emp.name === "夜診支援" && !hasSupportData) return null;

              return (
                <tr key={emp.id} className="hover:bg-blue-50 transition-colors border-b group">
                  <td className="sticky left-0 z-20 bg-white border p-2 font-black group-hover:bg-blue-50 text-[12px] truncate shadow-[2px_0_5_rgba(0,0,0,0.05)]">{emp.name}</td>
                  {daysInMonth.map(d => {
                    const val = schedule[currentMonth]?.[emp.name]?.[d.day] || "-";
                    const customColor = cellColors[currentMonth]?.[emp.name]?.[d.day];
                    const cycleEnd = isCycleEnd(d.fullDate);

                    const isPendingSwap = currentPage === 'swap' && swapRequests.some(r => 
                      (r.creatorId === currentUser?.id || r.targetId === currentUser?.id) &&
                      (r.creatorName === emp.name || r.targetName === emp.name) && 
                      // 💡 修正關鍵：不論是單日還是連班，都統一用最精準的 fullDate 進行對應
                      (r.isBundle ? r.daysToSwap.includes(d.fullDate) : r.date === d.fullDate) &&
                      (r.status === 'PendingTarget' || r.status === 'PendingAdmin')
                    );

                    let bgClass = "bg-white";
                    if (isPendingSwap) bgClass = "bg-blue-100/60"; 
                    else if (customColor && customColor !== "bg-white") bgClass = customColor;
                    else if (d.rawDay === 0 || !!d.holiday) bgClass = "bg-[#FFB3D9]";
                    else if (d.rawDay === 6) bgClass = "bg-[#FFB366]";

                    const parts = val.split('/');
                    const displayPart = (parts[1] && !isNaN(parts[1])) ? (parts[0] || "-") : val;
                    const leaveMsg = (parts[1] && !isNaN(parts[1])) ? `假:${parts[1]}h` : null;

                    // 💡 步驟一：還原乾淨的外殼，邊框就不會再被吃掉了
                    return (
                      <td key={d.day} 
                        className={`border p-0 ${isNC ? 'h-[32px]' : 'h-10'} ${bgClass} ${
                          onCellClick && !isNC ? 'cursor-pointer hover:bg-blue-50 shadow-inner' : 'cursor-default'
                        } transition-all relative ${cycleEnd ? 'border-r-4 border-r-gray-400' : ''}`} 
                        onClick={() => onCellClick && !isNC && onCellClick(emp, d)}
                      >
                        <div className={`flex flex-col items-center justify-center h-full relative`}>

                          {/* 💡 步驟二：從這裡開始貼上我們「額外疊上去」的高亮層 */}
                          {(() => {
                            if (currentPage !== 'swap') return null;

                            // A. 正在點選中的格子
                            let isSelecting = false;
                            if (swapTarget && swapTarget.participants?.some(p => p.id === emp.id)) {
                              if (swapTarget.isBundle && swapTarget.daysToSwap) {
                                // 🔥 徹底拋棄 bundleDates 這個變數名稱，直接用新格式陣列進行判斷
                                isSelecting = swapTarget.daysToSwap.includes(d.fullDate);
                              } else {
                                isSelecting = swapTarget.date === d.fullDate;
                              }
                            }

                            // B. 已送出申請的格子
                            const isMyApplyingDate = emp.applyingDates?.includes(d.fullDate) && (
                              swapRequests.some(req => {
                                const isValidStatus = req.status === 'WaitingParticipants' || req.status === 'PendingAdmin';
                                const isParticipant = req.participants?.some(p => p.id === currentUser.id);
                                if (!isValidStatus || !isParticipant) return false;

                                if (req.isBundle && req.daysToSwap) {
                                  // 💡 修正關鍵：因為已經是新格式，直接檢查是否包含目前的完整日期，不再做多餘的宣告與 map 拼接！
                                  return req.daysToSwap.includes(d.fullDate);
                                } else {
                                  return req.date === d.fullDate;
                                }
                              })
                            );

                            // 如果符合條件，就單獨在格子內部「疊上一層」絕對定位的外框，絕不影響 td 本身的邊框
                            if (isSelecting || isMyApplyingDate) {
                              return <div className="absolute inset-0 bg-blue-50/60 border-2 border-blue-400 pointer-events-none z-0" />;
                            }
                            return null;
                          })()}
                          {/* 💡 高亮層結束 */}

                          {/* 以下維持您原本格子的內文文字與小圓點（確保它們在 z-10 顯示在藍底上方） */}
                          {isPendingSwap && (
                            <div className="absolute -top-3 -right-0.5 w-2 h-2 bg-blue-600 rounded-full animate-pulse shadow-sm z-10" title="換班申請中"></div>
                          )}
                          <span className={`z-10 ${isSwap ? 'font-normal' : (isHome ? 'font-medium' : 'font-black')} ${isPendingSwap ? 'text-blue-900 scale-105 drop-shadow-sm' : (displayPart === "-" ? 'text-gray-300' : 'text-gray-800')} text-[13px] transition-all`}>
                            {displayPart}
                          </span>
                          {leaveMsg && <span className="text-[9px] text-red-600 font-black bg-red-50 rounded px-1.5 mt-1 leading-none shadow-sm z-10">{leaveMsg}</span>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// 💡 各班別上班時段：不需登入即可檢視，管理員可編輯（新增/修改/刪除班別、區塊）

// KPI 欄位編輯：管理員改完數字後，按「儲存」才寫入雲端（有未儲存的變更會顯示橘色提示）
const KpiItemEditor = ({ item, isAdmin, onChange, onDelete, showName }) => {
  const toStr = (v) => (v === '' || v === undefined || v === null) ? '' : String(v);
  const [draft, setDraft] = useState(() => Object.fromEntries(KPI_FIELDS.map(fd => [fd.key, toStr(item[fd.key])])));
  const sig = KPI_FIELDS.map(fd => toStr(item[fd.key])).join('|');
  useEffect(() => { setDraft(Object.fromEntries(KPI_FIELDS.map(fd => [fd.key, toStr(item[fd.key])]))); }, [sig]);
  const dirty = KPI_FIELDS.some(fd => draft[fd.key].trim() !== toStr(item[fd.key]));
  const save = (ev) => {
    ev && ev.stopPropagation();
    const next = { ...item };
    for (const fd of KPI_FIELDS) {
      const v = draft[fd.key].trim();
      if (v === '') { next[fd.key] = ''; continue; }
      const n = parseFloat(v);
      if (isNaN(n)) { alert(`「${fd.label}」請輸入數字。`); return; }
      next[fd.key] = n;
    }
    onChange(next);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1" onClick={e => e.stopPropagation()}>
      {showName && <span className="font-black text-teal-700 text-sm w-24 flex-none">{item.name}</span>}
      {KPI_FIELDS.map(fd => (
        <label key={fd.key} className="flex items-center gap-1 text-xs font-bold text-gray-500">
          {fd.label}
          {isAdmin ? (
            <input
              type="text" inputMode="decimal" value={draft[fd.key]}
              onChange={e => setDraft(p => ({ ...p, [fd.key]: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') save(e); }}
              className={`w-16 border-2 rounded-lg px-1.5 py-0.5 text-center font-mono text-sm text-gray-800 bg-white outline-none focus:border-teal-500 ${draft[fd.key].trim() !== toStr(item[fd.key]) ? 'border-orange-300' : 'border-gray-200'}`}
            />
          ) : (
            <span className="font-mono text-sm text-gray-800 w-10 text-center">{toStr(item[fd.key]) === '' ? '-' : item[fd.key]}</span>
          )}
        </label>
      ))}
      {isAdmin && (
        <button onClick={save} disabled={!dirty}
          className={`px-3 py-1 rounded-lg text-xs font-black transition-all ${dirty ? 'bg-orange-500 text-white shadow hover:bg-orange-600' : 'bg-gray-100 text-gray-300 cursor-default'}`}>
          {dirty ? '儲存' : '已儲存'}
        </button>
      )}
      {isAdmin && onDelete && <button onClick={(e) => { e.stopPropagation(); onDelete(item.id); }} title="刪除此 KPI 項目" className="text-red-300 hover:text-red-500"><Trash2 size={14} /></button>}
    </div>
  );
};

const ShiftTimeTableView = ({ shiftTimeTable, updateShiftTimeTable, isAdmin, kpiItems = [], updateKpiItems }) => {
  // 點選某個班別會展開它的每日 KPI
  const [expandedRows, setExpandedRows] = useState(new Set());
  const toggleRowKpi = (rowId) => setExpandedRows(prev => { const n = new Set(prev); if (n.has(rowId)) n.delete(rowId); else n.add(rowId); return n; });
  const changeKpi = (item) => updateKpiItems && updateKpiItems(kpiItems.map(k => k.id === item.id ? item : k));
  const deleteKpi = (id) => { const it = kpiItems.find(k => k.id === id); if (updateKpiItems && window.confirm(`確定刪除 KPI 項目「${it?.name}」？`)) updateKpiItems(kpiItems.filter(k => k.id !== id)); };
  const addKpi = () => {
    const name = (window.prompt('新增 KPI 項目名稱（需與班別名稱相同才會對應到該班別，例如：U87）') || '').trim();
    if (!name) return;
    if (kpiItems.some(k => normKpiName(k.name) === normKpiName(name))) { alert(`已經有「${name}」這個 KPI 項目了。`); return; }
    updateKpiItems([...kpiItems, { id: `k-${Date.now()}`, name, err: '', prob: '', edu: '', consult: '' }]);
  };
  const addKpiForShift = (shiftName) => {
    const nm = (shiftName || '').trim();
    if (!nm) { alert('請先幫這個班別填上名稱。'); return; }
    if (kpiItems.some(k => kpiMatchesRow(k.name, nm))) { alert(`「${nm}」已經有 KPI 項目了。`); return; }
    const kname = rowNameTokens(nm)[0] || nm; // 班別名稱若寫成 A/B，KPI 以第一個名稱建立
    updateKpiItems([...kpiItems, { id: `k-${Date.now()}`, name: kname, err: '', prob: '', edu: '', consult: '' }]);
  };
  const allRowNames = useMemo(() => shiftTimeTable.flatMap(sec => sec.rows.map(r => r.name)), [shiftTimeTable]);
  const orphanKpi = useMemo(() => kpiItems.filter(k => !allRowNames.some(n => kpiMatchesRow(k.name, n))), [kpiItems, allRowNames]);

  const [deleteRowTarget, setDeleteRowTarget] = useState(null); // { sectionId, rowId }
  const [deleteSectionTarget, setDeleteSectionTarget] = useState(null); // sectionId
  // 💡 預設全部收合，只有被點開的區塊才會展開顯示班別內容
  const [expandedSections, setExpandedSections] = useState(new Set());

  const toggleSection = (sectionId) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId); else next.add(sectionId);
      return next;
    });
  };

  const handleCellChange = (sectionId, rowId, field, value) => {
    updateShiftTimeTable(latest => latest.map(sec =>
      sec.id !== sectionId ? sec : {
        ...sec,
        rows: sec.rows.map(r => r.id !== rowId ? r : { ...r, [field]: value })
      }
    ));
  };

  const handleEditLink = (sectionId, rowId, currentLink, rowName) => {
    const url = window.prompt(`設定「${rowName || '此班別'}」的工作檢核表連結網址\n（留空並確定可清除連結）`, currentLink || "");
    if (url === null) return; // 取消
    handleCellChange(sectionId, rowId, 'link', url.trim());
  };

  const handleAddRow = (sectionId) => {
    const newRow = { id: `r-${Date.now()}`, name: '', start: '', rest: '', end: '', hours: '', link: '' };
    updateShiftTimeTable(latest => latest.map(sec =>
      sec.id !== sectionId ? sec : { ...sec, rows: [...sec.rows, newRow] }
    ));
  };

  const handleDeleteRow = () => {
    const { sectionId, rowId } = deleteRowTarget;
    updateShiftTimeTable(latest => latest.map(sec =>
      sec.id !== sectionId ? sec : { ...sec, rows: sec.rows.filter(r => r.id !== rowId) }
    ));
    setDeleteRowTarget(null);
  };

  const handleAddSection = () => {
    const title = window.prompt("請輸入新區塊的標題（例如：夜間支援）");
    if (!title) return;
    const newId = `sec-${Date.now()}`;
    updateShiftTimeTable(latest => [...latest, { id: newId, title, rows: [] }]);
    setExpandedSections(prev => new Set(prev).add(newId));
  };

  const handleRenameSection = (sectionId, currentTitle) => {
    const title = window.prompt("修改區塊標題", currentTitle);
    if (!title) return;
    updateShiftTimeTable(latest => latest.map(sec => sec.id !== sectionId ? sec : { ...sec, title }));
  };

  const handleDeleteSection = () => {
    updateShiftTimeTable(latest => latest.filter(sec => sec.id !== deleteSectionTarget));
    setDeleteSectionTarget(null);
  };

  return (
    <div className="flex-grow bg-gray-50 p-3 sm:p-6 font-sans overflow-auto">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-black text-gray-800 flex items-center gap-2">
            <Clock className="text-teal-600"/> 各班別上班時段
          </h2>
          {isAdmin && (
            <button onClick={handleAddSection} className="bg-teal-600 text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow hover:bg-teal-700 flex items-center gap-1">
              <Plus size={14}/> 新增區塊
            </button>
          )}
        </div>

        {shiftTimeTable.map(section => {
          const isExpanded = expandedSections.has(section.id);
          return (
          <div key={section.id} className="bg-white rounded-3xl shadow-sm border overflow-hidden">
            <div
              onClick={() => toggleSection(section.id)}
              className="flex justify-between items-center px-5 py-4 cursor-pointer hover:bg-gray-50 transition-colors"
            >
              <h3 className="text-sm font-black text-teal-700 flex items-center gap-2">
                {isExpanded ? <ChevronUp size={16} className="text-gray-400"/> : <ChevronDown size={16} className="text-gray-400"/>}
                {section.title}
                <span className="text-[10px] text-gray-300 font-bold">（{section.rows.length} 個班別）</span>
              </h3>
              {isAdmin && (
                <div className="flex items-center gap-3" onClick={e => e.stopPropagation()}>
                  <button onClick={() => handleRenameSection(section.id, section.title)} className="text-blue-500 text-xs font-bold hover:underline">重新命名</button>
                  <button onClick={() => setDeleteSectionTarget(section.id)} className="text-red-300 hover:text-red-500"><Trash2 size={14}/></button>
                </div>
              )}
            </div>

            {isExpanded && (
              <>
                <div className="overflow-x-auto border-t">
                  <table className="w-full text-sm text-center border-collapse">
                    <thead className="bg-gray-50 border-b text-[11px] text-gray-400 font-black uppercase tracking-tighter">
                      <tr>
                        <th className="p-3 text-left">班別</th>
                        <th className="p-3">上班時間</th>
                        <th className="p-3">休息時間</th>
                        <th className="p-3">下班時間</th>
                        <th className="p-3">上班時數</th>
                        <th className="p-3 w-20">KPI</th>
                        {isAdmin && <th className="p-3 w-16"></th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {section.rows.map(row => {
                        const rowKpi = kpiItems.filter(k => kpiMatchesRow(k.name, row.name));
                        const kpiOpen = expandedRows.has(row.id);
                        return (
                        <React.Fragment key={row.id}>
                        <tr onClick={() => toggleRowKpi(row.id)} title="點選展開／收合此班別的每日 KPI" className={`hover:bg-teal-50/30 transition-colors cursor-pointer ${kpiOpen ? 'bg-teal-50/40' : ''}`}>
                          {['name', 'start', 'rest', 'end', 'hours'].map(field => (
                            <td key={field} className={`p-3 ${field === 'name' ? 'text-left font-black text-gray-700' : 'font-mono text-gray-600'}`}>
                              {isAdmin ? (
                                <input
                                  type="text"
                                  onClick={e => e.stopPropagation()}
                                  value={row[field]}
                                  onChange={e => handleCellChange(section.id, row.id, field, e.target.value)}
                                  className={`w-full bg-transparent outline-none rounded px-1 focus:bg-teal-50 ${field === 'name' ? 'text-left font-black' : 'text-center font-mono'}`}
                                />
                              ) : field === 'name' ? (
                                row.link ? (
                                  <a
                                    href={row.link} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
                                    className="text-blue-600 font-black underline decoration-dotted hover:text-blue-800 inline-flex items-center gap-1"
                                    title="點選查看工作檢核表"
                                  >
                                    {row.name || '(未命名)'} <LinkIcon size={11}/>
                                  </a>
                                ) : (row.name || '-')
                              ) : (
                                row[field] || '-'
                              )}
                            </td>
                          ))}
                          <td className="p-3">
                            <span className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-full text-[11px] font-black border ${rowKpi.length === 0 ? 'bg-gray-50 text-gray-300 border-gray-200' : kpiOpen ? 'bg-teal-600 text-white border-teal-600' : 'bg-teal-50 text-teal-700 border-teal-200'}`}>
                              KPI {kpiOpen ? <ChevronUp size={13}/> : <ChevronDown size={13}/>}
                            </span>
                          </td>
                          {isAdmin && (
                            <td className="p-3" onClick={e => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  onClick={() => handleEditLink(section.id, row.id, row.link, row.name)}
                                  title="設定工作檢核表連結"
                                  className={row.link ? "text-blue-500 hover:text-blue-700" : "text-gray-300 hover:text-blue-500"}
                                >
                                  <LinkIcon size={14}/>
                                </button>
                                <button onClick={() => setDeleteRowTarget({ sectionId: section.id, rowId: row.id })} className="text-red-300 hover:text-red-500"><Trash2 size={14}/></button>
                              </div>
                            </td>
                          )}
                        </tr>
                        {kpiOpen && (
                          <tr className="bg-teal-50/60">
                            <td colSpan={isAdmin ? 7 : 6} className="px-4 py-2 text-left">
                              <div className="text-[11px] font-black text-teal-700 mb-0.5">每日 KPI（依上班天數換算）</div>
                              {rowKpi.length === 0
                                ? <div className="flex items-center gap-3 py-1 text-xs text-gray-400 font-bold">此班別目前沒有 KPI
                                    {isAdmin && <button onClick={(e) => { e.stopPropagation(); addKpiForShift(row.name); }} className="bg-teal-600 text-white px-3 py-1 rounded-lg text-xs font-black shadow hover:bg-teal-700 flex items-center gap-1"><Plus size={13}/> 新增「{row.name}」的 KPI</button>}
                                  </div>
                                : rowKpi.map(k => <KpiItemEditor key={k.id} item={k} isAdmin={isAdmin} onChange={changeKpi} onDelete={deleteKpi} showName={rowKpi.length > 1 || normKpiName(k.name) !== normKpiName(row.name)} />)}
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
                        );
                      })}
                      {section.rows.length === 0 && (
                        <tr><td colSpan={isAdmin ? 7 : 6} className="p-6 text-center text-gray-300 italic font-bold">尚無資料</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {isAdmin && (
                  <div className="p-3 border-t bg-gray-50/50">
                    <button onClick={() => handleAddRow(section.id)} className="w-full py-2 border-2 border-dashed rounded-xl text-xs font-black text-gray-400 hover:bg-white transition-all">
                      ＋ 新增班別
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        );})}

        {shiftTimeTable.length === 0 && (
          <div className="bg-white p-10 rounded-2xl border border-dashed text-center text-gray-300 italic font-bold">尚無班別時段資料</div>
        )}

        {/* KPI：沒有對應到任何班別時段的項目（例如臨床藥師代班），獨立顯示在最下面 */}
        {(orphanKpi.length > 0 || isAdmin) && (
          <div className="bg-white rounded-3xl shadow-sm border overflow-hidden">
            <div className="flex justify-between items-center px-5 py-4 border-b">
              <h3 className="text-sm font-black text-teal-700">其他 KPI 項目 <span className="text-[10px] text-gray-300 font-bold">（沒有對應班別時段，每日 KPI 數量）</span></h3>
              {isAdmin && <button onClick={addKpi} className="bg-teal-600 text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow hover:bg-teal-700 flex items-center gap-1"><Plus size={14}/> 新增 KPI 項目</button>}
            </div>
            <div className="px-5 py-2 divide-y">
              {orphanKpi.length === 0 && <div className="py-4 text-center text-gray-300 italic font-bold text-xs">所有 KPI 項目都已對應到班別</div>}
              {orphanKpi.map(k => <KpiItemEditor key={k.id} item={k} isAdmin={isAdmin} onChange={changeKpi} onDelete={deleteKpi} showName />)}
            </div>
          </div>
        )}
      </div>

      <Modal
        isOpen={!!deleteRowTarget}
        onClose={() => setDeleteRowTarget(null)}
        onConfirm={handleDeleteRow}
        title="確定刪除這個班別？"
        message="刪除後將無法復原。"
      />
      <Modal
        isOpen={!!deleteSectionTarget}
        onClose={() => setDeleteSectionTarget(null)}
        onConfirm={handleDeleteSection}
        title="確定刪除整個區塊？"
        message="這會連同區塊內所有班別時段一併刪除，無法復原。"
      />
    </div>
  );
};

 const PreLeaveView = ({ currentMonth, employees, daysInMonth, currentUser, schedule, setSchedule, preLeaveData, setPreLeaveData, savePreLeaveMonth, saveMetaPreLeave, saveScheduleMonth, saveMonthDoc, runLotteryTransaction, resetMonthDraw, restorePreUnlockBackup }) => {
  const [lotteryDay, setLotteryDay] = useState(15);
  const monthBackupInputRef = useRef(null);
  const isAdmin = currentUser?.role === '0';
  const isMonthDrawn = (preLeaveData.drawnMonths || []).includes(currentMonth);

  // ========================================================
  // 💡 對齊「每月 X 號 00:00 抽出下個月預假結果」的月份邏輯
  // ========================================================
  useEffect(() => {
    // 沒登入或還沒載入好預假資料就先不執行
    if (!currentUser || !preLeaveData) return;

    const handleAutoLotteryCheck = async () => {
      try {
        const now = Date.now(); // 取得當前時間毫秒數

        // 1. 抽籤日綁定 preLeaveData.lotteryDay (例如：15)
        const targetDay = preLeaveData.lotteryDay || 15;

        // 2. 💡 currentMonth 是同仁當前畫面切換到、準備要抽籤的「目標月份」（例如 "2026-06"）
        const [yearStr, monthStr] = currentMonth.split('-');
        const targetYear = parseInt(yearStr);
        const targetMonthNum = parseInt(monthStr); // 目標月份，例如 6

        // 3. 💡 往前推算「應該要執行抽籤的時間點」
        const executionDate = new Date(targetYear, targetMonthNum - 2, targetDay, 0, 0, 0);
        const drawTimeTimestamp = executionDate.getTime();

        // 4. 核心判定：如果「該目標月份尚未抽籤(!isMonthDrawn)」且「目前時間已過設定的執行時間」
        //    且「沒有被管理員手動暫停自動抽籤」（例如解鎖後正在等同仁重新填寫預假申請階段）
        const isAutoSuspended = (preLeaveData.autoSuspendedMonths || []).includes(currentMonth);
        if (!isMonthDrawn && now >= drawTimeTimestamp && !isAutoSuspended) {
          console.log(`⏰ 偵測到時間已過截止點 (${executionDate.toLocaleString()})，系統自動為 ${currentMonth} 月份執行預假抽籤...`);
          await handleLottery({ isAuto: true });
          console.log(`🎉 ${currentMonth} 月份自動抽籤執行並存檔成功！`);
        }
      } catch (error) {
        console.error("自動抽籤月份邏輯計算或執行失敗：", error);
      }
    };

    handleAutoLotteryCheck();
  }, [currentMonth, preLeaveData, isMonthDrawn, currentUser]); // 精確監聽子組件內的狀態

  // 💡 V1.11 移除：這裡原本有一段「自動清除已中籤者的預假申請標記」的邏輯，
  // 但它把「例」（每逢週日/國定假日的例行預設值，只要發佈過班表就會出現，跟抽籤完全無關）
  // 也一併當成「已中籤」處理，導致只要發佈過班表，同仁的預假申請就會被誤判清空，
  // 這是造成「預假資料無故消失」的根本原因之一。
  // 事實上這段清理完全不需要：畫面上「休/未中」本來就是即時從班表算出來的（見下方 isWinner 判斷），
  // 不需要真的去刪除申請紀錄，所以直接移除，申請紀錄會被完整保留。

  const handleToggle = (empName, day) => {
    if (isMonthDrawn) return;
    const sVal = schedule[currentMonth]?.[empName]?.[day];
    if (['休', '公', '公#', '例', 'P', 'P#'].includes(sVal)) return; 
    if (!isAdmin && empName !== currentUser?.name) return;
    const next = deepClone(preLeaveData);
    if (!next.apps) next.apps = {};
    if (!next.apps[currentMonth]) next.apps[currentMonth] = {};
    if (!next.apps[currentMonth][empName]) next.apps[currentMonth][empName] = {};
    next.apps[currentMonth][empName][day] = next.apps[currentMonth][empName][day] === "預假" ? null : "預假";
    setPreLeaveData(next);
    savePreLeaveMonth(currentMonth, { apps: next.apps[currentMonth] });
  };

  const getLeaveList = (day) => {
    return employees
      .filter(e => !e.isSeparator && !getIsNightClinic(e) && e.role !== '2' && e.role !== '3' &&  preLeaveData.apps?.[currentMonth]?.[e.name]?.[day] === "預假") 
      .map(e => e.name);
  };

  const handleExportPreLeave = () => {
    let csv = "\ufeff項目/日期," + daysInMonth.map(d => `${d.day}(${d.dayOfWeek})`).join(",") + "\n";
    csv += "備註," + daysInMonth.map(d => `"${preLeaveData.remarks?.[currentMonth]?.[d.day] || ""}"`).join(",") + "\n";
    csv += "可休人數," + daysInMonth.map(d => preLeaveData.dailyLimits?.[currentMonth]?.[d.day] ?? (d.rawDay === 0 || d.rawDay === 6 || d.holiday ? (preLeaveData.weekendLimit ?? 10) : (preLeaveData.weekdayLimit ?? 3))).join(",") + "\n";
    csv += isMonthDrawn ? "---藥師預假抽籤結果---\n" : "---藥師預假詳情---\n";
    employees.filter(e => !e.isSeparator).forEach(emp => {
      csv += `${emp.name},` + daysInMonth.map(d => {
        const isApplied = preLeaveData.apps?.[currentMonth]?.[emp.name]?.[d.day] === "預假";
        const frozenVal = preLeaveData.lotteryResults?.[currentMonth]?.[emp.name]?.[d.day];
        if (isMonthDrawn && frozenVal !== undefined) {
          // 💡 已抽籤：完全以凍結快照為準，不看即時班表
          if (isApplied) return frozenVal === '休' ? '休' : '未中';
          if (['休', '公', '公#', '例', 'P', 'P#'].includes(frozenVal)) return frozenVal;
          return "";
        }
        // 💡 尚未抽籤、或舊資料沒有凍結快照：維持原本即時判斷的邏輯
        const sVal = schedule[currentMonth]?.[emp.name]?.[d.day];
        if (['休', '公', '公#', '例', '休假'].includes(sVal)) return sVal;
        return preLeaveData.apps?.[currentMonth]?.[emp.name]?.[d.day] || "";
      }).join(",") + "\n";
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `預假橫式備份_${currentMonth}.csv`;
    link.click();
  };

  // 💡 快速匯出「本月」完整 JSON 備份（schedule / apps / dailyLimits / remarks / 是否已抽籤），
  // 不用跳去帳號管理頁也能隨時備份，特別適合在做「解鎖重新抽籤」這類風險操作前先存一份
  const handleExportMonthJSON = () => {
    const monthBackup = {
      month: currentMonth,
      exportedAt: new Date().toISOString(),
      isDrawn: (preLeaveData.drawnMonths || []).includes(currentMonth),
      schedule: schedule[currentMonth] || {},
      apps: preLeaveData.apps?.[currentMonth] || {},
      dailyLimits: preLeaveData.dailyLimits?.[currentMonth] || {},
      remarks: preLeaveData.remarks?.[currentMonth] || {},
      lotteryResults: preLeaveData.lotteryResults?.[currentMonth] || {}
    };
    const blob = new Blob([JSON.stringify(monthBackup, null, 2)], { type: 'application/json;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${currentMonth}_預假班表備份.json`;
    link.click();
  };

  // 💡 對應「下載本月 JSON 備份」的還原功能：讀取備份檔，寫回「目前畫面所在月份」自己的文件
  const handleImportMonthJSON = async (file) => {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const backup = safeJSONParse(ev.target.result);
        if (!backup || typeof backup !== 'object') { alert("備份檔格式錯誤。"); return; }

        if (backup.month && backup.month !== currentMonth) {
          const proceed = window.confirm(
            `⚠️ 這份備份檔是「${backup.month}」的資料，但您目前畫面停留在「${currentMonth}」。\n\n` +
            `如果繼續，資料會被寫入「${currentMonth}」這個月份，而不是備份檔原本的月份。\n\n` +
            `請先切換到正確的月份再上傳，或確認這就是您要的操作。\n\n確定要繼續嗎？`
          );
          if (!proceed) return;
        }

        // 💡 還原前先讀取雲端「目前最新」的資料，用來比對備份檔是不是比較舊/比較不完整，
        // 避免不小心用一份過期的備份，把雲端上更新、更完整的申請紀錄蓋掉
        const liveSnap = await getDoc(getMonthDocRef(currentMonth));
        const liveData = liveSnap.exists() ? liveSnap.data() : {};
        const liveApplicantCount = Object.keys(liveData.apps || {}).length;
        const backupApplicantCount = Object.keys(backup.apps || {}).length;
        const liveResultCount = Object.keys(liveData.lotteryResults || {}).length;
        const backupResultCount = Object.keys(backup.lotteryResults || {}).length;

        if (backupApplicantCount < liveApplicantCount || backupResultCount < liveResultCount) {
          const proceedAnyway = window.confirm(
            `⚠️ 偵測到這份備份檔可能比雲端目前的資料「更舊或更不完整」：\n\n` +
            `　　　　　　　雲端目前　　備份檔案\n` +
            `申請人數　　${liveApplicantCount} 人　　　${backupApplicantCount} 人\n` +
            `抽籤快照人數　${liveResultCount} 人　　　${backupResultCount} 人\n\n` +
            `如果繼續，備份檔裡「缺少」的部分不會覆蓋雲端資料（申請紀錄會安全合併、不會刪除），\n` +
            `但抽籤結果、班表等其他欄位仍會直接被備份檔內容取代。\n\n` +
            `建議：如果不確定，請改用比較新的備份檔。確定要繼續這次還原嗎？`
          );
          if (!proceedAnyway) return;
        } else {
          const ok = window.confirm(
            `⚠️ 即將用這份備份檔，更新「${currentMonth}」目前雲端上的班表、預假申請、抽籤結果等資料。\n` +
            (backup.isDrawn ? '' : `還原後本月會是「尚未抽籤」狀態，系統會自動暫停該月的自動抽籤，需要您自行點擊「立即抽籤」才會真的抽。\n`) +
            `\n此動作無法復原，確定要繼續嗎？`
          );
          if (!ok) return;
        }

        // 💡 申請紀錄(apps)改為「安全合併」：只補上雲端目前缺少的申請，絕不刪除或覆蓋雲端現在已經存在的申請，
        // 這樣不管還原到哪一份備份，同仁的申請紀錄只會越補越完整，不會被舊資料蓋掉
        const mergedApps = deepClone(liveData.apps || {});
        Object.keys(backup.apps || {}).forEach(name => {
          if (!mergedApps[name]) mergedApps[name] = {};
          Object.keys(backup.apps[name]).forEach(day => {
            if (mergedApps[name][day] === undefined || mergedApps[name][day] === null) {
              mergedApps[name][day] = backup.apps[name][day];
            }
          });
        });

        // 💡 修正：如果備份檔本身是「尚未抽籤(isDrawn:false)」的狀態，
        // 邏輯上就不該還帶有抽籤結果快照——這種情況常常是舊版「解鎖沒清空快照」的 bug
        // 被意外凍結進備份檔裡，這裡強制清空，避免把已經修好的舊 bug 資料重新灌回雲端
        const restoredLotteryResults = backup.isDrawn ? (backup.lotteryResults || {}) : {};

        // 💡 修正：還原成「尚未抽籤」狀態時，一定要同步標記「自動抽籤暫停」，
        // 不然只要抽籤截止時間已過，任何一位同仁打開預假頁面，就會立刻被系統自動觸發重新抽籤、
        // 把月份重新鎖上，看起來就像「還原後莫名其妙又被抽了一次」。
        // 💡 修正：還原成「尚未抽籤」狀態時，一定要同步標記「自動抽籤暫停」，
        // 不然只要抽籤截止時間已過，任何一位同仁打開預假頁面，就會立刻被系統自動觸發重新抽籤、
        // 把月份重新鎖上，看起來就像「還原後莫名其妙又被抽了一次」。
        // 注意：這裡只會「主動加上」暫停，絕不會主動解除——一旦這個月被標記過手動模式，
        // 就算還原一份「已抽籤」的舊備份，也不該把自動抽籤重新打開。
        const monthPayload = {
          schedule: backup.schedule || {},
          apps: mergedApps,
          dailyLimits: backup.dailyLimits || {},
          remarks: backup.remarks || {},
          lotteryResults: restoredLotteryResults,
          isDrawn: !!backup.isDrawn
        };
        if (!backup.isDrawn) monthPayload.autoLotterySuspended = true;
        await saveMonthDoc(currentMonth, monthPayload);

        alert(`「${currentMonth}」還原完成！畫面會透過即時同步自動更新。`);
      } catch (err) {
        console.error("還原月份備份失敗:", err);
        // 💡 把實際的解析錯誤訊息顯示出來，方便回報時能直接截圖給我精準定位問題
        alert(`還原失敗，JSON 解析錯誤：\n${err.message}\n\n這通常代表檔案在下載後被其他程式重新存檔過（常見於雲端同步/防毒軟體），\n可以試著直接用「下載本月 JSON 備份」重新下載一次，中間不要用任何軟體開啟或搬動這個檔案，直接上傳看看。`);
      }
    };
    reader.readAsText(file);
  };



  const handleAdminSettingChange = (type, value) => {
    if (!isAdmin) return;
    const next = deepClone(preLeaveData);
    if (type === 'holiday') next.weekendLimit = value;
    else if (type === 'weekday') next.weekdayLimit = value;
    else if (type === 'lotteryDay') next.lotteryDay = value;
    setPreLeaveData(next);
    // 💡 修正：這些是「全域設定」（不分月份），存到 meta 文件，不要跟著整包月份資料一起覆寫
    saveMetaPreLeave({ weekendLimit: next.weekendLimit, weekdayLimit: next.weekdayLimit, lotteryDay: next.lotteryDay });
  };


  // 💡 修正版 handleLottery：整段抽籤邏輯已搬進 App 層的 runLotteryTransaction，
  // 用 Firestore Transaction 保護，並以「讀取當下」的雲端最新資料計算，
  // 不再用畫面上可能過期的本地 schedule / apps 去抽，也修正了先前把結果寫進
  // 錯誤路徑（schedule.schedule.xxx）導致抽籤結果消失的 bug。
  const handleLottery = async (e) => {
    if (isMonthDrawn) return;

    const isAuto = e && e.isAuto;

    if (!isAuto) {
      const confirmDraw = window.confirm("確定要立即手動抽籤嗎？抽籤後將會鎖定本月班表。");
      if (!confirmDraw) return;
    }

    // 💡 修正核心 bug：改用畫面上「假日名額/平日名額」實際的設定值，
    // 舊版這裡誤用了另一組永遠固定是 10/3、從未被更新過的內部變數，
    // 導致抽籤名額跟畫面顯示的設定完全對不起來
    const result = await runLotteryTransaction(currentMonth, daysInMonth, preLeaveData.weekendLimit ?? 10, preLeaveData.weekdayLimit ?? 3, isAuto);

    if (!result?.ok) {
      if (result?.reason === 'already-drawn') {
        // 💡 代表在你按下按鈕的同一時間，已經有別的裝置搶先完成抽籤了，這是正常、預期內的保護行為
        if (!isAuto) alert(`${currentMonth} 剛好已被其他裝置完成抽籤，畫面即將自動更新結果，不會重複抽獎。`);
      } else if (result?.reason === 'auto-suspended') {
        // 💡 這個月已經被管理員標記為手動模式，自動抽籤在 Transaction 內被擋下，不會執行，也不會提示使用者
        console.log(`[自動抽籤] ${currentMonth} 已被標記為手動模式，跳過自動觸發。`);
      } else if (!isAuto) {
        alert("抽籤失敗，請檢查網路連線後再試一次。");
      }
      return;
    }

    // 抽籤結果已經直接寫入雲端該月份文件，畫面會透過即時監聽自動更新，這裡不需要再手動 setSchedule/setPreLeaveData

    if (!isAuto) {
      setTimeout(() => {
        alert(`${currentMonth} 手動抽籤完成！結果已同步至班表。`);
      }, 100);
    }
  };
  const [isRulesExpanded, setIsRulesExpanded] = useState(false);

  return (
    <div className="flex-grow flex flex-col bg-white overflow-hidden select-none font-sans">
      <div className="flex-grow overflow-auto relative">
        <table className="w-full text-center border-collapse table-fixed min-w-[1000px] text-[11px]">
          <thead className="sticky top-0 z-30 bg-white shadow-sm">
            <tr className="bg-gray-100 border-b">
              <th className="sticky left-0 z-40 bg-gray-100 border p-2 w-16 font-black">日期</th>
              {daysInMonth.map(d => {
                const cycleEnd = isCycleEnd(d.fullDate);
                return (
                  <th key={d.day} className={`border p-1 w-12 font-bold ${cycleEnd ? 'border-r-4 border-r-gray-400' : ''} ${d.rawDay === 0 || d.holiday ? 'bg-[#FFB3D9]' : d.rawDay === 6 ? 'bg-[#FFB366]' : ''}`}>
                    <div className="text-[10px] opacity-60">{d.dayOfWeek}</div><div className="text-sm">{d.day}</div>
                    <div className="text-[8px] text-red-600 truncate h-3 leading-none font-normal">{String(d.holiday || "")}</div>
                  </th>
                );
              })}
            </tr>
            <tr className="bg-[#F3E5F5] border-b">
             <td className="sticky left-0 top-[48px] z-40 bg-[#F3E5F5] border p-2 font-bold text-purple-600 text-[10px]">備註</td>
             {daysInMonth.map(d => (
               <td key={d.day} className={`border p-0.5 align-middle ${isCycleEnd(d.fullDate) ? 'border-r-4 border-r-gray-400' : ''}`}>
               <textarea 
                rows={1}
               value={preLeaveData.remarks?.[currentMonth]?.[d.day] || ""} 
               disabled={!isAdmin || isMonthDrawn}
                onChange={e => { 
                  const next = deepClone(preLeaveData); 
                  if(!next.remarks) next.remarks = {};
                  if(!next.remarks[currentMonth]) next.remarks[currentMonth] = {}; 
                  next.remarks[currentMonth][d.day] = e.target.value;   
                  setPreLeaveData(next);
                  savePreLeaveMonth(currentMonth, { remarks: next.remarks[currentMonth] });
                }}
              className={`w-full bg-transparent text-[11px] font-bold text-purple-600 text-center outline-none resize-none overflow-hidden block ${(!isAdmin || isMonthDrawn) ? 'cursor-not-allowed opacity-70' : 'cursor-text'}`}
              style={{ fieldSizing: 'content', minHeight: '1.5em' }}
                  />
               </td>
              ))}
            </tr>
            <tr className="bg-[#E0F2F1] border-b">
              <td className="sticky left-0 z-40 bg-[#E0F2F1] border p-1 font-bold text-teal-700 text-[10px]">可休人數</td>
              {daysInMonth.map(d => {
                // 💡 嚴謹判斷：只有當該天明確有被設定過（且不是 undefined/null），才讀取個別設定
                const hasDailyLimit = preLeaveData.dailyLimits?.[currentMonth]?.[d.day] !== undefined && 
                                       preLeaveData.dailyLimits?.[currentMonth]?.[d.day] !== null;
                
                // 💡 使用 ?? 確保 0 也能被正確顯示，不會被誤判為 false
                const displayValue = hasDailyLimit 
                  ? preLeaveData.dailyLimits[currentMonth][d.day] 
                  : (d.rawDay === 0 || d.rawDay === 6 || d.holiday ? (preLeaveData.weekendLimit ?? 10) : (preLeaveData.weekdayLimit ?? 3));
            
                return (
                  <td key={d.day} className={`border p-1 font-bold text-teal-800 ${isCycleEnd(d.fullDate) ? 'border-r-4 border-r-gray-400' : ''}`}>
                    <input 
                      type="number" 
                      value={displayValue} 
                      disabled={!isAdmin || isMonthDrawn}
                      onChange={e => { 
                        // 💡 強制轉為整數，避免字串相加或型別錯誤
                        const val = parseInt(e.target.value) || 0;
                        const next = deepClone(preLeaveData); 
                        if(!next.dailyLimits) next.dailyLimits = {};
                        if(!next.dailyLimits[currentMonth]) next.dailyLimits[currentMonth] = {}; 
                        
                        // 寫入該日期的特別名額
                        next.dailyLimits[currentMonth][d.day] = val; 
                        
                        setPreLeaveData(next);
                        // 💡 修正：只存這個月的 dailyLimits，避免整包覆寫
                        savePreLeaveMonth(currentMonth, { dailyLimits: next.dailyLimits[currentMonth] });
                      }}
                      className={`w-full bg-transparent text-center font-bold text-teal-800 outline-none ${(!isAdmin || isMonthDrawn) ? 'cursor-not-allowed opacity-70' : 'cursor-text'}`}
                    />
                  </td>
                );
              })}
            </tr>
            <tr className="bg-blue-50 border-b">
              <td className="sticky left-0 z-40 bg-blue-50 border p-1 font-bold text-blue-600 text-[10px]">已預人數</td>
              {daysInMonth.map(d => {
                const count = getLeaveList(d.day).length;
                return (
                  <td key={d.day} className={`border p-1 font-black text-center text-blue-800 ${isCycleEnd(d.fullDate) ? 'border-r-4 border-r-gray-400' : ''}`}>
                    {count || 0}
                  </td>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {employees.filter(e => !getIsNightClinic(e) && e.role !== '2' && e.role !== '3').map(emp => emp.isSeparator ? <tr key={emp.id} className="bg-gray-200 h-[1.5px]"><td colSpan={daysInMonth.length + 1}></td></tr> : (
              <tr key={emp.id} className="hover:bg-orange-50 border-b group">
                <td className="sticky left-0 z-20 bg-white border p-2 font-black shadow-sm text-center">{emp.name}</td>
                {daysInMonth.map(d => {
                  const sVal = schedule[currentMonth]?.[emp.name]?.[d.day];
                  const isApplied = preLeaveData.apps?.[currentMonth]?.[emp.name]?.[d.day] === "預假";
                  const isFixed = ['休', '公', '公#', '例', 'P', 'P#'].includes(sVal);
                  // 💡 修正：lotteryResults 現在是抽籤當下「全員/全天」的完整凍結快照（每一格都有紀錄，沒資料存"-"）。
                  // 只要月份已抽籤且這格有凍結紀錄，就完全依據凍結快照顯示，徹底不看即時班表(sVal)；
                  // 只有在還沒抽籤、或舊資料沒有凍結快照時，才退回原本「即時比對班表」的邏輯。
                  const frozenVal = preLeaveData.lotteryResults?.[currentMonth]?.[emp.name]?.[d.day];
                  const hasFrozenSnapshot = isMonthDrawn && frozenVal !== undefined;
                  const cycleEnd = isCycleEnd(d.fullDate);
                  const canToggle = !isMonthDrawn && !isFixed && (isAdmin || emp.name === currentUser?.name);
                  let bgClass = "bg-white";
                  if (d.rawDay === 0 || d.holiday) bgClass = "bg-[#FFB3D9]";
                  else if (d.rawDay === 6) bgClass = "bg-[#FFB366]";
                  return (
                    <td 
                      key={d.day} 
                      onClick={() => handleToggle(emp.name, d.day)} 
                      className={`border py-1.5 px-0 h-10 transition-all ${bgClass} ${cycleEnd ? 'border-r-4 border-r-gray-400' : ''} ${isApplied ? 'ring-2 ring-inset ring-orange-400 shadow-inner' : ''} ${canToggle ? 'cursor-pointer hover:opacity-80' : 'cursor-not-allowed'}`}
                    >
                      <div className="flex flex-col items-center justify-center h-full">
                        {hasFrozenSnapshot ? (
                          // 💡 已抽籤：完全只看凍結快照，不看即時班表
                          frozenVal === '休' && isApplied ? <span className="text-green-800 font-black text-[13px] bg-green-50 px-1 rounded">休</span> :
                          isApplied && frozenVal !== '休' ? <span className="text-orange-600/70 font-bold text-[10px] bg-orange-50/60 px-1 rounded border border-dashed border-orange-200">預假(未中)</span> :
                          ['休', '公', '公#', '例', 'P', 'P#'].includes(frozenVal) ? <span className="text-gray-500 font-bold opacity-60 text-xs">{frozenVal}</span> :
                          null
                        ) : (
                          // 💡 尚未抽籤、或舊資料沒有凍結快照：維持原本即時判斷的邏輯
                          isFixed ? <span className="text-gray-500 font-bold opacity-60 text-xs">{sVal}</span> :
                          isApplied ? (
                            isMonthDrawn ? (
                              <span className="text-orange-600/70 font-bold text-[10px] bg-orange-50/60 px-1 rounded border border-dashed border-orange-200">預假(未中)</span>
                            ) : (
                              <span className="text-orange-700 font-black text-[11px]">預假</span>
                            )
                          ) : null
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-white border-t-2 shadow-[0_-2px_5px_rgba(0,0,0,0.05)]">
            <tr className="bg-white border-b">
              <td className="sticky left-0 z-40 bg-white border p-1 font-bold text-gray-400 text-[10px]">預假名單</td>
              {daysInMonth.map(d => {
                const list = getLeaveList(d.day);
                return (
                  <td key={d.day} className={`border p-1 align-top h-20 overflow-y-auto bg-blue-50/30 ${isCycleEnd(d.fullDate) ? 'border-r-4 border-r-gray-500' : ''}`}>
                    <div className="flex flex-col gap-0.5">
                      {list.map((name, i) => {
                        // 💡 修正：只看抽籤結果快照是否記錄「休」，不再退回比對即時班表。
                        // 之前的寫法會讓後續班表異動（換班、手動調整）反過來影響這裡顯示的中籤結果，
                        // 導致「跟現在班表不同就顯示綠色」的錯誤畫面，現在完全以抽籤當下的結果為準。
                        const isWinner = preLeaveData.lotteryResults?.[currentMonth]?.[name]?.[d.day] === '休';
                        return (
                          <div key={i} className={`text-[9px] font-black text-center leading-none truncate border rounded py-1 shadow-sm ${
                            isWinner 
                              ? 'bg-green-700 text-white border-green-800' 
                              : (isMonthDrawn ? 'bg-white text-gray-400 border-gray-200 line-through decoration-gray-300' : 'bg-white text-blue-500 border-blue-100')
                          }`}>
                            {name}
                          </div>
                        );
                      })}
                    </div>
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="border-t bg-gray-50 shadow-inner relative">
        {/* 1. 抽籤鎖定提示 */}
        {isMonthDrawn && (
          <div className="absolute top-[-20px] left-1/2 transform -translate-x-1/2 bg-red-600 text-white px-6 py-1 rounded-t-xl font-black text-xs shadow-lg flex items-center gap-2 z-10 whitespace-nowrap">
            <Lock size={14}/> 本月已抽籤完畢，功能已鎖定
          </div>
        )}

        {/* 2. 標題列：點擊展開/收合 */}
        <div 
          className="p-3 flex items-center justify-between cursor-pointer hover:bg-gray-100 transition-colors"
          onClick={() => setIsRulesExpanded(!isRulesExpanded)}
        >
          <div className="flex items-center gap-2">
            <Settings size={18} className="text-gray-600"/>
            <span className="text-sm font-black text-gray-700">預假規範 {isRulesExpanded ? '▲' : '▼'}</span>
          </div>
          <span className="text-[9px] text-gray-400 font-bold bg-gray-200 px-2 py-0.5 rounded-full">
            {isMonthDrawn ? "已抽籤" : (preLeaveData.autoSuspendedMonths || []).includes(currentMonth) ? "手動模式，等待手動抽籤" : `每月 ${preLeaveData.lotteryDay || 15} 號抽`}
          </span>
        </div>

        {/* 3. 展開內容區 */}
        {isRulesExpanded && (
          <div className="p-3 pt-0 border-t border-gray-200 bg-white">
            <div className="flex flex-wrap gap-2 mt-3">
              <div className="flex-1 flex gap-2">
                <div className="flex-1 bg-gray-50 p-2 rounded-lg border border-gray-200">
                  <div className="text-[9px] font-black text-gray-400 mb-1">假日名額</div>
                  <input type="number" value={preLeaveData.weekendLimit || 10} onChange={e => handleAdminSettingChange('holiday', parseInt(e.target.value) || 0)} className="w-full bg-transparent font-bold text-blue-600 text-sm outline-none" disabled={!isAdmin || isMonthDrawn} />
                </div>
                <div className="flex-1 bg-gray-50 p-2 rounded-lg border border-gray-200">
                  <div className="text-[9px] font-black text-gray-400 mb-1">平日名額</div>
                  <input type="number" value={preLeaveData.weekdayLimit || 3} onChange={e => handleAdminSettingChange('weekday', parseInt(e.target.value) || 0)} className="w-full bg-transparent font-bold text-blue-600 text-sm outline-none" disabled={!isAdmin || isMonthDrawn} />
                </div>
                <div className="flex-1 bg-gray-50 p-2 rounded-lg border border-gray-200">
                  <div className="text-[9px] font-black text-gray-400 mb-1">抽籤日</div>
                  <input type="number" value={preLeaveData.lotteryDay || 15} onChange={e => handleAdminSettingChange('lotteryDay', parseInt(e.target.value) || 1)} className="w-full bg-transparent font-bold text-blue-600 text-sm outline-none" disabled={!isAdmin || isMonthDrawn} />
                </div>
              </div>

              <div className="flex w-full gap-2 mt-1">
                {!isMonthDrawn && isAdmin && (
                  <button onClick={handleLottery} className="flex-1 py-2 bg-red-500 text-white rounded-lg text-xs font-black shadow-sm active:scale-95 transition-transform">
                    <Dice5 size={14} className="inline mr-1"/>立即抽籤
                  </button>
                )}
                {isMonthDrawn && isAdmin && (
                  <button
                    onClick={() => {
                      const ok = window.confirm(
                        `⚠️ 即將解除「${currentMonth}」的抽籤鎖定，這是完整還原：\n\n` +
                        `・系統會自動用上次的抽籤結果，把所有申請人（不管中籤或未中）的「預假」標記還原回去，同仁不需要重新申請\n` +
                        `・這次抽籤造成班表上的「休」也會一併撤銷、清空回原樣，真正回到抽籤前的狀態\n` +
                        `・跟這次抽籤無關、班表上本來就存在的其他排班內容不會受影響\n` +
                        `・解鎖前會自動存一份備份，之後可以隨時用「還原至解鎖前」一鍵撤銷這次解鎖\n` +
                        `・這個月份會「永久」改為手動抽籤模式，不會再被系統自動觸發，之後不管解鎖或重抽幾次都一樣，\n` +
                        `　需要您自行點擊「立即抽籤」手動執行（該按鈕解鎖後就會出現）\n\n` +
                        `確定要解鎖嗎？`
                      );
                      if (ok) resetMonthDraw(currentMonth);
                    }}
                    className="flex-1 py-2 bg-amber-500 text-white rounded-lg text-xs font-black shadow-sm active:scale-95 transition-transform"
                  >
                    <Undo2 size={14} className="inline mr-1"/>解鎖本月（完整還原）
                  </button>
                )}
                {isAdmin && (preLeaveData.monthsWithPreUnlockBackup || []).includes(currentMonth) && (
                  <button
                    onClick={() => restorePreUnlockBackup(currentMonth)}
                    title="還原至上次解鎖前的狀態（包含班表、申請紀錄、抽籤結果）"
                    className="flex-1 py-2 bg-rose-600 text-white rounded-lg text-xs font-black shadow-sm active:scale-95 transition-transform"
                  >
                    <Undo2 size={14} className="inline mr-1"/>還原至解鎖前
                  </button>
                )}
                <button onClick={handleExportPreLeave} className="flex-1 py-2 bg-green-600 text-white rounded-lg text-xs font-bold shadow-sm active:scale-95 transition-transform">
                  <Download size={14} className="inline mr-1"/>匯出 CSV
                </button>
                <button onClick={handleExportMonthJSON} className="flex-1 py-2 bg-slate-700 text-white rounded-lg text-xs font-bold shadow-sm active:scale-95 transition-transform">
                  <Download size={14} className="inline mr-1"/>下載本月 JSON 備份
                </button>
                {isAdmin && (
                  <>
                    <button onClick={() => monthBackupInputRef.current?.click()} className="flex-1 py-2 bg-slate-500 text-white rounded-lg text-xs font-bold shadow-sm active:scale-95 transition-transform">
                      <Upload size={14} className="inline mr-1"/>上傳並還原本月備份
                    </button>
                    <input
                      type="file" ref={monthBackupInputRef} className="hidden" accept=".json"
                      onChange={(e) => { const f = e.target.files[0]; if (f) handleImportMonthJSON(f); e.target.value = ''; }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const RecordsView = ({ currentUser, swapRequests, onAction, onApprove, setRejectingReq, schedule, currentMonth }) => {
  const [dateRange, setDateRange] = useState({ 
    start: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], 
    end: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] 
  });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, req: null, action: '' });
  const isAdmin = currentUser?.role === '0';

  const formatSafeDate = (req) => {
    if (!req) return "未知時間";

    const ts = req.timestamp || 
               req.timeStamp || 
               req.time || 
               req.createdAt || 
               req.date;

    if (!ts) {
      if (typeof req.toDate === 'function') return req.toDate().toLocaleString();
      return "未知時間";
    }

    if (typeof ts === 'number') return new Date(ts).toLocaleString();

    if (typeof ts === 'object' && ts.seconds) {
      return new Date(ts.seconds * 1000).toLocaleString();
    }

    if (typeof ts === 'object' && typeof ts.toDate === 'function') {
      return ts.toDate().toLocaleString();
    }

    const parsed = new Date(ts);
    if (!isNaN(parsed.getTime())) return parsed.toLocaleString();

    if (typeof ts === 'string' && ts.trim() !== "") return ts;

    return "未知時間";
  };

  const pendingList = useMemo(() => {
      return swapRequests.filter(req => {
        const isClosed = req.status === 'Approved' || req.status === 'Rejected' || req.status === 'Deleted';
        if (isClosed) return false;

        const isParticipant = 
          req.creatorId === currentUser.id || 
          req.targetId === currentUser.id || 
          (req.participants && req.participants.some(p => p.id === currentUser.id));

        if (isAdmin) {
          return isParticipant || req.status === 'PendingAdmin';
        }

        return isParticipant;
      }).sort((a, b) => a.timestamp - b.timestamp);
    }, [swapRequests, isAdmin, currentUser]);  

    const historyList = useMemo(() => {
        return swapRequests.filter(req => {
          const isClosed = req.status === 'Approved' || req.status === 'Rejected' || req.status === 'Deleted';
          if (!isClosed) return false;

          const isInRange = req.date >= dateRange.start && req.date <= dateRange.end;
          if (!isInRange) return false;

          const isParticipant = 
            req.creatorId === currentUser.id || 
            req.targetId === currentUser.id || 
            (req.participants && req.participants.some(p => p.id === currentUser.id));

          return isAdmin || isParticipant;
        }).sort((a, b) => b.timestamp - a.timestamp);
      }, [swapRequests, isAdmin, currentUser, dateRange]);

  const handleDownloadCSV = () => {
    const approved = swapRequests.filter(r => r.status === 'Approved');
    let csv = "\ufeff日期,申請人,申請人原班,對象,對象原班,送出時間,類型\n";
    approved.forEach(r => {
      csv += `${r.isBundle ? r.startDate + '~' + r.endDate : r.date},${r.creatorName},${r.creatorShift},${r.targetName},${r.targetShift},"${new Date(r.timestamp).toLocaleString()}",${r.isBundle ? '整段換班' : '單日換班'}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `核定換班紀錄_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  const triggerAction = (req, action) => {
    if (action === 'Reject' || action === 'Delete') {
      setConfirmModal({ isOpen: true, req, action });
    } else {
      onAction(req, action);
    }
  };

  const StatusProgress = ({ req }) => {
    const isRejected = req.status === 'Rejected';

    const isStep2Completed = req.status === 'PendingAdmin' || req.status === 'Approved' || (isRejected && !req.adminNote);
    const isStep3Completed = req.status === 'Approved' || (isRejected && req.adminNote);

    const steps = [
      { id: '1', label: '申請人', active: true, color: 'bg-green-500' },
      { 
        id: '2', 
        label: '同仁核定', 
        active: isStep2Completed, 
        color: (isRejected && !req.adminNote) ? 'bg-red-500' : 'bg-green-500' 
      },
      { 
        id: '3', 
        label: '組長核定', 
        active: isStep3Completed, 
        color: (isRejected && req.adminNote) ? 'bg-red-500' : 'bg-green-500' 
      }
    ];

    return (
      <div className="flex items-center gap-1 mt-2">
        {steps.map((s, idx) => (
          <React.Fragment key={s.id}>
            <div className="flex flex-col items-center">
              <div className={`w-3.5 h-3.5 rounded-full ${s.active ? s.color : 'bg-gray-200'} border-2 border-white shadow-sm flex items-center justify-center`}>
                {s.active && <Check size={10} className="text-white"/>}
              </div>
              <span className={`text-[8px] mt-1 font-black ${s.active ? 'text-gray-600' : 'text-gray-300'}`}>{s.label}</span>
            </div>
            {idx < steps.length - 1 && (
              <div className={`h-[1px] w-6 mb-3 ${steps[idx+1].active ? steps[idx+1].color : 'bg-gray-100'}`}></div>
            )}
          </React.Fragment>
        ))}
      </div>
    );
  };

  return (
    <div className="flex-grow bg-gray-50 p-3 sm:p-4 font-sans overflow-auto">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-black text-gray-800 flex items-center gap-2"><ClipboardList className="text-indigo-600"/> 換班與審核紀錄</h2>
          {isAdmin && (
            <button onClick={handleDownloadCSV} className="bg-green-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow hover:bg-green-800 flex items-center gap-1 transition-all">
              <Download size={14}/> 匯出核定紀錄
            </button>
          )}
        </div>

        <section className="space-y-3">
          <h3 className="text-xs font-black text-indigo-400 border-l-4 border-indigo-400 pl-2 uppercase tracking-widest">待處理流程 ({pendingList.length})</h3>
          {pendingList.length === 0 ? <div className="bg-white p-10 rounded-2xl border border-dashed text-center text-gray-300 italic font-bold">目前無待核定資料</div> :
            pendingList.map(req => {
              const reqMonthKey = req.date ? req.date.substring(0, 7) : currentMonth;
              // 💡 修正：req.day 可能因為舊資料/建立當下沒寫入而是空的，
              // 這裡加上防呆，優先用 req.day，沒有的話就從 req.date 反推當月的「日」，
              // 避免誤判成「找不到班別」而顯示錯誤的已更動警告
              const fallbackDay = req.date ? Number(req.date.split('-')[2]) : null;
              const checkDays = req.isBundle ? req.daysToSwap : [req.day ?? fallbackDay];

              const normalize = (v) => {
                const s = (v === null || v === undefined) ? "-" : String(v).trim();
                return (s === "" || s === "-") ? "-" : s;
              };
              const clean = (val) => val.replace(/#|\(國\)/g, '');

              // 💡 修正：改為檢查「所有參與者」的班別是否都跟申請當下記錄的一致，
              // 不再只檢查被申請人一個人，避免漏掉發起人或第三、四位參與者的班別變動
              const isShiftMismatched = checkDays.some(d => {
                const isFullDate = String(d).includes('-');
                const targetMonth = isFullDate ? d.substring(0, 7) : reqMonthKey;
                const dayKey = isFullDate ? Number(d.split('-')[2]) : d;

                if (Array.isArray(req.participants) && req.participants.length > 0) {
                  return req.participants.some(p => {
                    const rawCur = schedule[targetMonth]?.[p.name]?.[dayKey];
                    return clean(normalize(rawCur)) !== clean(normalize(p.oldShift));
                  });
                }

                // 相容沒有 participants 的極舊資料：退回只檢查被申請人
                const rawCurTarget = schedule[targetMonth]?.[req.targetName]?.[dayKey];
                return clean(normalize(rawCurTarget)) !== clean(normalize(req.targetShift));
              });

              return (
                <div key={req.id} className="bg-white p-5 rounded-3xl shadow-sm border border-l-8 border-l-indigo-400 space-y-4">
                  <div className="flex justify-between items-start">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-indigo-600 text-lg">{req.isBundle ? `${req.startDate}~${req.endDate}` : req.date}</span>
                      {req.isBundle && <span className="text-[10px] bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-lg font-black uppercase">整段</span>}
                    </div>
                  <span className="text-[10px] text-gray-400 font-bold bg-gray-50 px-2 py-1 rounded-lg">🕒 {formatSafeDate(req)}</span>
                  </div>

                  <div className="bg-indigo-50/50 p-4 rounded-2xl border border-indigo-100/50 space-y-3">
                    <div className="text-[11px] font-black text-indigo-800 flex items-center gap-1 opacity-70 uppercase tracking-widest">
                      <ArrowLeftRight size={12} /> 參與同仁與班別更動：
                    </div>

                    <div className="grid grid-cols-1 gap-2">
                      {req.participants ? (
                        req.participants.map((p, idx) => {
                          const nextP = req.participants[(idx + 1) % req.participants.length];

                          const isCreator = p.id === req.creatorId;
                          const approval = req.approvals?.find(a => a.id === p.id);

                          return (
                            <div key={idx} className="flex items-center justify-between bg-white px-3 py-2.5 rounded-xl shadow-sm border border-indigo-100/30">
                              <div className="flex items-center gap-2">
                                <span className="w-5 h-5 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center text-[10px] font-black">{idx + 1}</span>
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-black text-sm text-gray-700">{p.name}</span>

                                    {isCreator ? (
                                      <span className="text-[10px] bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded-md font-bold italic">發起</span>
                                    ) : (
                                      approval?.status === 'Approved' ? (
                                        <CheckCircle2 size={14} className="text-green-500" />
                                      ) : (
                                        <Clock size={14} className="text-amber-500 animate-pulse" />
                                      )
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <span className="text-gray-400 text-xs font-bold">({p.oldShift})</span>
                                <span className="text-indigo-400 text-xs">→</span>
                                <span className="text-indigo-700 font-black text-xs bg-indigo-50 px-2 py-1 rounded-lg shadow-inner">
                                  ({nextP.oldShift})
                                </span>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="flex items-center justify-between bg-white px-3 py-2.5 rounded-xl shadow-sm">
                          <span className="font-black text-sm">{req.creatorName} ⇄ {req.targetName}</span>
                          <span className="text-xs text-indigo-600 font-bold">({req.creatorShift} ⇄ {req.targetShift})</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row justify-between items-end sm:items-center gap-4 pt-2 border-t border-gray-50">
                    <StatusProgress req={req}/>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-dashed border-gray-100 w-full">

                    {req.status === 'WaitingParticipants' && 
                    req.participants?.some(p => p.id === currentUser.id) && 
                    req.creatorId !== currentUser.id &&
                    req.approvals?.find(a => a.id === currentUser.id)?.status === 'Pending' && (
                      <div className="flex flex-row flex-wrap gap-2 w-full">
                        <button
                          onClick={() => onApprove(req.id)}
                          className="flex-1 min-w-[120px] py-2 px-3 bg-green-500 text-white rounded-xl font-black text-xs md:text-sm shadow-md hover:bg-green-600 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <CheckCircle2 size={14} /> 核定換班
                        </button>

                        <button
                          onClick={() => triggerAction(req, 'Reject')} 
                          className="flex-1 min-w-[80px] py-2 px-3 bg-rose-50 text-rose-600 border border-rose-100 rounded-xl font-black text-xs md:text-sm hover:bg-rose-100 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <ShieldAlert size={14} /> 否決
                        </button>
                      </div>
                    )}

                    {req.creatorId === currentUser.id && (req.status === 'WaitingParticipants' || req.status === 'PendingAdmin') && (
                      <button
                        onClick={() => triggerAction(req, 'Delete')}
                        className="w-full py-2 px-3 bg-gray-100 text-gray-500 rounded-xl font-black text-xs md:text-sm hover:bg-gray-200 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Undo2 size={14} /> 撤回申請
                      </button>
                    )}

                    {isAdmin && req.status === 'PendingAdmin' && (
                      <div className="flex flex-row flex-wrap gap-2 w-full">
                        <button
                          onClick={() => onAction(req, 'Approve')} 
                          className="flex-1 min-w-[120px] py-2 px-3 bg-indigo-600 text-white rounded-xl font-black text-xs md:text-sm shadow-md hover:bg-indigo-700 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <ShieldCheck size={14} /> 組長核定
                        </button>
                        <button
                          onClick={() => setRejectingReq(req)}
                          className="flex-1 min-w-[80px] py-2 px-3 bg-rose-50 text-rose-600 border border-rose-100 rounded-xl font-black text-xs md:text-sm hover:bg-rose-100 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <ShieldAlert size={14} /> 否決
                        </button>
                      </div>
                    )}
                  </div>
                  </div>

                  {isShiftMismatched && (
                    <div className="mt-2 text-[10px] bg-red-50 text-red-600 p-3 rounded-2xl font-black border border-red-100 flex items-center gap-2 animate-pulse">
                      <AlertCircle size={16}/> 警告：系統偵測到原始班別已更動，請再次確認！
                    </div>
                  )}
                </div>
              );
            })}
        </section>

        <section className="space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="text-xs font-black text-gray-400 border-l-4 border-gray-300 pl-2 uppercase tracking-widest">歷史紀錄</h3>
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border text-[10px] font-bold">
              <input type="date" value={dateRange.start} onChange={e=>setDateRange({...dateRange, start:e.target.value})} className="border-0 outline-none p-1 text-gray-400 bg-transparent"/>
              <span className="text-gray-300 px-1">~</span>
              <input type="date" value={dateRange.end} onChange={e=>setDateRange({...dateRange, end:e.target.value})} className="border-0 outline-none p-1 text-gray-400 bg-transparent"/>
            </div>
          </div>
          <div className="bg-white rounded-2xl shadow-sm border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-gray-50 border-b text-[10px] text-gray-400 font-black uppercase tracking-tighter">
                  <tr><th className="p-4">對象日期</th><th className="p-4">人員與對話</th><th className="p-4 text-center">狀態</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {historyList.map(req => (
                    <tr key={req.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-4">
                        <div className="font-black text-gray-700">{req.isBundle ? `${req.startDate}~${req.endDate}` : req.date}</div>
                        <div className="text-[9px] text-gray-400">申請: {formatSafeDate(req).includes(' ') ? formatSafeDate(req).split(' ')[0] : formatSafeDate(req)}</div>
                      </td>
                      <td className="p-4 font-bold text-gray-700">
                        {req.participants ? (
                          <div className="flex flex-col gap-0.5">
                            <div className="text-blue-700">
                              {req.participants.map(p => p.name).join(' → ')}
                            </div>
                            <div className="text-[10px] text-gray-400 font-normal">
                              {req.participants.map((p, idx) => {
                                const nextP = req.participants[(idx + 1) % req.participants.length];
                                return `${p.name}(${p.oldShift}→${nextP.oldShift})`;
                              }).join(', ')}
                            </div>
                          </div>
                        ) : (
                          `${req.creatorName}(${req.creatorShift}) ⇄ ${req.targetName}(${req.targetShift})`
                        )}
                      </td>
                      <td className="p-4 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black shadow-sm ${req.status==='Approved'?'bg-green-100 text-green-600':req.status==='Rejected'?'bg-red-50 text-red-600':'bg-gray-100 text-gray-400'}`}>
                            {req.status==='Approved'?'已完成':req.status==='Rejected'?'已否決':'已撤回'}
                          </span>

                          {req.status === 'Rejected' && req.adminNote && (
                            <details className="text-[10px] text-left max-w-[150px] cursor-pointer mt-1">
                              <summary className="text-gray-400 font-bold hover:text-red-500 transition-colors select-none">查看原因</summary>
                              <div className="bg-red-50 text-red-700 p-2 rounded-lg mt-1 border border-red-100 font-medium break-words leading-tight">
                                {req.adminNote}
                              </div>
                            </details>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <Modal 
        isOpen={confirmModal.isOpen} 
        onClose={() => setConfirmModal({ ...confirmModal, isOpen: false })}
        onConfirm={() => { onAction(confirmModal.req, confirmModal.action); setConfirmModal({ isOpen: false, req: null, action: '' }); }}
        title={confirmModal.action === 'Reject' ? "確定否決換班？" : "確定撤回申請？"}
        message={confirmModal.action === 'Reject' ? "否決後該申請將失效，對象同仁需重新發起。" : "撤回後該紀錄將從待核定名單中移除。"}
      />
    </div>
  );
};

const AccountManagementView = ({ employees, updateEmployees, setDeleteTarget, onExportFullBackup, onImportFullBackup, currentUser, mainDocRef }) => {
  const [formData, setFormData] = useState({ id: '', name: '', role: '1', labor: 'N', campus: '斗六' });
  const [editingId, setEditingId] = useState(null);
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const importRef = useRef(null);
  const backupRef = useRef(null);

  const getRoleLabel = (role) => {
    const map = { '0': '管理員', '1': '一般藥師', '2': '書記', '3': '藥庫藥師' };
    return map[role] || '一般藥師';
  };

  // 💡 修正核心：拖曳排序不再直接覆寫本地陣列，而是透過 Firestore transaction
  // 以「雲端最新資料」為基礎進行操作，避免跟其他人同時編輯時互相蓋掉
  const onDrop = (targetIdx) => {
    if (draggedIdx === null) return;
    const fromIdx = draggedIdx;
    updateEmployees(latest => {
      // 用「目前畫面上的順序(本地 employees)」對照「雲端最新清單」做順序重排
      // 因為排序是視覺操作，用本地順序去重排雲端最新資料是最直覺的方式
      const localOrderIds = employees.map(e => e.id);
      const latestById = new Map(latest.map(e => [e.id, e]));
      // 以本地順序為主排序，若雲端有本地沒有的新資料(代表別人剛新增)，一律補在最後面
      const ordered = localOrderIds.filter(id => latestById.has(id)).map(id => latestById.get(id));
      latest.forEach(e => { if (!localOrderIds.includes(e.id)) ordered.push(e); });

      const next = [...ordered];
      const item = next.splice(fromIdx, 1)[0];
      next.splice(targetIdx, 0, item);
      return next;
    });
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  const handleExport = () => {
    // 名冊匯出不含密碼（密碼改由 Firebase Authentication 保管）
    let csv = "\ufeff員編,姓名,角色(0:管理1:藥師2:書記3:藥庫),適用勞基法(Y/N),院區\n";
    employees.filter(e => !e.isSeparator).forEach(emp => {
      csv += `${emp.id},${emp.name},${emp.role},${emp.labor},${getCampus(emp)}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `藥劑部人員名冊.csv`;
    link.click();
  };

  const handleImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rows = ev.target.result.split(/\r?\n/).map(r => r.trim()).filter(Boolean).slice(1);
      const parsedRows = rows.map(r => {
        // 相容新舊格式：舊版 6 欄（第 5 欄是密碼，忽略），新版 5 欄
        const cols = r.split(',');
        const [id, name, role, labor] = cols;
        const campus = cols.length >= 6 ? cols[5] : cols[4];
        return { id, name, role, labor, campus: (campus || '').trim() === '虎尾' ? '虎尾' : '斗六' };
      }).filter(r => r.id && r.name);

      // 💡 修正：以 Firestore 最新清單為基礎新增，避免匯入時把別人剛新增/編輯的人員蓋掉
      updateEmployees(latest => {
        let addedCount = 0;
        const existingIds = new Set(latest.map(emp => emp.id));
        const nextEmployees = [...latest];
        parsedRows.forEach(({ id, name, role, labor, campus }) => {
          if (!existingIds.has(id)) {
            const isNC = (id === "E1" || id === "E2" || id === "E3" || name.includes("夜診"));
            nextEmployees.push({ id, name, role: role || '1', labor: labor || 'N', campus: campus || '斗六', isNightClinic: isNC });
            existingIds.add(id);
            addedCount++;
          }
        });
        setTimeout(() => {
          if (addedCount > 0) alert(`匯入完成！共新增 ${addedCount} 名新員工，已重複的員編已自動忽略。`);
          else alert("匯入檔案中沒有新的人員資料。");
        }, 0);
        return nextEmployees;
      });
    };
    reader.readAsText(file);
  };

  return (
    <div className="p-4 max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 font-sans">
      <div className="lg:col-span-12">
        <AuthMigrationPanel app={app} db={db} mainDocRef={mainDocRef} employees={employees} currentUser={currentUser} />
      </div>
      <div className="lg:col-span-4 bg-white p-5 rounded-3xl shadow border h-fit">
        <h2 className="text-lg font-black mb-4 flex items-center gap-2 text-gray-800"><UserCog size={20}/> 人員管理</h2>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          // 不寫入任何密碼欄位
          // eslint-disable-next-line no-unused-vars
          const { password: _pwd, ...submittedData } = formData;
          const isEditing = !!editingId;
          // 💡 修正核心：新增/編輯人員一律以 Firestore 「當下最新」的清單為基礎操作
          // 不再使用本地(可能過時)的 employees 陣列直接覆寫，杜絕「剛新增的人被別人洗掉」的問題
          updateEmployees(latest => {
            if (isEditing) {
              return latest.map(emp => emp.id === editingId ? { ...emp, ...submittedData } : emp);
            }
            const isDuplicate = latest.some(emp => emp.id === submittedData.id);
            if (isDuplicate) {
              setTimeout(() => alert("該員編已存在，系統已自動忽略。"), 0);
              return latest;
            }
            setTimeout(() => alert("成功新增 1 名員工。"), 0);
            return [...latest, submittedData];
          });
          setEditingId(null);
          setFormData({id: '', name: '', role: '1', labor: 'N', campus: '斗六'});
        }}>
          <div className="grid grid-cols-2 gap-2">
            <input className="border p-2 rounded-xl text-sm font-mono outline-none" placeholder="員編" value={formData.id} onChange={e => setFormData({...formData, id: e.target.value})} disabled={!!editingId} />
            <input className="border p-2 rounded-xl text-sm outline-none font-bold" placeholder="姓名" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
          </div>
          <div className="grid grid-cols-1 gap-2">
            <select className="border p-2 rounded-xl text-sm bg-white font-bold" value={formData.role} onChange={e => setFormData({...formData, role: e.target.value})}>
              <option value="0">管理員 (0)</option>
              <option value="1">一般藥師 (1)</option>
              <option value="2">書記 (2)</option>
              <option value="3">藥庫藥師 (3)</option>
            </select>
          </div>
          <div className="grid grid-cols-1">
            <select className="border p-2 rounded-xl text-sm bg-white font-bold" value={formData.labor} onChange={e => setFormData({...formData, labor: e.target.value})}>
              <option value="Y">適用勞基法 (Y)</option>
              <option value="N">不適用勞基法 (N)</option>
            </select>
          </div>
          <div className="grid grid-cols-1">
            <select className="border p-2 rounded-xl text-sm bg-white font-bold" value={formData.campus || '斗六'} onChange={e => setFormData({...formData, campus: e.target.value})}>
              <option value="斗六">斗六院區（可登入系統）</option>
              <option value="虎尾">虎尾院區（僅員工資料建置，不可登入）</option>
            </select>
          </div>
          <button className={`w-full py-2 rounded-xl text-white font-bold shadow transition-all ${editingId ? 'bg-orange-500' : 'bg-blue-600'}`}>{editingId ? '更新帳號' : '新增帳號'}</button>
          <hr className="my-2" />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => importRef.current.click()} className="py-2 border rounded-xl text-xs font-black hover:bg-gray-50 flex items-center justify-center gap-1"><Upload size={14}/> 匯入名冊</button>
            <input type="file" ref={importRef} className="hidden" accept=".csv" onChange={handleImport} />
            <button type="button" onClick={handleExport} className="py-2 border rounded-xl text-xs font-black hover:bg-gray-50 flex items-center justify-center gap-1"><Download size={14}/> 匯出名冊</button>
          </div>
          <button type="button" onClick={() => updateEmployees(latest => [...latest, { id: `SEP-${Date.now()}`, isSeparator: true }])} className="w-full mt-2 py-2 border-2 border-dashed rounded-xl text-[10px] font-black text-gray-400 hover:bg-gray-50 transition-all">插入分組分隔線</button>
        </form>

        {/* 💡 全系統備份 / 還原：因應 Firestore 單一文件欄位數上限，提供完整 JSON 備份下載與還原 */}
        <div className="mt-4 pt-4 border-t border-dashed">
          <div className="text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">系統完整備份 (含所有月份班表/預假/顏色)</div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onExportFullBackup} className="py-2 border-2 border-emerald-200 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-black hover:bg-emerald-100 flex items-center justify-center gap-1"><Download size={14}/> 下載完整備份</button>
            <button type="button" onClick={() => backupRef.current.click()} className="py-2 border-2 border-amber-200 bg-amber-50 text-amber-700 rounded-xl text-xs font-black hover:bg-amber-100 flex items-center justify-center gap-1"><Upload size={14}/> 上傳並還原</button>
            <input type="file" ref={backupRef} className="hidden" accept=".json" onChange={(e) => { const f = e.target.files[0]; if (f) onImportFullBackup(f); e.target.value = ''; }} />
          </div>
          <p className="text-[9px] text-gray-400 mt-2 leading-relaxed">建議定期下載備份保存在自己的電腦；若雲端資料異常，可用備份檔還原。還原前系統會再次跟您確認。</p>
        </div>
      </div>
      <div className="lg:col-span-8 bg-white rounded-3xl shadow border flex flex-col h-[650px]"> 
        <div className="flex-1 overflow-y-auto"> {/* 💡 這是讓內容可以捲動的關鍵 */}
          <table className="w-full text-sm border-collapse">
          <thead className="bg-gray-50 border-b text-[10px] font-black uppercase text-gray-400 sticky top-0 z-10">
            <tr>
              <th className="p-4 w-10 bg-gray-50"></th>
              <th className="p-4 text-left bg-gray-50">員編</th>
              <th className="p-4 text-left bg-gray-50">姓名</th>
              <th className="p-4 text-left bg-gray-50">角色</th>
              <th className="p-4 text-right bg-gray-50">操作</th>
            </tr>
          </thead>
            <tbody>
              {employees.map((emp, idx) => (
                <tr 
                  key={emp.id} 
                  draggable 
                  onDragStart={() => setDraggedIdx(idx)} 
                  onDragOver={e => { e.preventDefault(); setDragOverIdx(idx); }} 
                  onDrop={() => onDrop(idx)} 
                  className={`transition-all border-b last:border-0 group cursor-move ${emp.isSeparator ? 'bg-gray-100 h-[4px]' : 'hover:bg-blue-50'} ${dragOverIdx === idx ? 'border-t-4 border-t-blue-400' : ''}`}
                >
                  <td className="p-4 text-gray-300 group-hover:text-blue-500"><GripVertical size={16}/></td>
                  {emp.isSeparator ? <td colSpan={3} className="p-4 italic text-[10px] text-gray-400">分組線</td> : (
                    <>
                      <td className="p-4 font-mono text-xs">{emp.id}</td>
                      <td className="p-4 font-bold">{emp.name}</td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${emp.role === '0' ? 'bg-purple-100 text-purple-600' : emp.role === '1' ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-500'}`}>
                          {getRoleLabel(emp.role)}
                        </span>
                        <span className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-black ${getCampus(emp) === '虎尾' ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'}`}>
                          {getCampus(emp)}院區
                        </span>
                        {typeof emp.password === 'string' && emp.password !== '' && (
                          <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-600" title="這位同仁的密碼還存在名冊中，請按上方「開始轉換」或請同仁登入一次">
                            尚未轉換帳號
                          </span>
                        )}
                      </td>
                    </>
                  )}
                  <td className="p-4 text-right">
                    {!emp.isSeparator && (
                      <>
                        <button onClick={() => { setEditingId(emp.id); setFormData({ ...emp, campus: getCampus(emp) }); }} className="text-blue-500 text-xs font-black mr-3">編輯</button>
                        {/* 忘記密碼：同仁聯絡門診組長 → 管理員在 Firebase 主控台刪除帳號（見上方面板） */}
                      </>
                    )}
                    <button onClick={() => setDeleteTarget(emp)} className="text-red-400 hover:text-red-600 transition-all"><Trash2 size={16}/></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* 表格底部固定顯示統計 */}
        <div className="p-3 bg-gray-50 border-t text-[10px] font-black text-gray-400 text-center rounded-b-3xl">
          總計：{employees.filter(e => !e.isSeparator).length} 位人員
        </div>
      </div>
    </div>
  );
};

const ShiftsManagementView = ({ shifts, updateShifts, holidays, updateHolidays, setDeleteShiftTarget, personDayRules, updatePersonDayRules }) => {
  const [formData, setFormData] = useState({ name: '', code: '', isRegular: 'N', regularDays: [] });
  const [editingId, setEditingId] = useState(null);
  const [ruleFormData, setRuleFormData] = useState({ pattern: '', value: '0.5', mode: 'exact' });
  const [editingRuleId, setEditingRuleId] = useState(null);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState(null); 
  const shiftImportRef = useRef(null);
  const ruleImportRef = useRef(null);

  const toggleDay = (day) => {
    const next = formData.regularDays.includes(day) 
      ? formData.regularDays.filter(d => d !== day) 
      : [...formData.regularDays, day];
    setFormData({ ...formData, regularDays: next });
  };

  const handleExportShifts = () => {
    let csv = "\ufeff縮寫,代碼,常態班(Y/N),常態日期(逗號隔開)\n";
    shifts.forEach(s => {
      if (!s.isSeparator) {
        csv += `${s.name},${s.code},${s.isRegular},"${s.regularDays.join(',')}"\n`;
      }
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `班別代碼清單.csv`;
    link.click();
  };

  const handleImportShifts = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rows = ev.target.result.split(/\r?\n/).map(r => r.trim()).filter(Boolean).slice(1);
      const next = rows.map(r => {
        const parts = r.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/); 
        if (parts.length >= 2) {
          const name = parts[0].replace(/^"|"$/g, '');
          const code = parts[1].replace(/^"|"$/g, '');
          const isReg = parts[2] ? parts[2].replace(/^"|"$/g, '') : 'N';
          const daysStr = parts[3] ? parts[3].replace(/^"|"$/g, '') : '';
          return { id: `S-${Date.now()}-${Math.random()}`, name, code, isRegular: isReg, regularDays: daysStr ? daysStr.split(',') : [] };
        }
        return null;
      }).filter(Boolean);
      if (next.length > 0) { updateShifts(() => next); alert(`匯入完成，已載入 ${next.length} 個班別。`); }
    };
    reader.readAsText(file); e.target.value = '';
  };

  const handleExportRules = () => {
    let csv = "\ufeff模式(exact/suffix),對照關鍵字,人日數\n";
    personDayRules.forEach(r => {
      csv += `${r.mode},${r.pattern},${r.value}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `人日數對照規則.csv`;
    link.click();
  };

  const handleImportRules = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rows = ev.target.result.split(/\r?\n/).map(r => r.trim()).filter(Boolean).slice(1);
      const next = rows.map((r, i) => {
        const [mode, pattern, value] = r.split(',');
        if (mode && pattern) return { id: Date.now() + i, mode, pattern, value: value || '0.5' };
        return null;
      }).filter(Boolean);
      if (next.length > 0) { updatePersonDayRules(() => next); alert(`匯入成功，已載入 ${next.length} 筆規則。`); }
    };
    reader.readAsText(file); e.target.value = '';
  };

  const handleRuleSubmit = (e) => {
    e.preventDefault();
    if (!ruleFormData.pattern) return;
    if (editingRuleId) {
      updatePersonDayRules(latest => latest.map(r => r.id === editingRuleId ? { ...ruleFormData, id: editingRuleId } : r));
    } else {
      updatePersonDayRules(latest => [...latest, { ...ruleFormData, id: Date.now() }]);
    }
    setEditingRuleId(null);
    setRuleFormData({ pattern: '', value: '0.5', mode: 'exact' });
  };

  return (
      // 💡 調整最外層容器：加入自適應最大寬度與精緻的外距排版
      <div className="p-4 max-w-full lg:max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6 font-sans text-sm items-start">

        {/* 區塊 1：班別代碼管理 (左側獨立區塊) */}
        <div className="bg-white p-5 md:p-6 rounded-3xl shadow border flex flex-col h-auto min-h-[400px] max-h-[85vh]">
          <h2 className="text-lg font-black mb-4 text-gray-800 flex items-center gap-2">
            <CalendarRange size={20}/> 班別代碼管理
          </h2>

          <form className="bg-gray-50 p-4 rounded-2xl border mb-5 space-y-4 shadow-inner" onSubmit={(e) => {
            e.preventDefault();
            if (editingId) updateShifts(latest => latest.map(s => s.id === editingId ? { ...formData, id: editingId } : s));
            else updateShifts(latest => [...latest, { ...formData, id: Date.now() }]);
            setEditingId(null); setFormData({ name: '', code: '', isRegular: 'N', regularDays: [] });
          }}>
            <div className="grid grid-cols-3 gap-2">
              <input className="border p-2 rounded-xl text-sm outline-none font-bold" placeholder="縮寫" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
              <input className="border p-2 rounded-xl text-sm outline-none font-mono" placeholder="代碼" value={formData.code} onChange={e => setFormData({ ...formData, code: e.target.value })} />
              <select className="border p-2 rounded-xl text-sm bg-white font-bold" value={formData.isRegular} onChange={e => setFormData({ ...formData, isRegular: e.target.value })}>
                <option value="Y">常態班</option><option value="N">非常態</option>
              </select>
            </div>
            {formData.isRegular === 'Y' && (
              <div className="flex flex-wrap gap-1.5 p-2 bg-white rounded-xl border border-dashed">
                {[...WEEKDAYS_MAP, "國", "月"].map(day => (
                  <button key={day} type="button" onClick={() => toggleDay(day)} className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${formData.regularDays.includes(day) ? 'bg-blue-600 text-white shadow-sm' : 'bg-gray-100 text-gray-400 hover:bg-gray-200'}`}>{day}</button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button className={`py-2 rounded-xl text-white font-bold shadow transition-all ${editingId ? 'bg-orange-500' : 'bg-blue-600 hover:bg-blue-700'}`}>{editingId ? '更新班別' : '新增班別'}</button>
              <div className="flex gap-1">
                <button type="button" onClick={() => shiftImportRef.current.click()} className="flex-1 bg-gray-100 text-gray-600 py-2 rounded-xl font-bold flex items-center justify-center gap-1 hover:bg-gray-200"><Upload size={14}/> 匯入</button>
                <button type="button" onClick={handleExportShifts} className="flex-1 bg-gray-100 text-gray-600 py-2 rounded-xl font-bold flex items-center justify-center gap-1 hover:bg-gray-200"><Download size={14}/> 匯出</button>
                <input type="file" ref={shiftImportRef} className="hidden" accept=".csv" onChange={handleImportShifts} />
              </div>
            </div>
          </form>

          {/* 💡 自適應滾動表格高度，隨內容多寡自動長高，最多不超過視窗的 45%，不會沈到底部 */}
          <div className="flex-1 overflow-y-auto min-h-[150px] max-h-[45vh] rounded-xl border border-gray-100">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-gray-50 border-b sticky top-0 z-10 font-black text-gray-400 uppercase tracking-tighter shadow-sm">
                <tr><th className="p-3 bg-gray-50">縮寫</th><th className="p-3 bg-gray-50">代碼</th><th className="p-3 bg-gray-50">常態規則</th><th className="p-3 bg-gray-50 text-right">操作</th></tr>
              </thead>
              <tbody className="divide-y">
                {shifts.map(s => !s.isSeparator && (
                  <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="p-3 font-black text-gray-700">{s.name}</td><td className="p-3 font-mono text-gray-400">{s.code}</td>
                    <td className="p-3"><span className="text-[10px] bg-gray-100 px-2 py-0.5 rounded-full font-bold text-gray-500">{s.isRegular === 'Y' ? s.regularDays.join(',') : '無'}</span></td>
                    <td className="p-3 text-right"><button onClick={() => { setEditingId(s.id); setFormData(s); }} className="text-blue-500 mr-2 text-xs font-black">編輯</button><button onClick={() => setDeleteShiftTarget(s)} className="text-red-300 hover:text-red-500"><Trash2 size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 右側欄位：國定假日 + 人日數 (右側垂直堆疊區塊) */}
        <div className="space-y-6 w-full flex flex-col justify-start">

          {/* 區塊 2：國定假日管理 */}
          <div className="bg-white p-5 md:p-6 rounded-3xl shadow border h-auto flex flex-col max-h-[45vh]">
            <h2 className="text-lg font-black mb-4 text-pink-600 flex items-center gap-2">
              <CalendarIcon size={18}/> 國定假日管理
            </h2>
            <div className="flex gap-2 mb-4">
              <input type="date" className="flex-grow border-2 p-2 rounded-xl text-sm outline-none focus:border-pink-300 bg-white" id="h_date" />
              <input type="text" className="flex-grow border-2 p-2 rounded-xl text-sm outline-none font-bold" placeholder="假日備註" id="h_note" />
              <button onClick={() => { const d = document.getElementById('h_date').value, n = document.getElementById('h_note').value; if (d && n) updateHolidays(latest => ({ ...latest, [d]: n })); }} className="bg-pink-600 text-white px-4 py-2 rounded-xl font-bold shadow hover:bg-pink-700 active:scale-95 transition-all whitespace-nowrap">新增</button>
            </div>

            {/* 💡 改為自適應高度，可滑動 */}
            <div className="flex-1 overflow-y-auto min-h-[100px] rounded-xl border border-pink-100">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-pink-50 border-b sticky top-0 z-10 text-[10px] text-pink-700 font-black uppercase tracking-tighter shadow-sm">
                  <tr><th className="p-3 bg-pink-50">日期</th><th className="p-3 bg-pink-50">備註</th><th className="p-3 bg-pink-50 text-right">操作</th></tr>
                </thead>
                <tbody className="divide-y divide-pink-50">
                  {Object.keys(holidays).sort().map(date => (
                    <tr key={date} className="hover:bg-pink-50/30 transition-colors">
                      <td className="p-3 font-mono text-gray-500">{date}</td>
                      <td className="p-3 font-black text-gray-700">{holidays[date]}</td>
                      <td className="p-3 text-right">
                        <button onClick={() => { updateHolidays(latest => { const next = { ...latest }; delete next[date]; return next; }); }} className="text-red-300 hover:text-red-600 transition-all">
                          <Trash2 size={14}/>
                        </button>
                      </td>
                    </tr>
                  ))}
                  {Object.keys(holidays).length === 0 && (
                    <tr><td colSpan="3" className="p-10 text-center text-gray-300 font-bold italic bg-white">尚無假日設定</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 區塊 3：人日數設定區塊 */}
          <div className="bg-white p-5 md:p-6 rounded-3xl shadow border h-auto flex flex-col max-h-[50vh] relative">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <h2 className="text-lg font-black text-teal-600 flex items-center gap-2"><TrendingUp size={18}/> 人日數設定區塊</h2>
              <div className="flex gap-1">
                <button onClick={() => ruleImportRef.current.click()} className="text-[10px] bg-gray-100 text-gray-600 px-2 py-1 rounded font-bold hover:bg-gray-200 transition-colors flex items-center gap-1"><Upload size={10}/> 匯入規則</button>
                <button onClick={handleExportRules} className="text-[10px] bg-gray-100 text-gray-600 px-2 py-1 rounded font-bold hover:bg-gray-200 transition-colors flex items-center gap-1"><Download size={10}/> 匯出規則</button>
                <input type="file" ref={ruleImportRef} className="hidden" accept=".csv" onChange={handleImportRules} />
              </div>
            </div>

            <form className="bg-gray-50 p-4 rounded-2xl border mb-4 space-y-4 shadow-inner" onSubmit={handleRuleSubmit}>
              <div className="grid grid-cols-3 gap-2">
                <input className="border p-2 rounded-xl text-sm font-bold outline-none" placeholder="對照關鍵字/班別" value={ruleFormData.pattern} onChange={e => setRuleFormData({ ...ruleFormData, pattern: e.target.value })} />
                <select className="border p-2 rounded-xl text-sm bg-white font-bold" value={ruleFormData.value} onChange={e => setRuleFormData({ ...ruleFormData, value: e.target.value })}>
                  <option value="0">0 人日</option>
                  <option value="0.5">0.5 人日</option>
                  <option value="1">1.0 人日</option>
                </select>
                <select className="border p-2 rounded-xl text-sm bg-white font-bold" value={ruleFormData.mode} onChange={e => setRuleFormData({ ...ruleFormData, mode: e.target.value })}>
                  <option value="exact">完全相同</option>
                  <option value="suffix">後綴包含</option>
                </select>
              </div>
              <button className={`w-full py-2 rounded-xl text-white font-bold shadow transition-all ${editingRuleId ? 'bg-orange-500' : 'bg-teal-600 hover:bg-teal-700'}`}>{editingRuleId ? '規則更新' : '新增對照規則'}</button>
            </form>

            {/* 💡 改為自適應高度，可滑動 */}
            <div className="flex-1 overflow-y-auto min-h-[100px] rounded-xl border border-teal-100">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-teal-50 border-b sticky top-0 z-10 text-[10px] text-teal-700 font-black uppercase tracking-tighter shadow-sm">
                  <tr><th className="p-3 bg-teal-50">模式</th><th className="p-3 bg-teal-50">對照關鍵字</th><th className="p-3 bg-teal-50">對應值</th><th className="p-3 bg-teal-50 text-right">操作</th></tr>
                </thead>
                <tbody className="divide-y divide-teal-50">
                  {personDayRules.map(rule => (
                    <tr key={rule.id} className="hover:bg-teal-50/30 transition-colors">
                      <td className="p-3 text-[10px] text-gray-400">{rule.mode === 'exact' ? '完全相同' : '後綴包含'}</td>
                      <td className="p-3 font-black text-gray-700">{rule.pattern}</td>
                      <td className="p-3 font-mono text-teal-600 font-black">{rule.value}</td>
                      <td className="p-3 text-right">
                        <button onClick={() => { setEditingRuleId(rule.id); setRuleFormData(rule); }} className="text-blue-500 mr-2 text-xs font-black">編輯</button>
                        <button onClick={() => setDeleteRuleTarget(rule)} className="text-red-300 hover:text-red-600 transition-all"><Trash2 size={14}/></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Modal 
              isOpen={!!deleteRuleTarget} 
              onClose={() => setDeleteRuleTarget(null)} 
              onConfirm={() => { updatePersonDayRules(latest => latest.filter(r => r.id !== deleteRuleTarget.id)); setDeleteRuleTarget(null); }} 
              title="確定刪除班別？" 
              message={`確定刪除班別？移除 ${deleteRuleTarget?.pattern} 將影響人日數計算。`} 
            />
          </div>
        </div>

      </div>
  );
  };

const ManagementReportView = ({ currentMonth, employees, schedule, personDayRules, holidays, shifts, cellColors, kpiItems = [], pendingCodeSwaps = [], onCodeDownload }) => {
  const [reportType, setReportType] = useState('personDays'); 
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });

  const isFourWeekMode = reportType === 'shiftCode';
  const isNightFeeMode = reportType === 'nightFee';

  const hasSupportData = useMemo(() => {
    const supportRow = schedule[currentMonth]?.["夜診支援"] || {};
    return Object.values(supportRow).some(v => v && !["-", "#", "例", ""].includes(v.toString().trim()));
  }, [schedule, currentMonth]);

  const reportDays = useMemo(() => {
    if (!isFourWeekMode) {
      const [year, month] = currentMonth.split('-').map(Number);

      // 💡 明確使用 year 和 month (JavaScript 月份從 0 開始，這裡用 month 就剛好代表下個月的第 0 天)
      const lastDay = new Date(year, month, 0).getDate(); 
      const days = [];

      for (let i = 1; i <= lastDay; i++) {
        // 💡 明確使用 month - 1 來對應正確月份
        const d = new Date(year, month - 1, i);
        const fullDate = `${currentMonth}-${String(i).padStart(2, '0')}`;

        days.push({ 
          day: i, 
          dayOfWeek: WEEKDAYS_MAP[d.getDay()], 
          rawDay: d.getDay(), 
          holiday: holidays[fullDate] || "", 
          fullDate 
        });
      }
      return days;
    } else {
      // 四週模式不需要變動
      const days = [];
      const start = new Date(startDate);
      for (let i = 0; i < 28; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const dayNum = d.getDate();
        const fullDate = `${y}-${m}-${String(dayNum).padStart(2, '0')}`;
        days.push({ day: dayNum, dayOfWeek: WEEKDAYS_MAP[d.getDay()], rawDay: d.getDay(), holiday: holidays[fullDate] || "", fullDate, monthKey: `${y}-${m}` });
      }
      return days;
    }
  }, [currentMonth, startDate, isFourWeekMode, holidays]);

  const calculateCellValue = (emp, dayInfo) => {
    const mKey = isFourWeekMode ? dayInfo.monthKey : currentMonth;
    let rawVal = schedule[mKey]?.[emp.name]?.[dayInfo.day];

    if (!rawVal || rawVal === "" || rawVal === undefined) {
      if (dayInfo.rawDay === 0 || dayInfo.holiday) rawVal = "例";
      else if (dayInfo.rawDay === 6) rawVal = "#";
      else rawVal = "-";
    }

    const rawStr = rawVal.toString().trim();

    if (reportType === 'shiftCode') {
      const baseShiftName = rawStr.split('/')[0];
      const shiftObj = (shifts || []).find(s => s.name === baseShiftName);
      const codeVal = shiftObj ? shiftObj.code : (["#", "例", "休"].includes(baseShiftName) ? "0" : (baseShiftName === "-" ? "1" : baseShiftName));
      return { display: codeVal, numeric: 0 };
    }

    if (reportType === 'nightFee') {
      const isSymbol = ["-", "#", "例"].includes(rawStr);
      if (getIsNightClinic(emp)) {
        return { display: isSymbol ? "" : rawStr, numeric: 0 };
      }
      const hasPA = rawStr.includes('P') || rawStr.includes('A');
      return { display: (hasPA && !isSymbol) ? rawStr : "", numeric: 0 };
    }

    if (rawStr === "-" || rawStr === "#" || rawStr === "例") return { display: rawStr, numeric: 0 };

    if (reportType === 'personDays') {
      if (emp.role === '2' || getIsNightClinic(emp)) return { display: "0", numeric: 0 };
      const rule = personDayRules.find(r => 
        r.mode === 'exact' ? rawStr === r.pattern.trim() : rawStr.endsWith(r.pattern.trim())
      );
      const val = rule ? parseFloat(rule.value) : 1;
      return { display: val.toString(), numeric: val };
    }

    return { display: rawStr, numeric: 0 };
  };

  const checkLaborCompliance = (emp, days) => {
    if (!isFourWeekMode) return true;
    const blocks = [days.slice(0, 14), days.slice(14, 28)];

    for (const block of blocks) {
      const codes = block.map(d => {
        const mKey = d.monthKey || currentMonth;
        let rawVal = schedule[mKey]?.[emp.name]?.[d.day];

        if (!rawVal || rawVal === "" || rawVal === undefined) {
          if (d.rawDay === 0 || d.holiday) rawVal = "例";
          else if (d.rawDay === 6) rawVal = "#";
          else rawVal = "-";
        }

        const rawStr = rawVal.toString().trim();
        const baseShiftName = rawStr.split('/')[0];
        const shiftObj = (shifts || []).find(s => s.name === baseShiftName);

        if (shiftObj) return shiftObj.code;
        if (["#", "例", "休"].includes(baseShiftName)) return "0";
        if (baseShiftName === "-") return "1";
        return baseShiftName;
      });

      const count0 = codes.filter(c => c === "0").length;
      const countMinus3 = codes.filter(c => c === "-3").length;

      if (emp.labor === 'N') { 
        if (count0 !== 4) return false; 
      } 
      else if (emp.labor === 'Y') { 
        if (count0 !== 2 || countMinus3 !== 2) return false; 
      }
    }
    return true;
  };

  const filteredEmployees = useMemo(() => {
    let list = employees.filter(e => !e.isSeparator);
    if (reportType === 'personDays') return list.filter(e => !getIsNightClinic(e) && e.role !== '2');
    if (isFourWeekMode) return list.filter(e => !getIsNightClinic(e));
    if (isNightFeeMode) return list.filter(e => e.name !== "夜診支援" || hasSupportData);
    return list;
  }, [employees, reportType, isFourWeekMode, isNightFeeMode, hasSupportData]);

  // ---------- 班別統計：每位藥師整個月具 KPI 的班別天數＋KPI 換算 ----------
  const isStatsMode = reportType === 'shiftStats';
  const statsData = useMemo(() => {
    if (!isStatsMode) return null;
    const [yy, mm] = currentMonth.split('-').map(Number);
    const lastDay = new Date(yy, mm, 0).getDate();
    const kpiByName = {};
    kpiItems.forEach(k => { kpiByName[normKpiName(k.name)] = k; });
    const kpiOfCol = (col) => {
      if (col === 'CK/發藥') { for (const n of ['發1', 'CK1', '發2', 'CK2']) if (kpiByName[n]) return kpiByName[n]; return null; }
      return kpiByName[normKpiName(col)] || null;
    };
    const colKpi = {};
    STAT_COLS.forEach(c => { const k = kpiOfCol(c); colKpi[c] = k ? { err: kpiNum(k.err), prob: kpiNum(k.prob), edu: kpiNum(k.edu), consult: kpiNum(k.consult) } : { err: 0, prob: 0, edu: 0, consult: 0 }; });
    const rows = employees
      .filter(e => !e.isSeparator && e.role !== '2' && !getIsNightClinic(e))
      .map(emp => {
        const days = {};
        STAT_COLS.forEach(c => { days[c] = 0; });
        for (let d = 1; d <= lastDay; d++) {
          const raw = schedule[currentMonth]?.[emp.name]?.[d];
          if (raw === undefined || raw === null) continue;
          const rawStr = raw.toString().trim();
          if (!rawStr || ['-', '#', '例', '休'].includes(rawStr)) continue;
          const col = classifyStatShift(rawStr, emp);
          if (!col) continue;
          // 人日數為 0.5 算半天、為 1 算一天、為 0 不算（沿用「人日數」的規則）
          const rule = personDayRules.find(r => r.mode === 'exact' ? rawStr === r.pattern.trim() : rawStr.endsWith(r.pattern.trim()));
          const w = rule ? parseFloat(rule.value) : 1;
          if (!(w > 0)) continue;
          days[col] += w;
        }
        const kpi = { err: 0, prob: 0, edu: 0, consult: 0 };
        STAT_COLS.forEach(c => KPI_FIELDS.forEach(fd => { kpi[fd.key] += days[c] * colKpi[c][fd.key]; }));
        const total = STAT_COLS.reduce((a, c) => a + days[c], 0);
        return { emp, days, kpi, total };
      })
      .filter(r => r.total > 0);
    const sumDays = {}; STAT_COLS.forEach(c => { sumDays[c] = rows.reduce((a, r) => a + r.days[c], 0); });
    const sumKpi = {}; KPI_FIELDS.forEach(fd => { sumKpi[fd.key] = rows.reduce((a, r) => a + r.kpi[fd.key], 0); });
    return { rows, sumDays, sumKpi };
  }, [isStatsMode, currentMonth, employees, schedule, personDayRules, kpiItems]);
  const fmtN = (n) => (n === 0 ? '' : (Math.round(n * 100) / 100).toString());

  const exportStatsCSV = () => {
    if (!statsData) return;
    const head = ['員編', '姓名', ...STAT_COLS.map(c => `${c}(天)`), ...KPI_FIELDS.map(fd => `${fd.label}(KPI)`)];
    let csv = `\ufeff${head.join(',')}\n`;
    statsData.rows.forEach(r => {
      csv += [r.emp.id, r.emp.name, ...STAT_COLS.map(c => r.days[c] || ''), ...KPI_FIELDS.map(fd => Math.round(r.kpi[fd.key] * 100) / 100)].join(',') + '\n';
    });
    csv += ['', '合計', ...STAT_COLS.map(c => statsData.sumDays[c] || ''), ...KPI_FIELDS.map(fd => Math.round(statsData.sumKpi[fd.key] * 100) / 100)].join(',') + '\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `班別統計_${currentMonth}.csv`;
    link.click();
  };

  // 班別統計：滑鼠移到哪一格，就把該列、該欄標成淺藍色方便對照
  const [hov1, setHov1] = useState({ r: -1, c: -1 });
  const [hov2, setHov2] = useState({ r: -1, c: -1 });
  const hlBg = (h, ri, ci, base) => (h.r === ri && ri >= 0) || (h.c === ci && ci >= 0) ? ((h.r === ri && h.c === ci) ? 'bg-blue-200' : 'bg-blue-100') : base;
  const statsBody = isStatsMode && statsData ? (
    <div className="flex-grow overflow-auto p-3 space-y-4">
      <div className="text-[11px] font-bold text-gray-500">
        {currentMonth} 整月，依班表最終結果（含換班）統計。人日數 0.5 算半天、0 不算；KPI＝班別天數 × 每日 KPI（可在「各班別上班時段」編輯）。
        CK/發藥＝發1＋發2＋CK1＋CK2；大夜＝P、P#、P(國)、SP…；臨床藥師代班＝{CLINICAL_U81_ID} 以外的人上 U81，或 {CLINICAL_U82_ID} 以外的人上 U82。
      </div>
      <div className="bg-white rounded-2xl shadow-sm border overflow-auto">
        <div className="px-4 py-2 font-black text-sm text-purple-700 border-b">① 各班別天數</div>
        <table className="w-max text-sm text-center border-collapse border border-gray-300" onMouseLeave={() => setHov1({ r: -1, c: -1 })}>
          <thead className="text-gray-600 text-xs">
            <tr>
              <th className="px-2 py-2 text-left sticky left-0 bg-gray-50 z-10 border border-gray-300 whitespace-nowrap w-px">姓名</th>
              {STAT_COLS.map((c, ci) => <th key={c} className={`px-3 py-2 whitespace-nowrap font-black border border-gray-300 min-w-[56px] ${hlBg(hov1, -1, ci, 'bg-gray-50')}`}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {statsData.rows.map((r, ri) => (
              <tr key={r.emp.id}>
                <td onMouseEnter={() => setHov1({ r: ri, c: -1 })} className={`px-2 py-2 text-left font-black text-gray-800 sticky left-0 whitespace-nowrap border border-gray-300 w-px ${hlBg(hov1, ri, -1, 'bg-white')}`}>{r.emp.name}</td>
                {STAT_COLS.map((c, ci) => <td key={c} onMouseEnter={() => setHov1({ r: ri, c: ci })} className={`px-3 py-2 border border-gray-300 font-mono ${hlBg(hov1, ri, ci, '')} ${r.days[c] ? 'text-gray-900 font-bold' : 'text-gray-300'}`}>{r.days[c] ? fmtN(r.days[c]) : '-'}</td>)}
              </tr>
            ))}
            {statsData.rows.length === 0 && <tr><td colSpan={STAT_COLS.length + 1} className="p-8 text-center text-gray-300 italic font-bold border border-gray-300">這個月沒有具 KPI 的班別資料</td></tr>}
          </tbody>
          <tfoot className="bg-purple-50 font-black text-purple-800">
            <tr><td className="px-2 py-2 text-left sticky left-0 bg-purple-50 border border-gray-300 whitespace-nowrap w-px">合計</td>{STAT_COLS.map((c, ci) => <td key={c} className={`px-3 py-2 border border-gray-300 font-mono ${hov1.c === ci ? 'bg-blue-100' : ''}`}>{statsData.sumDays[c] ? fmtN(statsData.sumDays[c]) : '-'}</td>)}</tr>
          </tfoot>
        </table>
      </div>
      <div className="bg-white rounded-2xl shadow-sm border overflow-auto">
        <div className="px-4 py-2 font-black text-sm text-purple-700 border-b">② 每人 KPI（天數 × 每日 KPI 加總）</div>
        <table className="w-max text-sm text-center border-collapse border border-gray-300" onMouseLeave={() => setHov2({ r: -1, c: -1 })}>
          <thead className="text-gray-600 text-xs">
            <tr>
              <th className="px-2 py-2 text-left bg-gray-50 border border-gray-300 whitespace-nowrap w-px">姓名</th>
              {KPI_FIELDS.map((fd, ci) => <th key={fd.key} className={`px-4 py-2 font-black border border-gray-300 whitespace-nowrap ${hlBg(hov2, -1, ci, 'bg-gray-50')}`}>{fd.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {statsData.rows.map((r, ri) => (
              <tr key={r.emp.id}>
                <td onMouseEnter={() => setHov2({ r: ri, c: -1 })} className={`px-2 py-2 text-left font-black text-gray-800 whitespace-nowrap border border-gray-300 w-px ${hlBg(hov2, ri, -1, 'bg-white')}`}>{r.emp.name}</td>
                {KPI_FIELDS.map((fd, ci) => <td key={fd.key} onMouseEnter={() => setHov2({ r: ri, c: ci })} className={`px-4 py-2 border border-gray-300 font-mono ${hlBg(hov2, ri, ci, '')} ${r.kpi[fd.key] ? 'text-gray-900 font-bold' : 'text-gray-300'}`}>{r.kpi[fd.key] ? fmtN(r.kpi[fd.key]) : '-'}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-purple-50 font-black text-purple-800">
            <tr><td className="px-2 py-2 text-left border border-gray-300 whitespace-nowrap w-px">合計</td>{KPI_FIELDS.map((fd, ci) => <td key={fd.key} className={`px-4 py-2 border border-gray-300 font-mono ${hov2.c === ci ? 'bg-blue-100' : ''}`}>{statsData.sumKpi[fd.key] ? fmtN(statsData.sumKpi[fd.key]) : '-'}</td>)}</tr>
          </tfoot>
        </table>
      </div>
    </div>
  ) : null;

  const handleExportCSV = (exportType = 'csv') => {
    if (reportType === 'shiftStats') { exportStatsCSV(); return; }
    // 班別代碼：記錄這次下載涵蓋的日期區間（用來提醒「核可後還沒下載」的換班）
    if (reportType === 'shiftCode' && onCodeDownload && reportDays.length) onCodeDownload(reportDays[0].fullDate, reportDays[reportDays.length - 1].fullDate);
    const typeLabel = reportType === 'personDays' ? '人日數' : reportType === 'nightFee' ? '夜班費' : '班別代碼';

    let titleHeader = "台大醫院雲林分院藥劑部 班表";
    if (currentMonth) {
      const parts = currentMonth.split('-');
      if (parts.length === 2) {
        titleHeader = `台大醫院雲林分院藥劑部 ${parseInt(parts[0], 10) - 1911}年${parseInt(parts[1], 10)}月份班表`;
      }
    }

    const headers = [reportType === 'shiftCode' ? "workid" : "員編", reportType === 'shiftCode' ? "姓名(可不填)" : "姓名", ...reportDays.map((d, idx) => reportType === 'shiftCode' ? String(idx + 1) : `${d.day}(${d.dayOfWeek})`)];
    if (!isFourWeekMode && !isNightFeeMode) headers.push("總計");

    if (exportType === 'csv') {
      let csv = reportType === 'shiftCode' ? "\ufeff" : `\ufeff${titleHeader}${(",").repeat(headers.length - 1)}\n`;
      csv += headers.join(",") + "\n";

      filteredEmployees.forEach(emp => {
        let row = [emp.id, emp.name];
        let rowSum = 0;
        reportDays.forEach(d => {
          const res = calculateCellValue(emp, d);
          rowSum += res.numeric;
          row.push(res.display || "");
        });
        if (!isFourWeekMode && !isNightFeeMode) row.push(rowSum.toFixed(reportType === 'personDays' ? 1 : 0));
        csv += row.join(",") + "\n";
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${titleHeader}_(${typeLabel}).csv`;
      link.click();
    } 
    else if (exportType === 'excel') {
      let xmlRows = "";

      if (reportType !== 'shiftCode') {
        xmlRows += `
        <tr style="height:35px;">
          <td colspan="${headers.length}" style="font-family:Microsoft JhengHei;font-size:16px;font-weight:bold;align:center;vertical-align:middle;background-color:#F3F4F6;">
            ${titleHeader} (${typeLabel})
          </td>
        </tr>`;
      }

      xmlRows += `<tr style="height:28px;font-family:Microsoft JhengHei;font-size:12px;font-weight:bold;align:center;vertical-align:middle;">`;
      headers.forEach(h => xmlRows += `<td style="background-color:#E5E7EB;border:0.5pt solid #D1D5DB;align:center;">${h.replace(/\n/g, " ")}</td>`);
      xmlRows += `</tr>`;

      filteredEmployees.forEach(emp => {
        xmlRows += `<tr style="height:25px;font-family:Microsoft JhengHei;font-size:12px;align:center;vertical-align:middle;">`;
        xmlRows += `<td style="border:0.5pt solid #E5E7EB;align:center;">${emp.id}</td>`;
        xmlRows += `<td style="border:0.5pt solid #E5E7EB;font-weight:bold;align:center;">${emp.name}</td>`;

        let rowSum = 0;
        reportDays.forEach(d => {
          const res = calculateCellValue(emp, d);
          rowSum += res.numeric;

          let cellBg = "#FFFFFF";
          if (d.rawDay === 0 || !!d.holiday) cellBg = "#FFB3D9";
          else if (d.rawDay === 6) cellBg = "#FFB366";
          else {
            const customColor = cellColors?.[currentMonth]?.[emp.name]?.[d.day];
            if (customColor) {
               if (customColor.includes('red')) cellBg = '#FECACA';
               else if (customColor.includes('blue')) cellBg = '#BFDBFE';
               else if (customColor.includes('green')) cellBg = '#A7F3D0';
               else if (customColor.includes('yellow')) cellBg = '#FEF08A';
               else if (customColor.includes('purple')) cellBg = '#E9D5FF';
            }
          }

          const displayVal = (res.display === "-" || res.display === undefined || res.display === null) ? "" : res.display;
          xmlRows += `<td style="background-color:${cellBg};border:0.5pt solid #E5E7EB;align:center;">${displayVal}</td>`;
        });

        if (!isFourWeekMode && !isNightFeeMode) {
          xmlRows += `<td style="background-color:#F1F8F7;font-weight:bold;color:#0F766E;border:0.5pt solid #E5E7EB;align:center;">${rowSum.toFixed(reportType === 'personDays' ? 1 : 0)}</td>`;
        }
        xmlRows += `</tr>`;
      });

      const excelTemplate = `
        <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head></head>
        <body><table border="1">${xmlRows}</table></body>
        </html>`;

      const blob = new Blob([excelTemplate], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${titleHeader}_(${typeLabel}).xls`;
      link.click();
    }
  };

  return (
    <div className="flex-grow flex flex-col bg-gray-50 overflow-hidden font-sans">
      <div className="bg-white border-b-2 border-gray-800 p-3 flex flex-wrap justify-between items-center shadow-md z-[60] gap-3">
        <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl shadow-inner">
          <button onClick={() => setReportType('personDays')} className={`px-4 py-1.5 rounded-lg text-xs font-black transition-all ${reportType === 'personDays' ? 'bg-white text-teal-600 shadow-md scale-105' : 'text-gray-400 hover:text-gray-600'}`}>人日數統計</button>
          <button onClick={() => setReportType('nightFee')} className={`px-4 py-1.5 rounded-lg text-xs font-black transition-all ${reportType === 'nightFee' ? 'bg-white text-indigo-600 shadow-md scale-105' : 'text-gray-400 hover:text-gray-600'}`}>夜班費</button>
          <button onClick={() => setReportType('shiftCode')} className={`px-4 py-1.5 rounded-lg text-xs font-black transition-all ${reportType === 'shiftCode' ? 'bg-white text-blue-600 shadow-md scale-105' : 'text-gray-400 hover:text-gray-600'}`}>班別代碼(四周){pendingCodeSwaps.length > 0 && <span className="ml-1 inline-block w-2 h-2 rounded-full bg-red-500 align-middle"></span>}</button>
          <button onClick={() => setReportType('shiftStats')} className={`px-4 py-1.5 rounded-lg text-xs font-black transition-all ${reportType === 'shiftStats' ? 'bg-white text-purple-600 shadow-md scale-105' : 'text-gray-400 hover:text-gray-600'}`}>班別統計</button>
        </div>

        <div className="flex items-center gap-3">
          {isFourWeekMode ? (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black text-gray-400 uppercase tracking-tighter">起始日期</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="border-2 border-gray-300 rounded px-2 py-1 text-xs font-bold focus:border-blue-500 outline-none" />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black text-gray-400 uppercase tracking-tighter">統計月份</span>
              <div className="bg-gray-100 border border-gray-200 px-3 py-1 rounded text-xs font-black text-gray-700">{currentMonth}</div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button onClick={() => handleExportCSV('csv')} className="bg-teal-600 text-white px-3 py-1.5 rounded-xl text-xs font-black shadow-md hover:bg-teal-700">
              匯出 CSV
            </button>
            {!isStatsMode && <button onClick={() => handleExportCSV('excel')} className="bg-emerald-600 text-white px-3 py-1.5 rounded-xl text-xs font-black shadow-md hover:bg-emerald-700">
              匯出 Excel (帶顏色)
            </button>}
          </div>
        </div>
      </div>

      {isFourWeekMode && pendingCodeSwaps.length > 0 && (
        <div className="bg-red-50 border-b-2 border-red-300 px-4 py-2 text-xs font-bold text-red-700">
          <div className="font-black mb-1">⚠ 有 {pendingCodeSwaps.length} 筆已核可的換班，核可後還沒有下載涵蓋該日期的班別代碼（離換班日 3 天內或已過期）：</div>
          <ul className="space-y-0.5">
            {pendingCodeSwaps.map(({ req, dates }) => (
              <li key={req.id}>
                ‧ {dates.join('、')}｜{(req.participants || []).map(p => p.name).join('、') || '（參與者）'}
                <span className="text-red-400 font-normal">（核可於 {req.approvedAt ? new Date(req.approvedAt).toLocaleString('zh-TW', { hour12: false }) : ''}）</span>
              </li>
            ))}
          </ul>
          <div className="mt-1 font-normal text-red-500">請將「起始日期」調整到涵蓋上述日期後，匯出一次班別代碼（CSV 或 Excel），提醒就會消失。</div>
        </div>
      )}
      {isStatsMode ? statsBody : (
      <div className="flex-grow overflow-auto relative">
        <table className="w-full text-[12px] text-center border-separate border-spacing-0 table-fixed min-w-[1600px]">
          <thead className="sticky top-0 z-[50]">
            <tr className="bg-gray-100">
              <th className="sticky left-0 top-0 z-[55] bg-gray-100 border-r-2 border-b-2 border-gray-300 p-3 w-16 font-black text-[11px] shadow-[2px_0_5px_rgba(0,0,0,0.1)]">姓名</th>
              {reportDays.map((d, idx) => {
                const isHoliday = d.rawDay === 0 || !!d.holiday;
                const isSat = d.rawDay === 6;
                return (
                  <th key={idx} className={`border-r border-b-2 border-gray-300 p-1 w-12 font-bold ${isHoliday ? 'bg-[#FFB3D9]' : isSat ? 'bg-[#FFB366]' : 'bg-gray-100'}`}>
                    <div className="text-[10px] opacity-60">{d.dayOfWeek}</div><div className="text-base">{d.day}</div><div className="text-[9px] text-red-700 font-normal truncate h-3 mt-0.5" title={d.holiday}>{d.holiday}</div>
                  </th>
                );
              })}
              {!isFourWeekMode && !isNightFeeMode && (<th className="sticky right-0 top-0 z-[45] bg-[#E0F2F1] border-l-2 border-b-2 border-gray-300 p-3 w-20 font-black text-teal-700 shadow-[-2px_0_5px_rgba(0,0,0,0.05)]">總計</th>)}
            </tr>
          </thead>
          <tbody>
            {filteredEmployees.map(emp => {
              let rowSum = 0;
              const isCompliant = checkLaborCompliance(emp, reportDays);
              return (
                <tr key={emp.id} className="hover:bg-blue-50 transition-colors group">
                  <td className={`sticky left-0 z-40 bg-white border-r-2 border-b border-gray-200 p-2 font-black group-hover:bg-blue-50 text-[12px] truncate shadow-[2px_0_5px_rgba(0,0,0,0.05)] ${!isCompliant ? 'text-red-600' : ''}`}>
                    {emp.name}{!isCompliant && <div className="text-[8px] font-normal leading-none">⚠️ 例休</div>}
                  </td>
                  {reportDays.map((d, idx) => {
                    const res = calculateCellValue(emp, d); 
                    rowSum += res.numeric;
                    let bgClass = "bg-white";
                    if (d.rawDay === 0 || !!d.holiday) bgClass = "bg-[#FFB3D9]"; else if (d.rawDay === 6) bgClass = "bg-[#FFB366]";
                    return (
                      <td key={idx} className={`border-r border-b border-gray-200 p-0 h-10 ${bgClass}`}>
                        <span className={`${(res.display === "" || res.display === "-" || res.display === "#" || res.display === "例") ? 'text-gray-300' : 'text-gray-800'} font-medium text-[13px]`}>{res.display}</span>
                      </td>
                    );
                  })}
                  {!isFourWeekMode && !isNightFeeMode && (
                    <td className="sticky right-0 z-30 bg-[#F1F8F7] border-l-2 border-b border-gray-200 p-2 font-black text-teal-800 group-hover:bg-[#E0F2F1] shadow-[-2px_0_5px_rgba(0,0,0,0.05)] text-sm">
                      {rowSum > 0 ? rowSum.toFixed(reportType === 'personDays' ? 1 : 0) : "-"}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
};

const SchedulingView = ({ currentMonth, employees, daysInMonth, schedule, setSchedule, cellColors, setCellColors, shifts, exportScheduleCSV, setCurrentPage, setIsDirty, saveScheduleMonth, saveCellColorsMonth, preLeaveData, setPreLeaveData, savePreLeaveMonth, isAdmin, isMonthDrawn }) => {
  const [editSched, setEditSched] = useState({});
  const [activeColor, setActiveColor] = useState('bg-white');
  const [importPreview, setImportPreview] = useState(null);
  const [ignoredCells, setIgnoredCells] = useState(new Set()); 
  const fileRef = useRef(null);
  const [showLaborWarning, setShowLaborWarning] = useState(false);
  const [cycleStartDate, setCycleStartDate] = useState(`${currentMonth}-01`); // 預設使用當月1號作為四周週期起點
  const prevMonthRef = useRef(currentMonth);

  // 💡 自動對齊月份切換，保護手動輸入不洗檔
  useEffect(() => {
    // 讓系統自己去對比，是不是真的換月份了
    const isMonthChanged = prevMonthRef.current !== currentMonth;

    // 🛑 情況 A：如果「不是切換月份」且「編輯器已經有暫存資料」，代表是同月內手動輸入
    // 啟動安全防護，全域監聽再怎麼跳動，都絕對攔截不洗檔！（解決兩秒消失）
    if (!isMonthChanged && editSched && Object.keys(editSched).length > 0) {
      return;
    }

    // 🌟 情況 B：如果是「初次載入」或「確認切換月份了」，精確從全域複製新月份班表進來！
    const curMonthSched = schedule[currentMonth] || {};
    const newSched = {};
    employees.forEach(e => {
      if (e.isSeparator) return;
      newSched[e.name] = { ...curMonthSched[e.name] };
      daysInMonth.forEach(d => { 
        // 💡 依需求移除「週六自動填#、週日/假日自動填例」的預設邏輯：
        // 只要這一格「還沒有真的存過資料」，一律留空顯示「-」，不再自動幫忙猜；
        // 已經發佈、真的存在 Firestore 裡的資料完全不會被這裡動到（上面 !newSched[e.name][d.day] 的判斷保證了這點）
        if (!newSched[e.name][d.day]) {
          const isNC = getIsNightClinic(e);
          newSched[e.name][d.day] = isNC ? "" : "-";
        } 
      });
    });

    setEditSched(newSched);

    // 如果是切換月份，自動把編輯狀態、CSV預覽狀態清洗乾淨，並更新 Ref 紀錄
    if (isMonthChanged) {
      setIsDirty(false);
      setImportPreview(null);
      setIgnoredCells(new Set());
      prevMonthRef.current = currentMonth;
    }
  }, [currentMonth, employees, daysInMonth, schedule, editSched]); 

  const handleImportCSV = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const arrayBuffer = ev.target.result;

        let text;
        try {
          text = new TextDecoder('big5').decode(arrayBuffer);
          if (!text.includes('藥劑部')) {
            text = new TextDecoder('utf-8').decode(arrayBuffer);
          }
        } catch (err) {
          text = new TextDecoder('utf-8').decode(arrayBuffer);
        }

        const rows = text.split(/\r?\n/).map(r => r.split(',').map(c => c.trim().replace(/^"|"$/g, '')));

        const topRowsText = rows.slice(0, 5)
          .map(r => r.join(""))
          .join("")
          .replace(/,/g, "")
          .replace(/\s/g, "")
          .replace(/\u3000/g, "");

        const match = topRowsText.match(/(1\d{2})年.*?(\d{1,2})月/);

        if (!match) throw new Error("找不到年份月份");

        const fileMonth = `${parseInt(match[1], 10) + 1911}-${String(parseInt(match[2], 10)).padStart(2, '0')}`;

        if (fileMonth !== currentMonth) {
          throw new Error(`月份不符: 偵測到 ${fileMonth}，系統要求 ${currentMonth}`);
        }

        let idIdx = -1, nameIdx = -1, dataStartRow = -1;

        for (let i = 0; i < Math.min(rows.length, 20); i++) {
          const row = rows[i];

          const foundIdIdx = row.findIndex(c => 
            (c && c.includes("員編")) || 
            (c && c.length >= 5 && c.startsWith("Y"))
          );

          if (foundIdIdx !== -1) {
            idIdx = foundIdIdx;
            nameIdx = idIdx + 1;
            dataStartRow = i;

            if (row[idIdx].includes("員編")) {
              dataStartRow = i + 1;
            }
            break;
          }
        }

        if (idIdx === -1 || nameIdx === -1 || nameIdx >= rows[dataStartRow]?.length) {
          alert("定位失敗：找不到員編欄位或姓名欄位異常。");
          return;
        }

        const nextImportData = {};

        for (let i = dataStartRow; i < rows.length; i++) {
          const r = rows[i];
          const empId = r[idIdx] ? r[idIdx].trim() : "";
          if (!empId) continue;

          const emp = employees.find(e => String(e.id).trim() === empId);
          if (!emp) continue;

          for (let day = 1; day <= 31; day++) {
            let finalValue = (r[nameIdx + day] === undefined || r[nameIdx + day] === null || String(r[nameIdx + day]).trim() === "") 
                             ? "-" 
                             : String(r[nameIdx + day]).trim();
            if (finalValue === "例假") finalValue = "例";
            else if (finalValue === "休假") finalValue = "休";

            const currentRaw = schedule[currentMonth]?.[emp.name]?.[day];
            const currentVal = (currentRaw === null || currentRaw === undefined || String(currentRaw).trim() === "") 
                               ? "-" 
                               : String(currentRaw).trim();

            if (finalValue !== currentVal) {
              if (!nextImportData[emp.name]) nextImportData[emp.name] = {};
              nextImportData[emp.name][day] = finalValue;
            }
          }
        }
        if (Object.keys(nextImportData).length === 0) {
          alert("班表內容完全一致，無變動。");
          return;
        }

        setImportPreview(nextImportData);
        alert("解析成功！請確認對比預覽。");

      } catch (err) {
        console.error(err);
        alert("解析失敗，檔案編碼或格式有誤。");
      }
    };

    reader.readAsArrayBuffer(file);
  };

  const confirmApplyImport = () => {
    const next = { ...editSched };
    Object.keys(importPreview).forEach(name => {
      Object.keys(importPreview[name]).forEach(day => {
        if (!ignoredCells.has(`${name}-${day}`)) next[name][day] = importPreview[name][day];
      });
    });
    setEditSched(next); setImportPreview(null); setIgnoredCells(new Set()); setIsDirty(true);
  };

  const isSatisfied = (cellValue, targetShiftName) => {
    if (!cellValue || cellValue === "-" || cellValue === "#" || cellValue === "例" || cellValue === "休") return false;
    const regex = new RegExp(`(^|[/()#])${targetShiftName}($|[/()#])`);
    return regex.test(String(cellValue).trim());
  };

  const getMissingData = () => {
    const data = {};
    const allScheduledThisMonth = new Set();
    Object.values(editSched).forEach(empSched => {
      Object.values(empSched).forEach(v => { if (v && !["-", "#", "例", ""].includes(v)) allScheduledThisMonth.add(String(v)); });
    });
    const monthlyRules = (shifts || []).filter(s => s.isRegular === 'Y' && s.regularDays.includes("月"));
    daysInMonth.forEach(d => {
      const scheduledOnDay = Object.values(editSched).map(u => u?.[d.day]);
      const required = (shifts || []).filter(s => s.isRegular === 'Y' && !s.regularDays.includes("月") && (d.holiday ? s.regularDays.includes("國") : s.regularDays.includes(d.dayOfWeek)));
      let missing = required.filter(r => !scheduledOnDay.some(val => isSatisfied(val, r.name))).map(r => r.name);
      if (d.day === 1) {
        const missingMonthly = monthlyRules.filter(r => !Array.from(allScheduledThisMonth).some(v => isSatisfied(v, r.name))).map(r => r.name);
        missing = [...missing, ...missingMonthly];
      }
      if (missing.length > 0) data[d.day] = missing;
    });
    return data;
  };

  // 💡 重複排班檢查：同一天，排除「休、國、例、#」與空白/"-" 後，同一個班別出現兩人以上就提醒
  const getDuplicateData = () => {
    const data = {};
    const ignore = ["休", "國", "例", "#", "-", ""];
    daysInMonth.forEach(d => {
      const count = {};
      Object.values(editSched).forEach(u => {
        const v = u?.[d.day];
        if (v === undefined || v === null) return;
        const val = String(v).trim();
        if (ignore.includes(val)) return;
        count[val] = (count[val] || 0) + 1;
      });
      const dups = Object.keys(count).filter(k => count[k] > 1);
      if (dups.length > 0) data[d.day] = dups;
    });
    return data;
  };

  const handlePublishSchedule = async () => {
    const nextSchedule = { ...schedule, [currentMonth]: deepClone(editSched) };
    setSchedule(nextSchedule);
    // 💡 修正核心：只把「當月」的班表寫進「當月自己的文件」，絕對不會動到其他月份的資料，
    // 也不會因為本地端 schedule 過期而把別的月份/別人剛發佈的班表覆蓋掉
    await saveScheduleMonth(currentMonth, deepClone(editSched));
    if (exportScheduleCSV) {
      exportScheduleCSV("發佈自動備份");
    }
    setIsDirty(false); 
    setCurrentPage('home');
    alert("班表發佈完成！已自動下載csv檔備份");
  };

  // 💡 勞基法即時檢核器 (跨月拼接 + 完美對齊報表邏輯)
  const laborAnalysis = useMemo(() => {
    if (!showLaborWarning || !cycleStartDate) return { codes: {}, details: {} };

    const analysis = { codes: {}, details: {} };
    const startObj = new Date(cycleStartDate);
    const dayMs = 24 * 60 * 60 * 1000;

    employees.forEach(emp => {
      if (emp.isSeparator) return;
      analysis.codes[emp.name] = {};
      const fourWeeksCodes = [];

      for (let i = 0; i < 28; i++) {
        const targetDate = new Date(startObj.getTime() + i * dayMs);
        const yKey = targetDate.getFullYear();
        const mKey = String(targetDate.getMonth() + 1).padStart(2, '0');
        const dKey = String(targetDate.getDate());
        const targetMonthStr = `${yKey}-${mKey}`;

        let rawVal = "-";
        if (targetMonthStr === currentMonth) {
          rawVal = editSched[emp.name]?.[dKey] || "-";
        } else {
          rawVal = schedule[targetMonthStr]?.[emp.name]?.[dKey] || "-";
        }

        let code = "";
        if (rawVal === "例") code = "-3";
        else if (["休", "#", "公"].includes(rawVal)) code = "0";
        else if (rawVal === "國") code = "-2";
        else {
          const shiftObj = shifts?.find(s => s.name === rawVal);
          if (shiftObj) code = shiftObj.code;
        }

        fourWeeksCodes.push(code);

        if (targetMonthStr === currentMonth) {
          analysis.codes[emp.name][dKey] = code;
        }
      }

      let firstBiweekLi = 0, firstBiweekXiu = 0;
      let secondBiweekLi = 0, secondBiweekXiu = 0;

      for (let i = 0; i < 14; i++) {
        if (fourWeeksCodes[i] === "-3") firstBiweekLi++;
        else if (fourWeeksCodes[i] === "0" || fourWeeksCodes[i] === "-2") firstBiweekXiu++;
      }
      for (let i = 14; i < 28; i++) {
        if (fourWeeksCodes[i] === "-3") secondBiweekLi++;
        else if (fourWeeksCodes[i] === "0" || fourWeeksCodes[i] === "-2") secondBiweekXiu++;
      }

      const isLabor = emp.labor === 'Y';
      let w1Violation = false, w2Violation = false;

      if (isLabor) {
        if (firstBiweekLi < 2 || firstBiweekXiu < 2) w1Violation = true;
        if (secondBiweekLi < 2 || secondBiweekXiu < 2) w2Violation = true;
      } else {
        if ((firstBiweekLi + firstBiweekXiu) < 4) w1Violation = true;
        if ((secondBiweekLi + secondBiweekXiu) < 4) w2Violation = true;
      }

      analysis.details[emp.name] = {
        hasViolation: w1Violation || w2Violation,
        isLabor, w1Violation, w2Violation,
        firstBiweekLi, firstBiweekXiu,
        secondBiweekLi, secondBiweekXiu
      };
    });

    employees.forEach(emp => {
      if (emp.isSeparator || !analysis.codes[emp.name]) return;
      daysInMonth.forEach(d => {
        if (analysis.codes[emp.name][d.day] === undefined) {
          const val = editSched[emp.name]?.[d.day] || "-";
          let code = "";
          if (val === "例") code = "-3";
          else if (["休", "#", "公假", "特休"].includes(val)) code = "0";
          else if (val === "國") code = "-2";
          else {
            const shiftObj = shifts?.find(s => s.name === val);
            if (shiftObj) code = shiftObj.code;
          }
          analysis.codes[emp.name][d.day] = code;
        }
      });
    });

    return analysis;
  }, [showLaborWarning, cycleStartDate, editSched, schedule, currentMonth, employees, daysInMonth, shifts]);

  return (
    <div className="flex-grow flex flex-col h-full bg-gray-100 overflow-hidden font-sans">
      <div className="flex-none bg-white border-b p-2 flex justify-between items-center shadow-sm z-20">
        <div className="flex gap-4 items-center">
          <span className="font-black text-gray-700">排班編輯器 - {currentMonth}</span>
          {!importPreview && (
            <div className="flex gap-1 bg-gray-100 p-1 rounded">
              {PALETTE.map(p => (
                <button 
                  key={p.name} 
                  onClick={() => setActiveColor(p.class)} 
                  className={`w-6 h-6 rounded-full border-2 ${p.class} ${activeColor === p.class ? 'border-blue-500 scale-110 shadow' : 'border-white'}`}
                />
              ))}
              {/* 💡 清除顏色：點格子會移除該格自訂顏色，恢復預設底色（週六橘、週日/假日粉或白色） */}
              <button
                key="clear-color"
                type="button"
                title="清除顏色，恢復預設"
                onClick={() => setActiveColor('clear')}
                className={`w-6 h-6 rounded-full border-2 bg-white flex items-center justify-center text-red-500 ${activeColor === 'clear' ? 'border-blue-500 scale-110 shadow' : 'border-gray-300'}`}
              >
                <X size={14} strokeWidth={3} />
              </button>
            </div>
          )}
          {importPreview && (
             <div className="flex items-center gap-2 bg-blue-50 px-3 py-1 rounded border border-blue-200">
               <span className="text-[10px] font-bold text-blue-700 animate-pulse flex items-center gap-1"><ShieldCheck size={14}/> 對比模式：點選切換</span>
               <button onClick={confirmApplyImport} className="text-[10px] bg-blue-600 text-white px-2 py-0.5 rounded font-bold">確認套用</button>
               <button onClick={() => setImportPreview(null)} className="text-[10px] bg-gray-400 text-white px-2 py-0.5 rounded font-bold">取消</button>
             </div>
          )}
        </div>
        <div className="flex items-center gap-3 ml-auto border-l-2 border-gray-200 pl-4">
          {/* 開啟時顯示起始日期選擇 */}
          {showLaborWarning && (
            <input 
              type="date" 
              value={cycleStartDate} 
              onChange={(e) => setCycleStartDate(e.target.value)} 
              className="border border-blue-300 rounded-lg px-2 py-1 text-xs font-bold outline-none text-blue-700 bg-blue-50"
              title="設定四周變形工時起始日"
            />
          )}

          <label className="flex items-center gap-2 text-sm font-bold bg-slate-50 hover:bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200 cursor-pointer transition-colors shadow-sm">
            <div className="relative inline-block w-8 h-4 rounded-full bg-gray-300">
              <input 
                type="checkbox" 
                className="peer opacity-0 w-0 h-0"
                checked={showLaborWarning} 
                onChange={(e) => setShowLaborWarning(e.target.checked)}
              />
              <span className="absolute cursor-pointer top-0 left-0 right-0 bottom-0 bg-gray-300 rounded-full transition-all peer-checked:bg-blue-500 before:content-[''] before:absolute before:h-3 before:w-3 before:left-0.5 before:bottom-0.5 before:bg-white before:rounded-full before:transition-all peer-checked:before:translate-x-4"></span>
            </div>
            <span className={showLaborWarning ? 'text-blue-700' : 'text-gray-500'}>勞基法即時檢核</span>
          </label>
        </div>
        <div className="flex gap-2">
          {!importPreview && (
            <>
              <button 
                onClick={() => {
                  try {
                    let titleHeader = "台大醫院雲林分院藥劑部 班表";
                    if (currentMonth) {
                      const parts = currentMonth.split('-');
                      if (parts.length === 2) {
                        titleHeader = `台大醫院雲林分院藥劑部 ${parseInt(parts[0], 10) - 1911}年${parseInt(parts[1], 10)}月份班表`;
                      }
                    }

                    const getHex = (tailwindClass) => {
                      if (!tailwindClass) return null;
                      if (tailwindClass.includes('red') || tailwindClass.includes('rose')) return '#FECACA';
                      if (tailwindClass.includes('blue') || tailwindClass.includes('sky')) return '#BFDBFE';
                      if (tailwindClass.includes('green') || tailwindClass.includes('teal') || tailwindClass.includes('emerald')) return '#A7F3D0';
                      if (tailwindClass.includes('yellow') || tailwindClass.includes('amber')) return '#FEF08A';
                      if (tailwindClass.includes('purple') || tailwindClass.includes('violet')) return '#E9D5FF';
                      if (tailwindClass.includes('pink')) return '#FBCFE8';
                      if (tailwindClass.includes('orange')) return '#FED7AA';
                      if (tailwindClass.includes('gray') || tailwindClass.includes('slate')) return '#E5E7EB';
                      return null;
                    };

                    let xmlRows = "";
                    xmlRows += `
                      <tr style="height:35px;">
                        <td colspan="${daysInMonth.length + 2}" style="font-family:Microsoft JhengHei;font-size:16px;font-weight:bold;align:center;vertical-align:middle;background-color:#F3F4F6;">
                          ${titleHeader}
                        </td>
                      </tr>`;

                    xmlRows += `<tr style="height:25px;font-family:Microsoft JhengHei;font-size:11px;font-weight:bold;align:center;background-color:#E5E7EB;">`;
                    xmlRows += `<td style="border:0.5pt solid #D1D5DB;width:60pt;">員工編號</td>`;
                    xmlRows += `<td style="border:0.5pt solid #D1D5DB;width:60pt;">員工姓名</td>`;

                    // 💡 修正：改用 daysInMonth（跟畫面上排班表格用的是同一份資料，已經包含正確的假日資訊），
                    // 不再自己重新用日期計算一次，避免跟畫面顯示的假日判斷邏輯兜不起來
                    daysInMonth.forEach(dayInfo => {
                      xmlRows += `<td style="border:0.5pt solid #D1D5DB;width:30pt;">${dayInfo.day}(${dayInfo.dayOfWeek})</td>`;
                    });
                    xmlRows += `</tr>`;

                    employees.forEach(emp => {
                      xmlRows += `<tr style="height:24px;font-family:Microsoft JhengHei;font-size:12px;align:center;vertical-align:middle;">`;
                      xmlRows += `<td style="border:0.5pt solid #E5E7EB;">${emp.id}</td>`;
                      xmlRows += `<td style="border:0.5pt solid #E5E7EB;font-weight:bold;">${emp.name}</td>`;

                      daysInMonth.forEach(dayInfo => {
                        const d = dayInfo.day;
                        const rawValue = schedule[currentMonth]?.[emp.name]?.[d];
                        const cellValue = (rawValue === undefined || rawValue === null) ? "" : rawValue;

                        const customColorClass = cellColors?.[currentMonth]?.[emp.name]?.[d];

                        // 💡 修正核心：跟畫面上排班表格完全一致的判斷順序——
                        // 先看是不是週日「或」有設定國定假日(dayInfo.holiday)，再看是不是週六，
                        // 不再只用「星期幾」判斷，才能正確把非週末的國定假日（例如週五的中秋節）也標成粉紅色
                        let cellBg = "#FFFFFF";
                        if (dayInfo.rawDay === 0 || dayInfo.holiday) cellBg = "#FFB3D9";
                        else if (dayInfo.rawDay === 6) cellBg = "#FFB366";

                        if (customColorClass) {
                          const hex = getHex(customColorClass);
                          if (hex) cellBg = hex;
                        }

                        xmlRows += `<td style="background-color:${cellBg};border:0.5pt solid #E5E7EB;">${cellValue}</td>`;
                      });
                      xmlRows += `</tr>`;
                    });

                    const excelTemplate = `
                      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
                      <head></head>
                      <body><table border="1">${xmlRows}</table></body>
                      </html>`;

                    const blob = new Blob([excelTemplate], { type: 'application/vnd.ms-excel;charset=utf-8;' });
                    const link = document.createElement("a");
                    link.href = URL.createObjectURL(blob);
                    link.download = `${titleHeader}.xls`;
                    link.click();
                  } catch (err) {
                    console.error("匯出錯誤:", err);
                  }
                }}
                className="bg-emerald-600 text-white px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 hover:bg-emerald-700 shadow transition-all active:scale-95"
              >
                <Download size={14}/> 下載Excel
              </button>

              <button onClick={() => fileRef.current.click()} className="bg-gray-800 text-white px-4 py-1.5 rounded text-xs font-bold flex items-center gap-1 hover:bg-black shadow"><Upload size={14}/> 上傳 CSV</button>
              <button onClick={handlePublishSchedule} className="bg-blue-600 text-white px-5 py-1.5 rounded text-xs font-bold shadow flex items-center gap-2 hover:bg-blue-700 transition-all"><CheckCircle2 size={16}/> 發佈班表</button>
            </>
          )}
          <input type="file" ref={fileRef} className="hidden" accept=".csv" onChange={handleImportCSV} />
        </div>
      </div>
      <div className="overflow-x-auto w-full border rounded-lg shadow-sm">
        <table className="w-full text-[12px] text-center border-separate border-spacing-0 table-fixed min-w-[1600px] lg:min-w-[1800px]">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-[100] bg-gray-100 p-3 w-16 font-black text-[11px] shadow-[2px_2px_5px_rgba(0,0,0,0.1)] border-b-2 border-r-2 border-gray-300">姓名</th>
              {daysInMonth.map(d => {
                const cycleEnd = isCycleEnd(d.fullDate);
                let bgClass = "bg-gray-100";
                if (d.rawDay === 0 || d.holiday) bgClass = "bg-[#FFB3D9]";
                else if (d.rawDay === 6) bgClass = "bg-[#FFB366]";
                return (
                  <th key={d.day} 
                    className={`sticky top-0 z-[90] p-1 w-12 font-bold border-b-2 border-r border-gray-300 ${bgClass} ${cycleEnd ? 'border-r-4 border-r-gray-400' : ''}`} >
                    <div className="text-[10px] opacity-60">{d.dayOfWeek}</div>
                    <div className="text-base">{d.day}</div>
                    <div className="text-[9px] text-red-600 truncate h-4 leading-none font-normal">{String(d.holiday || "")}</div>
                  </th>);})}</tr>
            <tr className="sticky top-[65px] z-[60] bg-[#F3E5F5] border-b shadow-sm">
              <th className="sticky left-0 top-[65px] z-[70] bg-[#F3E5F5] border p-2 font-normal text-purple-600 text-[11px] w-[80px] min-w-[80px] shadow-[2px_0_5px_rgba(0,0,0,0.05)]"> 備註 </th>
              {daysInMonth.map(d => {
                const cycleEnd = isCycleEnd(d.fullDate);

                // 💡 只要是管理員 (!isAdmin 為 false)，就永遠可以編輯備註！
                const isDisabled = !isAdmin; 

                return (
                  <th key={`note-${d.day}`} className={`border p-0.5 align-middle w-[55px] min-w-[55px] ${cycleEnd ? 'border-r-4 border-r-gray-400' : ''}`}>
                    <textarea 
                      rows={1}
                      value={preLeaveData?.remarks?.[currentMonth]?.[d.day] || ""} 
                      disabled={isDisabled}
                      onChange={e => { 
                        const next = deepClone(preLeaveData); 
                        if(!next.remarks) next.remarks = {};
                        if(!next.remarks[currentMonth]) next.remarks[currentMonth] = {}; 
                        next.remarks[currentMonth][d.day] = e.target.value;   
                        setPreLeaveData(next);
                        savePreLeaveMonth(currentMonth, { remarks: next.remarks[currentMonth] });
                      }}
                      className={`w-full h-full bg-transparent text-[11px] font-bold text-purple-600 text-center outline-none resize-none overflow-hidden block ${isDisabled ? 'cursor-not-allowed opacity-70' : 'cursor-text'}`}
                      style={{ fieldSizing: 'content', minHeight: '1.5em' }}
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => {
              if (emp.isSeparator) return <tr key={emp.id} className="bg-gray-200 h-[1.5px]"><td colSpan={daysInMonth.length + 1}></td></tr>;

              const isNC = getIsNightClinic(emp);
              const detail = laborAnalysis.details?.[emp.name];
              const isViolated = showLaborWarning && detail?.hasViolation;

              return (
                <tr key={emp.id} className="hover:bg-blue-50 border-b group transition-colors">
                  <td className={`sticky left-0 z-[50] bg-white border p-2 shadow-[2px_0_5px_rgba(0,0,0,0.1)] align-middle w-[80px] min-w-[80px]
                    ${isViolated ? 'bg-red-50 border-r-4 border-r-red-500' : 'group-hover:bg-blue-50'}
                  `}>
                    <div className="flex flex-col items-center justify-center gap-1 w-full text-center">
                      <span className={`font-black text-[13px] w-full truncate ${isViolated ? 'text-red-800' : 'text-gray-800'}`}>
                        {emp.name}
                      </span>

                      {isViolated && (
                        <div className="text-red-600 font-bold text-[10px] leading-tight">
                          {detail.isLabor ? (
                            <>
                              {detail.w1Violation && <div>前半:<br/>{detail.firstBiweekLi}例 {detail.firstBiweekXiu}休</div>}
                              {detail.w2Violation && <div className="mt-1">後半:<br/>{detail.secondBiweekLi}例 {detail.secondBiweekXiu}休</div>}
                            </>
                          ) : (
                            <>
                              {detail.w1Violation && <div>前半:<br/>{detail.firstBiweekLi}例 {detail.firstBiweekXiu}休</div>}
                              {detail.w2Violation && <div className="mt-1">後半:<br/>{detail.secondBiweekLi}例 {detail.secondBiweekXiu}休</div>}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </td>

                  {/* 排班格子 */}
                  {daysInMonth.map((d) => {
                    const originalVal = editSched[emp.name]?.[d.day] || (isNC ? "" : "-");
                    const previewVal = importPreview ? importPreview[emp.name]?.[d.day] : null;
                    // 💡 原班表該格是空值或 "-"：不比對，直接帶入匯入檔內容（不顯示藍框，確認套用時一併寫入）；
                    // 原班表該格已有班別且與匯入檔不同，才算「衝突」顯示藍框供確認
                    const isAutoFill = importPreview && 
                                      previewVal !== null && 
                                      previewVal !== undefined && 
                                      previewVal !== originalVal &&
                                      (originalVal === "-" || originalVal === "");
                    const isConflict = importPreview && 
                                      previewVal !== null && 
                                      previewVal !== undefined && 
                                      previewVal !== originalVal &&
                                      !isAutoFill;
                    // 對比模式藍框衝突判定邏輯
                    const isIgnored = ignoredCells.has(`${emp.name}-${d.day}`);
                    // 如果預覽值存在、不是 null 且不等於原值，才判定為變動
                    const isChanged = previewVal !== null && previewVal !== undefined && previewVal !== originalVal && !isIgnored && !isAutoFill;
                    // 3. 決定最終顯示內容
                    const displayVal = (previewVal !== null && previewVal !== undefined && !isIgnored) ? previewVal : originalVal;
                    const customColor = cellColors[currentMonth]?.[emp.name]?.[d.day];

                    let bgClass = "bg-white"; 
                    if (customColor && customColor !== "bg-white") bgClass = customColor; 
                    else if (d.rawDay === 0 || !!d.holiday) bgClass = "bg-[#FFB3D9]"; 
                    else if (d.rawDay === 6) bgClass = "bg-[#FFB366]";

                    const conflictClass = (importPreview && isConflict && !isIgnored) ? 'bg-blue-100 ring-inset ring-2 ring-blue-400 z-20' : '';
                    const isLocalEnd = isCycleEnd(d.fullDate);
                    const borderClass = isLocalEnd ? 'border-r-4 border-r-gray-400 z-30' : 'border-r';

                    return (
                      <td 
                        key={d.day} 
                        className={`relative border-y border-l p-0 align-middle ${bgClass} ${conflictClass} ${borderClass}`}
                        onClick={() => {
                          if (importPreview && isConflict) { 
                            const n = new Set(ignoredCells); 
                            if (n.has(`${emp.name}-${d.day}`)) n.delete(`${emp.name}-${d.day}`); 
                            else n.add(`${emp.name}-${d.day}`); 
                            setIgnoredCells(n);
                          } else if (!importPreview) { 
                          const nc = deepClone(cellColors); 
                          if (!nc[currentMonth]) nc[currentMonth] = {}; 
                          if (!nc[currentMonth][emp.name]) nc[currentMonth][emp.name] = {}; 

                          // 1. 更新或刪除顏色
                          if (activeColor === 'bg-white' || activeColor === 'clear') {
                            delete nc[currentMonth][emp.name][d.day];
                          } else {
                            nc[currentMonth][emp.name][d.day] = activeColor;
                          }

                          // 2. 清理空物件邏輯 (防止空架構遺留在資料庫)
                          if (Object.keys(nc[currentMonth][emp.name]).length === 0) {
                            delete nc[currentMonth][emp.name];
                          }
                          if (Object.keys(nc[currentMonth]).length === 0) {
                            delete nc[currentMonth];
                          }

                          setCellColors(nc);
                          // 💡 修正核心：只存「當月」的 cellColors 到當月自己的文件
                          saveCellColorsMonth(currentMonth, nc[currentMonth] || {});
                        }
                        }}
                      >
                        {isChanged && (
                          <div className="absolute inset-0 bg-blue-200 border-2 border-blue-500 pointer-events-none z-0" />
                        )}
                        <input 
                          type="text" 
                          value={displayVal} 
                          disabled={!!importPreview} 
                          className={`w-full h-full text-center bg-transparent focus:bg-white outline-none font-normal font-mono cursor-text relative z-10 whitespace-nowrap ${
                            importPreview ? 'pointer-events-none opacity-80' : ''
                          } ${
                            (!isNC && displayVal !== "" && !["-", "#", "例", "休", "公", "國"].includes(displayVal) && !(shifts || []).some(s => s.name === displayVal))
                              ? 'text-red-500 font-black' 
                              : (displayVal === "-" ? 'text-gray-300' : 'text-gray-800')
                          }`}
                          onChange={(e) => { 
                            if (!importPreview) { 
                              setEditSched(prev => ({ ...prev, [emp.name]: { ...prev[emp.name], [d.day]: e.target.value } })); 
                              setIsDirty(true); 
                            } 
                          }} 
                        />

                        {/* 隱約顯示的勞基法代碼 */}
                        {showLaborWarning && laborAnalysis.codes[emp.name]?.[d.day] && (
                          <span className="absolute bottom-0 right-0.5 text-[8px] font-black z-0 opacity-40 select-none pointer-events-none text-gray-500">
                            {laborAnalysis.codes[emp.name][d.day]}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-gray-50 border-t-2 border-gray-300">
            <tr>
              <td className="sticky left-0 z-20 bg-gray-100 border p-1 text-[9px] font-black text-gray-400 text-center border-r-2">
                漏排提醒
              </td>
              {daysInMonth.map(d => { 
                const missing = getMissingData()[d.day] || [];
                return (
                  <td key={d.day} className={`aborder p-0.5 align-top min-h-12 bg-orange-50 ${isCycleEnd(d.fullDate) ? 'border-r-4 border-r-gray-400' : ''}`}>
                    {missing.length > 0 && (
                      <div className="flex flex-col gap-0.5">
                        {missing.map(m => (
                          <div key={m} className="bg-white border border-orange-200 text-orange-600 font-bold text-[8px] rounded p-0.5 shadow-sm">
                            {m}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
            <tr>
              <td className="sticky left-0 z-20 bg-gray-100 border p-1 text-[9px] font-black text-gray-400 text-center border-r-2">
                重複提醒
              </td>
              {daysInMonth.map(d => { 
                const duplicated = getDuplicateData()[d.day] || [];
                return (
                  <td key={d.day} className={`aborder p-0.5 align-top min-h-12 bg-orange-50 ${isCycleEnd(d.fullDate) ? 'border-r-4 border-r-gray-400' : ''}`}>
                    {duplicated.length > 0 && (
                      <div className="flex flex-col gap-0.5">
                        {duplicated.map(m => (
                          <div key={m} className="bg-orange-500 border border-orange-500 text-white font-bold text-[8px] rounded p-0.5 shadow-sm">
                            {m}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};

// =====================================================================================
// 💡 Firestore 資料層 V1.9：
//    - meta 文件 (main)：employees / shifts / holidays / personDayRules / swapRequests / preLeaveMeta
//    - monthlyData 子集合：每個年月各自一份文件，內含 { schedule, cellColors, apps, dailyLimits, remarks }
//    這樣設計可以讓「編輯 A 月份」與「編輯 B 月份」完全不會互相覆蓋，
//    也不會因為某個人瀏覽器裡的資料比較舊，就把雲端最新的其他月份資料洗掉。
// =====================================================================================
const mainDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'roster', 'main');
const monthlyColRef = collection(mainDocRef, 'monthlyData');
// 💡 班別輪序：roster/rotation（班別、輪序人員、順序說明）＋ rotationLog 子集合（異動紀錄）
const rotationDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'roster', 'rotation');
const rotationLogColRef = collection(rotationDocRef, 'rotationLog');
const rotationDraftRef = doc(db, 'artifacts', appId, 'public', 'data', 'roster', 'rotationDraft');
// KPI 表、班別代碼下載紀錄（各自獨立文件，不動到 roster/main）
const kpiDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'roster', 'kpi');
const codeDownloadsRef = doc(db, 'artifacts', appId, 'public', 'data', 'roster', 'codeDownloads');
const getMonthDocRef = (monthKey) => doc(monthlyColRef, monthKey);
// 💡 給其他系統（例如分類系統）查詢「員編 -> 姓名」用的公開摘要文件，完全不含密碼等敏感資料。
// 路徑跟 mainDocRef 同一層，appId 會跟著測試/正式環境自動切換，測試時不會動到正式資料。
const directoryDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'roster', 'directory');
// 💡 給其他系統查詢「某員編、某日期的班別」用的每月班表快照，用員編當索引（原本 schedule 是用姓名當索引，
// 其他系統只會知道員編，所以另外轉換一份給他們查）。路徑跟 monthlyData 同一層，每個月各自一份文件。
const scheduleDirColRef = collection(mainDocRef, 'scheduleDirectory');
const getScheduleDirDocRef = (monthKey) => doc(scheduleDirColRef, monthKey);
// 💡 把「姓名 -> 班別」的班表物件，轉換成「員編 -> 班別」的物件，供上面那份快照使用
const buildScheduleDirEntries = (monthScheduleObj, employeesList) => {
  const entries = {};
  (employeesList || []).forEach(emp => {
    if (emp.isSeparator || !emp.id || !emp.name) return;
    entries[emp.id] = monthScheduleObj?.[emp.name] || {};
  });
  return entries;
};

const App = () => {
  const [currentPage, setCurrentPage] = useState('home');
  const [pendingPage, setPendingPage] = useState(null); 
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [currentMonth, setCurrentMonth] = useState(() => {
    // 優先從 localStorage 讀取上一次停留在哪
    const saved = localStorage.getItem('lastMonth');
    if (saved) return saved;

    // 沒紀錄的話，才用今天日期
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  // 當月份改變時，同步儲存到 localStorage
  useEffect(() => {
    localStorage.setItem('lastMonth', currentMonth);
  }, [currentMonth]);
  const [employees, setEmployees] = useState(INITIAL_EMPLOYEES);
  // 💡 只含斗六院區（含分隔線）的員工清單：排班/預假/報表/換班/匯出等一律用這份，虎尾院區員工只存在帳號管理名冊
  const activeEmployees = useMemo(() => employees.filter(e => e.isSeparator || getCampus(e) !== '虎尾'), [employees]);
  const [shifts, setShifts] = useState(INITIAL_SHIFTS);
  const [shiftTimeTable, setShiftTimeTable] = useState(INITIAL_SHIFT_TIME_TABLE);
  const [holidays, setHolidays] = useState({ "2026-05-01": "勞動節" });
  const [personDayRules, setPersonDayRules] = useState(INITIAL_PERSON_DAY_RULES);
  const [schedule, setSchedule] = useState({});
  const [kpiItems, setKpiItems] = useState(DEFAULT_KPI_ITEMS); // KPI 表（雲端沒有資料時先用預設值）
  const [codeDL, setCodeDL] = useState({ loaded: false, since: '', logs: [] }); // 班別代碼下載紀錄（僅管理員）
  const [rotationDirty, setRotationDirty] = useState(false); // 班別輪序有尚未暫存／發布的變更
  const [cellColors, setCellColors] = useState({});
  // 💡 換班紀錄改為「按月份分組」儲存 ({ '2026-06': [...], '2026-07': [...] })，
  // 對外仍用 swapRequests 這個攤平後的陣列，元件端完全不用改
  const [swapRequestsByMonth, setSwapRequestsByMonth] = useState({});
  const swapRequests = useMemo(() => Object.values(swapRequestsByMonth).flat(), [swapRequestsByMonth]);
  const getReqMonthKey = (req) => (req?.date ? req.date.substring(0, 7) : currentMonth);
  const [swapTarget, setSwapTarget] = useState(null); 
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteShiftTarget, setDeleteShiftTarget] = useState(null);
  const [rejectingReq, setRejectingReq] = useState(null);
  const [rejectNote, setRejectNote] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [targetPage, setTargetPage] = useState(null);
  const [preLeaveData, setPreLeaveData] = useState({apps: {},dailyLimits: {},remarks: {},lotteryResults: {},weekendLimit: 10,weekdayLimit: 3,lotteryDay: 15,drawnMonths: [],autoSuspendedMonths: [],monthsWithPreUnlockBackup: []});
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [loadedMonths, setLoadedMonths] = useState(new Set());
  const migrationDoneRef = useRef(false);

  // ---------------------------------------------------------------------------------
  // 存「共用/非月份」資料 (員工、班別代碼、假日、人日規則、換班紀錄、預假全域設定)
  // ---------------------------------------------------------------------------------
  const saveMeta = async (updates) => {
    if (!auth.currentUser || !updates) return;
    try {
      await setDoc(mainDocRef, updates, { merge: true });
    } catch (error) {
      console.error("雲端儲存失敗(meta):", error);
    }
  };

  // ---------------------------------------------------------------------------------
  // 💡 換班紀錄：只寫入該筆申請「所屬月份」的文件，不會動到其他月份的換班紀錄
  // mutatorFn 接收「該月份目前的換班紀錄陣列」，回傳新的陣列
  // 💡 修正核心：不再依賴「本地可能過期的 swapRequestsByMonth」去覆蓋整包陣列，
  // 一律用 transaction 讀取雲端當下最新的該月換班紀錄陣列，在最新資料上套用 mutatorFn 再寫回去。
  // 這樣即使同一個月份同時有好幾個換班動作（新增申請、同意、核定、否決）幾乎同時發生，
  // Firestore 會自動偵測衝突並重試，不會有人的動作被別人「洗掉」，也不會讓舊狀態復活。
  // ---------------------------------------------------------------------------------
  const patchSwapRequestsMonth = async (monthKey, mutatorFn) => {
    if (!auth.currentUser || !monthKey) return;
    try {
      let nextResult = null;
      await runTransaction(db, async (tx) => {
        const mDocRef = getMonthDocRef(monthKey);
        const snap = await tx.get(mDocRef);
        const latestList = (snap.exists() && Array.isArray(snap.data().swapRequests)) ? snap.data().swapRequests : [];
        const next = mutatorFn(deepClone(latestList)).map(req => cleanBundleData(req));
        tx.set(mDocRef, { swapRequests: next }, { merge: true });
        nextResult = next;
      });
      if (nextResult) {
        setSwapRequestsByMonth(prev => ({ ...prev, [monthKey]: nextResult }));
      }
    } catch (error) {
      console.error(`換班紀錄 Transaction 失敗(月份 ${monthKey}):`, error);
      alert("換班操作儲存失敗，可能是網路問題，請重新操作一次。");
    }
  };

  // ---------------------------------------------------------------------------------
  // 存「單一月份」資料：schedule / cellColors / apps / dailyLimits / remarks
  // 關鍵：只會寫入該月份自己的文件，絕不動到其他月份，杜絕「不同月份互相覆蓋、資料消失」的問題
  // ---------------------------------------------------------------------------------
  const saveMonthDoc = async (monthKey, updates) => {
    if (!auth.currentUser || !monthKey || !updates) return;
    try {
      await setDoc(getMonthDocRef(monthKey), updates, { merge: true });
      // 💡 只要這次寫入包含 schedule（發佈班表、換班核定、還原備份都會走到這裡），
      // 就同步重建一份「員編 -> 班別」的查詢快照，供其他系統查詢當月每一天的班別使用
      if (updates.schedule) {
        const entries = buildScheduleDirEntries(updates.schedule, employees);
        await setDoc(getScheduleDirDocRef(monthKey), { entries, updatedAt: new Date().toISOString() });
      }
    } catch (error) {
      console.error(`雲端儲存失敗(月份 ${monthKey}):`, error);
    }
  };

  const saveScheduleMonth = (monthKey, monthScheduleObj) => saveMonthDoc(monthKey, { schedule: monthScheduleObj });
  // 💡 顏色一律「整份取代」當月的 cellColors（updateDoc 會整個替換欄位），
  // 不用 merge，否則被清除的顏色只會在本機消失、雲端仍保留，重新同步後舊顏色又會回來
  const saveCellColorsMonth = async (monthKey, monthColorObj) => {
    if (!auth.currentUser || !monthKey) return;
    try {
      try {
        await updateDoc(getMonthDocRef(monthKey), { cellColors: monthColorObj || {} });
      } catch (err) {
        // 該月份文件還不存在時，改用 setDoc 建立
        await setDoc(getMonthDocRef(monthKey), { cellColors: monthColorObj || {} }, { merge: true });
      }
    } catch (error) {
      console.error(`雲端儲存失敗(顏色 ${monthKey}):`, error);
    }
  };
  const savePreLeaveMonth = (monthKey, partial) => saveMonthDoc(monthKey, partial); // partial: {apps} / {dailyLimits} / {remarks}
  const saveMetaPreLeave = (partial) => saveMeta({ preLeaveMeta: partial });

  // ---------------------------------------------------------------------------------
  // 💡 預假抽籤：整個「讀取申請名單 → 抽出中籤者 → 寫回班表 → 標記本月已抽籤」
  // 全部包在同一個 Firestore Transaction 裡，且一律以 Transaction 當下讀到的最新資料為準
  // （不使用畫面上可能過期的本地 state），確保無論同時有幾台裝置觸發，
  // 只會有一次真正生效，其餘會在 Transaction 內偵測到「已抽籤」而自動放棄，不會互相覆蓋。
  // ---------------------------------------------------------------------------------
  const runLotteryTransaction = async (monthKey, daysInMonthArr, defaultHolidayLimit, defaultWeekdayLimit, isAutoTrigger) => {
    let result = null;
    try {
      await runTransaction(db, async (tx) => {
        const mDocRef = getMonthDocRef(monthKey);
        const snap = await tx.get(mDocRef);
        const data = snap.exists() ? snap.data() : {};

        if (data.isDrawn === true) { result = { ok: false, reason: 'already-drawn' }; return; }
        // 💡 防呆核心：如果是「自動觸發」的抽籤，這裡在 Transaction 內部再次確認一次
        // autoLotterySuspended 是不是為 true（讀的是這個瞬間雲端最新的資料，不是外層可能過期的本地狀態）。
        // 不管觸發端的判斷有沒有延遲、有沒有漏掉，只要月份被標記為手動模式，自動抽籤在這裡一定會被擋下來。
        // 手動點擊的抽籤（isAutoTrigger 為 false）則不受此限制，管理員永遠可以手動抽。
        if (isAutoTrigger && data.autoLotterySuspended === true) { result = { ok: false, reason: 'auto-suspended' }; return; }

        const nextMonthSched = deepClone(data.schedule || {});
        const apps = data.apps || {};
        // 💡 名額資料改用可寫入的副本：抽籤過程中，只要某天原本沒有明確設定名額，
        // 就把當下算出來的預設值直接補寫回去，讓 dailyLimits 抽完之後變成完整、清楚的正確紀錄，
        // 不再需要每次都依賴「執行當下用預設值去補算」這種容易被誤解、也容易踩雷的隱性邏輯
        const nextDailyLimits = deepClone(data.dailyLimits || {});

        const getLeaveListFresh = (day) => activeEmployees
          .filter(e => !e.isSeparator && !getIsNightClinic(e) && e.role !== '2' && e.role !== '3' && apps?.[e.name]?.[day] === "預假")
          .map(e => e.name);

        daysInMonthArr.forEach(d => {
          // 💡 修正：改用 ?? 而不是 ||，避免管理員把某天精確覆寫成「0」（不開放預假）時，
          // 被誤判成「沒有設定」而錯誤退回預設名額
          const hadExplicitLimit = nextDailyLimits[d.day] !== undefined && nextDailyLimits[d.day] !== null;
          const limit = parseInt(hadExplicitLimit ? nextDailyLimits[d.day] : (d.rawDay === 0 || d.rawDay === 6 || d.holiday ? defaultHolidayLimit : defaultWeekdayLimit));
          // 💡 把這天實際套用的名額明確寫回 dailyLimits，之後查資料庫就能一眼看到每天真正用的數字，不用再猜
          if (!hadExplicitLimit) nextDailyLimits[d.day] = limit;

          const allApplicants = getLeaveListFresh(d.day);

          // 💡 修正：已經排定「休」「公」「公#」的人，一律不列入競爭者，也不需要再跟其他人搶名額
          // （只有「休」才會實際佔用/扣掉預假名額，「公」「公#」屬於跟預假申請無關的班別，單純排除、不影響名額計算）
          const excludedStatuses = ['休', '公', '公#'];
          const alreadyWonApplicants = allApplicants.filter(name => nextMonthSched[name]?.[d.day] === "休");
          const remainingSlots = limit - alreadyWonApplicants.length;

          if (remainingSlots > 0) {
            const candidates = allApplicants.filter(name => !excludedStatuses.includes(nextMonthSched[name]?.[d.day]));
            const winners = [...candidates].sort(() => 0.5 - Math.random()).slice(0, remainingSlots);
            winners.forEach(name => {
              if (!nextMonthSched[name]) nextMonthSched[name] = {};
              nextMonthSched[name][d.day] = "休";
            });
          }
        });

        // 💡 修正：抽籤完成後，把「這個月每個人每一天」的完整班表內容整個凍結、重新寫入 lotteryResults，
        // 沒有資料的格子存 "-"。之後只要月份是已抽籤狀態，畫面跟匯出都只讀這份凍結快照，
        // 完全不會再去看即時班表——抽籤結果就是結果，不會因為之後排班異動而被「連帶看起來也變了」。
        const frozenSnapshot = {};
        activeEmployees.forEach(emp => {
          if (emp.isSeparator) return;
          frozenSnapshot[emp.name] = {};
          daysInMonthArr.forEach(d => {
            const val = nextMonthSched[emp.name]?.[d.day];
            frozenSnapshot[emp.name][d.day] = (val === undefined || val === null || val === "") ? "-" : val;
          });
        });

        // 💡 只用單一 tx.set 一次寫入 schedule + lotteryResults + isDrawn，確保三者原子性地同時生效
        // 💡 修正：抽籤成功後「不」重置 autoLotterySuspended。
        // 只要這個月曾經被管理員按過「解鎖」，就永久停用自動抽籤，之後不管手動抽幾次都一樣，
        // 徹底避免「復原→自動又被觸發→又要再復原」這種沒完沒了的迴圈。
        tx.set(mDocRef, { schedule: nextMonthSched, lotteryResults: frozenSnapshot, dailyLimits: nextDailyLimits, isDrawn: true }, { merge: true });
        // 💡 抽籤會直接改到班表，同步重建員編查詢快照，讓其他系統看到最新的抽籤結果
        tx.set(getScheduleDirDocRef(monthKey), { entries: buildScheduleDirEntries(nextMonthSched, employees), updatedAt: new Date().toISOString() });
        result = { ok: true };
      });
    } catch (error) {
      console.error("抽籤 Transaction 失敗:", error);
      result = { ok: false, reason: 'error', error };
    }
    return result;
  };

  // 💡 管理員救援用：強制解鎖某個月份的「已抽籤」狀態，讓該月可以重新執行抽籤或手動調整。
  // 只清除 isDrawn 這個旗標，不會動到同仁的申請紀錄(apps)，也不會清除既有班表。
  // 💡 解鎖時同步標記「本月自動抽籤已暫停」，避免因為抽籤截止時間已過，
  // 只要有同仁打開預假頁面就被自動偵測機制立刻重新觸發抽籤，搶在管理員手動確認前跑掉
  // 💡 解鎖時同步標記「本月自動抽籤已暫停」，避免因為抽籤截止時間已過，
  // 只要有同仁打開預假頁面就被自動偵測機制立刻重新觸發抽籤，搶在管理員手動確認前跑掉。
  // 另外用 Transaction 讀取「抽籤結果快照(lotteryResults)」，把當初所有申請人（不管中籤與否）
  // 的「預假」標記自動補回 apps，這樣同仁完全不需要重新點選申請。
  const resetMonthDraw = async (monthKey) => {
    try {
      await runTransaction(db, async (tx) => {
        const mDocRef = getMonthDocRef(monthKey);
        const snap = await tx.get(mDocRef);
        const data = snap.exists() ? snap.data() : {};

        // 💡 新增：解鎖前，先把「抽籤後、解鎖前」的完整狀態存成一份安全快照(preUnlockBackup)，
        // 不管接下來解鎖、還原備份發生什麼意外，都能一鍵回到這個時間點，不用再靠你自己手動下載/上傳 JSON
        const preUnlockBackup = {
          savedAt: new Date().toISOString(),
          schedule: data.schedule || {},
          apps: data.apps || {},
          dailyLimits: data.dailyLimits || {},
          lotteryResults: data.lotteryResults || {},
          isDrawn: !!data.isDrawn
        };

        const nextApps = deepClone(data.apps || {});
        const nextMonthSched = deepClone(data.schedule || {});
        // 💡 lotteryResults 現在是「全員/全天」的完整凍結快照，不再只有申請人才有紀錄，
        // 所以不能再用「有沒有紀錄」判斷誰申請過——申請名單一律以即時的 apps 為準
        // （apps 本身不會被抽籤流程動到，一直維持申請當下的樣子，不需要額外還原）。
        const frozen = data.lotteryResults || {};
        Object.keys(nextApps).forEach(name => {
          Object.keys(nextApps[name] || {}).forEach(day => {
            if (nextApps[name][day] !== "預假") return;
            // 💡 只有「這個人這天確實申請過」且「凍結快照顯示中籤(休)」，才代表這個休是這次抽籤造成的，
            // 解鎖時才需要撤銷、清回空白；不會影響班表上跟這次抽籤無關、本來就存在的其他排班內容
            if (frozen[name]?.[day] === "休" && nextMonthSched[name]?.[day] === "休") {
              nextMonthSched[name][day] = "-";
            }
          });
        });

        // 💡 修正：解鎖時要一併清空舊的抽籤結果快照(lotteryResults)，
        // 不然畫面會優先顯示上一輪已經過期的「未中」結果，讓人誤以為系統又自動重抽了一次。
        tx.set(mDocRef, { isDrawn: false, autoLotterySuspended: true, apps: nextApps, schedule: nextMonthSched, lotteryResults: {}, preUnlockBackup }, { merge: true });
        // 💡 解鎖會撤銷抽籤造成的休假、動到班表，同步重建員編查詢快照
        tx.set(getScheduleDirDocRef(monthKey), { entries: buildScheduleDirEntries(nextMonthSched, employees), updatedAt: new Date().toISOString() });
      });
    } catch (error) {
      console.error("解鎖並還原申請紀錄失敗:", error);
      alert("解鎖失敗，請檢查網路連線後再試一次。");
    }
  };

  // 💡 新增：一鍵還原至「上次解鎖前」的狀態（讀取 resetMonthDraw 存下的 preUnlockBackup）。
  // 適合用在：解鎖/還原備份後發現不對勁，想直接撤銷回到解鎖那一刻之前的樣子。
  const restorePreUnlockBackup = async (monthKey) => {
    try {
      const snap = await getDoc(getMonthDocRef(monthKey));
      const data = snap.exists() ? snap.data() : {};
      const backup = data.preUnlockBackup;
      if (!backup) { alert("找不到可還原的解鎖前備份（可能還沒解鎖過，或備份已被清除）。"); return; }

      const ok = window.confirm(
        `⚠️ 即將把「${monthKey}」還原回上次解鎖前的狀態（存檔時間：${new Date(backup.savedAt).toLocaleString()}）。\n\n` +
        `這會覆蓋掉您解鎖之後所做的任何調整，此動作無法復原，確定要繼續嗎？`
      );
      if (!ok) return;

      await saveMonthDoc(monthKey, {
        schedule: backup.schedule || {},
        apps: backup.apps || {},
        dailyLimits: backup.dailyLimits || {},
        lotteryResults: backup.lotteryResults || {},
        isDrawn: !!backup.isDrawn
      });
      alert(`「${monthKey}」已還原回解鎖前的狀態！畫面會透過即時同步自動更新。`);
    } catch (error) {
      console.error("還原解鎖前備份失敗:", error);
      alert("還原失敗，請檢查網路連線後再試一次。");
    }
  };


  // ---------------------------------------------------------------------------------
  // 💡 Transaction 安全寫入：employees / shifts / holidays / personDayRules
  // 每次寫入前，都會先讀取「雲端當下最新版本」，把 mutatorFn(latestArrayOrObj) 的結果
  // 寫回去，而不是盲目地把本地(可能過期)的整包資料覆蓋上去。
  // 這是解決「員工被清空」「密碼被離奇改變」「剛新增的資料被別人洗掉」的根本作法。
  // ---------------------------------------------------------------------------------
  const runMetaTransaction = async (fieldName, mutatorFn, fallbackValue) => {
    if (!auth.currentUser) return;
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(mainDocRef);
        const cloudVal = snap.exists() && snap.data()[fieldName] !== undefined ? snap.data()[fieldName] : fallbackValue;
        const nextVal = mutatorFn(deepClone(cloudVal));
        tx.set(mainDocRef, { [fieldName]: nextVal }, { merge: true });

        // 💡 只要是員工資料異動（新增/編輯/刪除/匯入/排序/密碼設定/換班鎖定都算），
        // 就在同一個 Transaction 裡，用「當下最新的完整員工清單」重新整份重建一次摘要文件，
        // 讓其他系統（如分類系統）能直接讀 id -> name 對照表做登入核對，完全不含密碼。
        // 用完整重建（而非 merge）是刻意的：這樣員工被刪除時，摘要文件裡的舊紀錄才會確實被移除，
        // 不會留下殘影，也不需要額外判斷誰被刪除、誰改名。
        if (fieldName === 'employees' && Array.isArray(nextVal)) {
          const entries = {};
          const campuses = {};
          nextVal.forEach(emp => {
            if (!emp.isSeparator && emp.id && emp.name) { entries[emp.id] = emp.name; campuses[emp.id] = getCampus(emp); }
          });
          // 💡 entries 維持「員編 -> 姓名」不變（含虎尾院區員工）；另外新增 campuses「員編 -> 院區」供其他系統使用
          tx.set(directoryDocRef, { entries, campuses, updatedAt: new Date().toISOString() });
        }
      });
    } catch (error) {
      console.error(`Transaction 寫入失敗(${fieldName}):`, error);
      alert("儲存失敗，可能是網路問題，請重新操作一次。");
    }
  };

  // 員工異動一律走這裡：mutatorFn 接收「雲端最新員工陣列」，回傳新的員工陣列
  const updateEmployees = (mutatorFn) => runMetaTransaction('employees', mutatorFn, INITIAL_EMPLOYEES);
  const updateShifts = (mutatorFn) => runMetaTransaction('shifts', mutatorFn, INITIAL_SHIFTS);
  const updateShiftTimeTable = (mutatorFn) => runMetaTransaction('shiftTimeTable', mutatorFn, INITIAL_SHIFT_TIME_TABLE);
  const updateHolidays = (mutatorFn) => runMetaTransaction('holidays', mutatorFn, {});
  const updatePersonDayRules = (mutatorFn) => runMetaTransaction('personDayRules', mutatorFn, INITIAL_PERSON_DAY_RULES);

  // 舊版相容用：其餘地方若仍呼叫 saveData(...)，自動依 key 分流到正確的位置
  const saveData = async (updates) => {
    if (!updates) return;
    if (updates.schedule) {
      await Promise.all(Object.keys(updates.schedule).map(m => saveScheduleMonth(m, updates.schedule[m])));
    }
    if (updates.cellColors) {
      await Promise.all(Object.keys(updates.cellColors).map(m => saveCellColorsMonth(m, updates.cellColors[m])));
    }
    if (updates.preLeaveData) {
      const pld = updates.preLeaveData;
      const monthKeys = new Set([...Object.keys(pld.apps || {}), ...Object.keys(pld.dailyLimits || {}), ...Object.keys(pld.remarks || {})]);
      await Promise.all(Array.from(monthKeys).map(m => saveMonthDoc(m, {
        apps: pld.apps?.[m] || {}, dailyLimits: pld.dailyLimits?.[m] || {}, remarks: pld.remarks?.[m] || {}
      })));
      await saveMetaPreLeave({ weekendLimit: pld.weekendLimit, weekdayLimit: pld.weekdayLimit, lotteryDay: pld.lotteryDay, drawnMonths: pld.drawnMonths || [] });
    }
    const metaUpdates = {};
    let hasMeta = false;
    ['employees', 'shifts', 'holidays', 'personDayRules', 'swapRequests'].forEach(k => {
      if (updates[k] !== undefined) { metaUpdates[k] = updates[k]; hasMeta = true; }
    });
    if (hasMeta) await saveMeta(metaUpdates);
  };

  // 💡 改用 Firebase Authentication（Email/密碼）。沒有登入者時自動匿名登入，公開頁面照常可看。
  const [authUser, setAuthUser] = useState(null);
  useEffect(() => {
    let unsub = () => {};
    (async () => {
      await initAuthPersistence(auth); // 只保留在這個分頁，關閉分頁即登出（公用電腦）
      unsub = onAuthStateChanged(auth, async (u) => {
        setAuthUser(u);
        if (!u) {
          try { await signInAnonymously(auth); } catch (err) { console.warn('匿名登入失敗:', err); }
        }
      });
    })();
    return () => unsub();
  }, []);

  // 重新整理後恢復登入者；名冊變動時同步更新 currentUser（例如角色被調整、被刪除）
  useEffect(() => {
    if (!authUser || authUser.isAnonymous || !authUser.email) return;
    const id = fromAuthEmail(authUser.email).toUpperCase();
    const emp = employees.find(e => e.id === id && !e.isSeparator && !e.isNightClinic);
    if (emp) {
      setCurrentUser(emp);
      setIsLoggedIn(true);
    } else if (employees.length > 0) {
      logoutEmployee(auth);
      setIsLoggedIn(false);
      setCurrentUser(null);
    }
  }, [authUser, employees]);

  // 💡 監聽 meta 主文件 (員工/班別/假日/人日規則/換班紀錄/預假全域設定)
  useEffect(() => {
    const unsubMeta = onSnapshot(mainDocRef, async (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      if (d.employees) setEmployees(d.employees);
      if (d.shifts) setShifts(d.shifts);
      if (d.shiftTimeTable) setShiftTimeTable(d.shiftTimeTable);
      if (d.holidays) setHolidays(d.holidays);
      if (d.personDayRules) setPersonDayRules(d.personDayRules);
      if (d.preLeaveMeta) {
        setPreLeaveData(prev => ({ ...prev, ...d.preLeaveMeta }));
      }

      // 💡 一次性資料遷移：如果偵測到舊版把 schedule / cellColors / preLeaveData / swapRequests
      // 整包塞在主文件裡，自動依「所屬月份」搬到 monthlyData 子集合，並在主文件中清除，
      // 避免舊資料繼續在「main」這一份文件裡越滾越大，也避免換班紀錄互相覆蓋的問題
      const hasLegacySwap = d.swapRequests && Array.isArray(d.swapRequests) && d.swapRequests.length > 0;
      if (!migrationDoneRef.current && (d.schedule || d.cellColors || hasLegacySwap || (d.preLeaveData && (d.preLeaveData.apps || d.preLeaveData.dailyLimits || d.preLeaveData.remarks)))) {
        migrationDoneRef.current = true;
        try {
          const monthKeys = new Set([
            ...Object.keys(d.schedule || {}),
            ...Object.keys(d.cellColors || {}),
            ...Object.keys(d.preLeaveData?.apps || {}),
            ...Object.keys(d.preLeaveData?.dailyLimits || {}),
            ...Object.keys(d.preLeaveData?.remarks || {})
          ]);

          // 舊版 swapRequests 是攤平陣列，依每筆申請的日期分組回各自月份
          const legacySwapByMonth = {};
          if (hasLegacySwap) {
            d.swapRequests.forEach(req => {
              const cleaned = cleanBundleData(req);
              const m = getReqMonthKey(cleaned);
              monthKeys.add(m);
              if (!legacySwapByMonth[m]) legacySwapByMonth[m] = [];
              legacySwapByMonth[m].push(cleaned);
            });
          }

          for (const m of monthKeys) {
            await setDoc(getMonthDocRef(m), {
              schedule: d.schedule?.[m] || {},
              cellColors: d.cellColors?.[m] || {},
              apps: d.preLeaveData?.apps?.[m] || {},
              dailyLimits: d.preLeaveData?.dailyLimits?.[m] || {},
              remarks: d.preLeaveData?.remarks?.[m] || {},
              swapRequests: legacySwapByMonth[m] || [],
              // 💡 是否已抽籤改成各月份自己記錄，依照舊資料裡的 drawnMonths 陣列還原
              isDrawn: (d.preLeaveData?.drawnMonths || []).includes(m)
            }, { merge: true });
          }
          const legacyPreLeave = d.preLeaveData || {};
          await setDoc(mainDocRef, {
            schedule: deleteField(),
            cellColors: deleteField(),
            preLeaveData: deleteField(),
            swapRequests: deleteField(),
            preLeaveMeta: {
              weekendLimit: legacyPreLeave.weekendLimit ?? 10,
              weekdayLimit: legacyPreLeave.weekdayLimit ?? 3,
              lotteryDay: legacyPreLeave.lotteryDay ?? 15
            }
          }, { merge: true });
          console.log(`✅ 舊版資料已自動搬遷至 ${monthKeys.size} 份月份文件，並清除主文件內舊格式殘留。`);
        } catch (err) {
          console.error("舊資料自動搬遷失敗:", err);
        }
      }

      // 💡 第二階段遷移：先前版本把「已抽籤月份清單」存在 preLeaveMeta.drawnMonths（全域共用陣列），
      // 這正是造成不同月份抽籤結果互相覆蓋的風險之一，這裡自動把它拆成各月份自己的 isDrawn 欄位
      if (d.preLeaveMeta?.drawnMonths && Array.isArray(d.preLeaveMeta.drawnMonths) && d.preLeaveMeta.drawnMonths.length > 0) {
        try {
          for (const m of d.preLeaveMeta.drawnMonths) {
            await setDoc(getMonthDocRef(m), { isDrawn: true }, { merge: true });
          }
          await setDoc(mainDocRef, { 'preLeaveMeta.drawnMonths': deleteField() }, { merge: true });
          console.log(`✅ 已抽籤月份清單搬遷完成，共 ${d.preLeaveMeta.drawnMonths.length} 個月份。`);
        } catch (err) {
          console.error("已抽籤月份清單搬遷失敗:", err);
        }
      }
    }, (error) => console.error("雲端監聽失敗(meta):", error));

    return () => unsubMeta();
  }, []);

  // 💡 監聽 monthlyData 子集合，把每份月份文件重組回本地熟悉的 {月份: {...}} 巢狀結構
  // 這一步是保留舊有元件邏輯 (schedule[currentMonth]...) 完全不需要更動的關鍵
  useEffect(() => {
    const unsubMonths = onSnapshot(monthlyColRef, (snap) => {
      setSchedule(prevSched => {
        const next = { ...prevSched };
        snap.docChanges().forEach(change => {
          const m = change.doc.id;
          const data = change.doc.data();
          if (change.type === 'removed') { delete next[m]; return; }
          next[m] = data.schedule || {};
        });
        return next;
      });
      setCellColors(prevColors => {
        const next = { ...prevColors };
        snap.docChanges().forEach(change => {
          const m = change.doc.id;
          const data = change.doc.data();
          if (change.type === 'removed') { delete next[m]; return; }
          next[m] = data.cellColors || {};
        });
        return next;
      });
      setPreLeaveData(prevPreLeave => {
        const nextApps = { ...(prevPreLeave.apps || {}) };
        const nextDailyLimits = { ...(prevPreLeave.dailyLimits || {}) };
        const nextRemarks = { ...(prevPreLeave.remarks || {}) };
        const nextLotteryResults = { ...(prevPreLeave.lotteryResults || {}) };
        const nextDrawnSet = new Set(prevPreLeave.drawnMonths || []);
        const nextSuspendedSet = new Set(prevPreLeave.autoSuspendedMonths || []);
        const nextHasBackupSet = new Set(prevPreLeave.monthsWithPreUnlockBackup || []);
        snap.docChanges().forEach(change => {
          const m = change.doc.id;
          const data = change.doc.data();
          if (change.type === 'removed') { delete nextApps[m]; delete nextDailyLimits[m]; delete nextRemarks[m]; delete nextLotteryResults[m]; nextDrawnSet.delete(m); nextSuspendedSet.delete(m); nextHasBackupSet.delete(m); return; }
          nextApps[m] = data.apps || {};
          nextDailyLimits[m] = data.dailyLimits || {};
          nextRemarks[m] = data.remarks || {};
          // 💡 抽籤結果快照，依各月份自己的文件為準
          nextLotteryResults[m] = data.lotteryResults || {};
          // 💡 「本月是否已抽籤」改成看該月份自己的文件裡的 isDrawn 欄位，
          // 不再共用一個全域陣列，避免不同月份的抽籤結果互相覆蓋
          if (data.isDrawn === true) nextDrawnSet.add(m); else nextDrawnSet.delete(m);
          // 💡 「本月自動抽籤是否暫停」也依各月份自己的文件為準
          if (data.autoLotterySuspended === true) nextSuspendedSet.add(m); else nextSuspendedSet.delete(m);
          // 💡 「本月是否有解鎖前備份可還原」
          if (data.preUnlockBackup) nextHasBackupSet.add(m); else nextHasBackupSet.delete(m);
        });
        return { ...prevPreLeave, apps: nextApps, dailyLimits: nextDailyLimits, remarks: nextRemarks, lotteryResults: nextLotteryResults, drawnMonths: Array.from(nextDrawnSet), autoSuspendedMonths: Array.from(nextSuspendedSet), monthsWithPreUnlockBackup: Array.from(nextHasBackupSet) };
      });
      setSwapRequestsByMonth(prev => {
        const next = { ...prev };
        snap.docChanges().forEach(change => {
          const m = change.doc.id;
          const data = change.doc.data();
          if (change.type === 'removed') { delete next[m]; return; }
          next[m] = (data.swapRequests || []).map(req => cleanBundleData(req));
        });
        return next;
      });
    }, (error) => console.error("雲端監聽失敗(monthlyData):", error));

    return () => unsubMonths();
  }, []);

  const daysInMonth = useMemo(() => {
    const [year, month] = currentMonth.split('-').map(Number);
    const date = new Date(year, month, 0); const days = [];
    for (let i = 1; i <= date.getDate(); i++) { const d = new Date(year, month - 1, i), fullDate = `${currentMonth}-${String(i).padStart(2, '0')}`; days.push({ day: i, dayOfWeek: WEEKDAYS_MAP[d.getDay()], rawDay: d.getDay(), holiday: holidays[fullDate] || "", fullDate }); }
    return days;
  }, [currentMonth, holidays]);

  // ---- KPI 表：所有人讀取，只有管理員編輯 ----
  useEffect(() => {
    const unsub = onSnapshot(kpiDocRef, (snap) => {
      if (snap.exists() && Array.isArray(snap.data().items)) setKpiItems(snap.data().items);
      else setKpiItems(DEFAULT_KPI_ITEMS);
    }, (err) => console.error('讀取 KPI 表失敗:', err));
    return () => unsub();
  }, []);
  const updateKpiItems = async (items) => {
    if (!(isLoggedIn && currentUser?.role === '0')) return;
    setKpiItems(items);
    try { await setDoc(kpiDocRef, { items, updatedAt: new Date().toISOString(), by: currentUser?.name || '' }); }
    catch (err) { console.error('儲存 KPI 表失敗:', err); alert(`KPI 表儲存失敗（${err?.code || err?.message || '未知錯誤'}），請重新操作一次；若持續發生請截圖給我。`); }
  };

  // ---- 班別代碼下載紀錄（管理員）：記錄「何時下載了哪個區間」，用來提醒已核可的換班是否還沒下載 ----
  const isAdminUser = isLoggedIn && currentUser?.role === '0';
  useEffect(() => {
    if (!isAdminUser) return;
    const unsub = onSnapshot(codeDownloadsRef, async (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setCodeDL({ loaded: true, since: d.since || '', logs: Array.isArray(d.logs) ? d.logs : [] });
      } else {
        // 第一次啟用：從現在開始追蹤（更早核可的換班沒有核可時間，不列入提醒）
        try {
          await runTransaction(db, async (tx) => {
            const s2 = await tx.get(codeDownloadsRef);
            if (!s2.exists()) tx.set(codeDownloadsRef, { since: new Date().toISOString(), logs: [] });
          });
        } catch (err) { console.error('建立下載紀錄失敗:', err); }
      }
    }, (err) => console.error('讀取下載紀錄失敗:', err));
    return () => unsub();
  }, [isAdminUser]);
  const recordCodeDownload = async (fromDate, toDate) => {
    if (!isAdminUser) return;
    try {
      await runTransaction(db, async (tx) => {
        const s2 = await tx.get(codeDownloadsRef);
        const d = s2.exists() ? s2.data() : { since: new Date().toISOString(), logs: [] };
        const logs = [...(d.logs || []), { at: new Date().toISOString(), from: fromDate, to: toDate, by: currentUser?.name || '' }].slice(-200);
        tx.set(codeDownloadsRef, { since: d.since || new Date().toISOString(), logs });
      });
    } catch (err) { console.error('記錄下載失敗:', err); }
  };
  // 已核可、但「核可之後沒有下載過涵蓋該日期的班別代碼」，且離換班日只剩 3 天內（或已過期）的換班
  const todayStr = localDateStr(new Date());
  const pendingCodeSwaps = useMemo(() => {
    if (!isAdminUser || !codeDL.loaded || !codeDL.since) return [];
    const limit = new Date(); limit.setDate(limit.getDate() + 3);
    const limitStr = localDateStr(limit);
    const out = [];
    swapRequests.forEach(r => {
      if (r.status !== 'Approved' || !r.approvedAt || r.approvedAt < codeDL.since) return;
      const uncovered = getSwapDates(r).filter(d => !codeDL.logs.some(l => l.at >= r.approvedAt && l.from <= d && d <= l.to));
      const due = uncovered.filter(d => d <= limitStr).sort();
      if (due.length) out.push({ req: r, dates: due });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminUser, codeDL, swapRequests, todayStr]);
  const reportDot = pendingCodeSwaps.length > 0;

  const handlePageChange = (p) => {
    if (currentPage === 'rotation' && rotationDirty && p !== 'rotation') {
      if (!window.confirm('班別輪序有尚未「暫存」或「儲存（公布）」的變更，離開後會遺失。\n確定要離開嗎？')) return;
      setRotationDirty(false);
    }
    if (currentPage === 'schedule' && isDirty) { setTargetPage(p); setShowExitConfirm(true); return; }
    const res = ['swap', 'records', 'schedule', 'account', 'shifts', 'leave', 'report', 'rotation'];
    if (res.includes(p) && !isLoggedIn) { setPendingPage(p); setCurrentPage('login'); } else setCurrentPage(p);
  };

  const confirmExit = () => { setIsDirty(false); setShowExitConfirm(false); const p = targetPage; setTargetPage(null);
    const res = ['swap', 'records', 'schedule', 'account', 'shifts', 'leave', 'report', 'rotation'];
    if (res.includes(p) && !isLoggedIn) { setPendingPage(p); setCurrentPage('login'); } else setCurrentPage(p);
  };

const handleLoginAction = async (id, pwd) => {
  // 💡 改用 Firebase Authentication：帳號 = 員編@ylh.gov.tw，密碼在背後自動補字串（短密碼也能用）。
  // 首次登入（或管理員在主控台刪除帳號後）輸入的密碼，會自動成為新密碼。
  const loginResult = await loginEmployee({ auth, db, mainDocRef, empId: id, pwd });
  if (!loginResult.ok) { alert(loginResult.msg || "登入失敗。"); return; }
  if (loginResult.firstTime) alert("已完成首次登入，剛才輸入的密碼就是您的密碼，請牢記。");

  setCurrentUser(loginResult.emp);
  setIsLoggedIn(true);

  // 💡 防呆：帳號/班別/排班/報表 僅限管理員(role 0)使用，即使是透過 pendingPage 導向也要再檢查一次
  const adminOnlyPages = ['account', 'shifts', 'schedule', 'report'];
  if (pendingPage) {
    if (adminOnlyPages.includes(pendingPage) && loginResult.emp.role !== '0') {
      alert("此功能僅限管理員使用。");
      setCurrentPage('home');
    } else {
      setCurrentPage(pendingPage);
    }
    setPendingPage(null);
  } else { setCurrentPage('home'); }
};


const handleSwapApply = (targetEmp, dayInfo) => {
  if (!currentUser || targetEmp.id === currentUser.id) return;
  const targetDateStr = dayInfo.fullDate;

  // 1. 檢查是否已經在申請中
  const isDateLocked = currentUser.applyingDates?.includes(targetDateStr);
  if (isDateLocked) {
    alert(`您在 ${targetDateStr} 已經有一筆換班申請正在流程中。`);
    return;
  }

  const normalize = (v) => (v || "-").toString().trim() === "" ? "-" : (v || "-").toString().trim();
  const targetShift = normalize(schedule[currentMonth]?.[targetEmp.name]?.[dayInfo.day]);

  // --- 多人連鎖核心邏輯開始 ---
  if (swapTarget && swapTarget.date === targetDateStr) {
    // 【連鎖模式】：已經選過人了，現在點選的是第 3, 4... 位參與者

    if (swapTarget.participants.some(p => p.id === targetEmp.id)) {
      alert("此人已在連鎖換班名單中。");
      return;
    }

    const newParticipants = [
      ...swapTarget.participants,
      { id: targetEmp.id, name: targetEmp.name, oldShift: targetShift }
    ];

    setSwapTarget({ ...swapTarget, participants: newParticipants });
    setIsModalOpen(true);
    return;
  }

  // 【首選模式】：點選第一個換班對象
  const clickedMonth = dayInfo.fullDate.substring(0, 7);
  const myShift = normalize(schedule[clickedMonth]?.[currentUser.name]?.[dayInfo.day]);

  let isBundle = false, startDate = dayInfo.fullDate, endDate = dayInfo.fullDate, daysToSwap = [dayInfo.fullDate];
  const targetDate = new Date(dayInfo.fullDate);
  const dOfW = targetDate.getDay(); 

  const getShiftType = (val) => {
    if (val.startsWith('A1') || val.startsWith('A2')) return 'A1A2';
    if (val.startsWith('A3')) return 'A3';
    if (val.startsWith('P')) return 'P';
    return null;
  };

  const type = getShiftType(targetShift) || getShiftType(myShift);

  if (type === 'A1A2') {
      if (dOfW >= 1 && dOfW <= 5) {
        isBundle = true;
        const mon = new Date(targetDate); mon.setDate(targetDate.getDate() - (dOfW - 1));
        const fri = new Date(mon); fri.setDate(mon.getDate() + 4);

        startDate = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
        endDate = `${fri.getFullYear()}-${String(fri.getMonth() + 1).padStart(2, '0')}-${String(fri.getDate()).padStart(2, '0')}`;

        daysToSwap = []; 
        for (let i = 0; i < 5; i++) { 
          const d = new Date(mon); 
          d.setDate(mon.getDate() + i); 
          const yStr = d.getFullYear();
          const mStr = String(d.getMonth() + 1).padStart(2, '0');
          const dStr = String(d.getDate()).padStart(2, '0');
          daysToSwap.push(`${yStr}-${mStr}-${dStr}`); 
        }
      }
    } else if (type === 'A3') {
      if (dOfW >= 1 && dOfW <= 4) {
        isBundle = true;
        const mon = new Date(targetDate); mon.setDate(targetDate.getDate() - (dOfW - 1));
        const thu = new Date(mon); thu.setDate(mon.getDate() + 3);

        startDate = `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
        endDate = `${thu.getFullYear()}-${String(thu.getMonth() + 1).padStart(2, '0')}-${String(thu.getDate()).padStart(2, '0')}`;

        daysToSwap = []; 
        for (let i = 0; i < 4; i++) { 
          const d = new Date(mon); 
          d.setDate(mon.getDate() + i); 
          const yStr = d.getFullYear();
          const mStr = String(d.getMonth() + 1).padStart(2, '0');
          const dStr = String(d.getDate()).padStart(2, '0');
          daysToSwap.push(`${yStr}-${mStr}-${dStr}`); 
        }
      }
    } else if (type === 'P') {
    if (dOfW === 6 || dOfW === 0 || (dOfW >= 1 && dOfW <= 4)) {
      isBundle = true;

      const sat = new Date(targetDate);
      if (dOfW === 6) {
        // 週六：不變
      } else if (dOfW === 0) {
        sat.setDate(targetDate.getDate() - 1);
      } else {
        sat.setDate(targetDate.getDate() - (dOfW + 1));
      }

      const endDay = new Date(sat);
      endDay.setDate(sat.getDate() + 13);

      startDate = `${sat.getFullYear()}-${String(sat.getMonth() + 1).padStart(2, '0')}-${String(sat.getDate()).padStart(2, '0')}`;
      endDate = `${endDay.getFullYear()}-${String(endDay.getMonth() + 1).padStart(2, '0')}-${String(endDay.getDate()).padStart(2, '0')}`;

      daysToSwap = [];
      for (let i = 0; i < 14; i++) {
        const d = new Date(sat);
        d.setDate(sat.getDate() + i);

        const yStr = d.getFullYear();
        const mStr = String(d.getMonth() + 1).padStart(2, '0');
        const dStr = String(d.getDate()).padStart(2, '0');

        daysToSwap.push(`${yStr}-${mStr}-${dStr}`); 
      }
    }

    const isCreatorLocked = daysToSwap.some(d => currentUser.applyingDates?.includes(d));
    const isTargetLocked = daysToSwap.some(d => targetEmp.applyingDates?.includes(d));

    if (isCreatorLocked || isTargetLocked) {
      alert(`無法換班：這段整段換班的區間內，您或對方已經有其他的換班申請正在流程中了！\n（整段區間若與他人申請重疊，將被禁止換班）`);
      return; // 攔截！不顯示換班視窗
    }
  }

  setSwapTarget({
    date: dayInfo.fullDate,
    dayOfWeek: dayInfo.dayOfWeek,
    day: dayInfo.day,
    creatorId: currentUser.id,
    creatorName: currentUser.name,
    creatorShift: myShift,
    targetId: targetEmp.id,
    targetName: targetEmp.name,
    targetShift: targetShift,
    participants: [
      { id: currentUser.id, name: currentUser.name, oldShift: myShift },
      { id: targetEmp.id, name: targetEmp.name, oldShift: targetShift }
    ],
    isBundle, startDate, endDate, daysToSwap
  });

  setIsModalOpen(true);
};

const handleSwapBack = () => {
  if (!swapTarget || swapTarget.participants.length <= 2) return;
  const newParticipants = [...swapTarget.participants];
  newParticipants.pop();
  setSwapTarget({ ...swapTarget, participants: newParticipants });
};

const handleRecordAction = async (req, action) => {
  // 💡 解鎖名單內所有人的日期鎖：透過 transaction 對雲端最新員工資料操作，避免覆蓋其他人剛好也在做的變更
  const unlockParticipantIds = req.participants ? req.participants.map(p => p.id) : [req.creatorId, req.targetId];
  let datesToUnlock = req.date ? [req.date] : [];
  if (req.isBundle && Array.isArray(req.daysToSwap)) {
    datesToUnlock = [...req.daysToSwap];
  }

  const doUnlock = () => {
    updateEmployees(latest => latest.map(e => {
      if (!unlockParticipantIds.includes(e.id)) return e;
      const currentDates = e.applyingDates || [];
      return { ...e, applyingDates: currentDates.filter(d => !datesToUnlock.includes(d)) };
    }));
    if (currentUser && unlockParticipantIds.includes(currentUser.id)) {
      setCurrentUser(prev => ({ ...prev, applyingDates: (prev.applyingDates || []).filter(d => !datesToUnlock.includes(d)) }));
    }
  };

  const reqMonthKey = getReqMonthKey(req);

  if (action === 'Approve') {
    if (req.status === 'WaitingParticipants') {
      patchSwapRequestsMonth(reqMonthKey, list => list.map(r => r.id === req.id ? { ...r, status: 'PendingAdmin' } : r));
    }
    else if (req.status === 'PendingAdmin') {
      const targetMonthKey = req.date ? req.date.substring(0, 7) : currentMonth;

      // 💡 修正核心：核定換班時，班表與換班紀錄的最新狀態都改成在同一個 transaction 裡
      // 直接讀雲端當下最新資料來驗證與寫入，不再依賴本地畫面上可能過期的 schedule / 換班清單，
      // 避免跟其他同時發生的排班編輯或換班動作互相覆蓋，也避免拿舊資料誤判「班別不符」。
      let outcome = null;
      try {
        await runTransaction(db, async (tx) => {
          const reqDocRef = getMonthDocRef(reqMonthKey);
          const targetDocRef = getMonthDocRef(targetMonthKey);
          const sameDoc = reqMonthKey === targetMonthKey;

          const reqSnap = await tx.get(reqDocRef);
          const targetSnap = sameDoc ? reqSnap : await tx.get(targetDocRef);

          const latestSwapList = (reqSnap.exists() && Array.isArray(reqSnap.data().swapRequests)) ? reqSnap.data().swapRequests : [];
          const latestReq = latestSwapList.find(r => r.id === req.id);

          if (!latestReq || latestReq.status !== 'PendingAdmin') {
            outcome = { ok: false, msg: "此換班申請的狀態已被更新（可能已被其他人處理過），請重新整理後再確認一次。" };
            return;
          }

          const monthSchedBase = deepClone((targetSnap.exists() && targetSnap.data().schedule) || {});

          let isAllShiftsValid = true;
          let errorMsg = "";

          if (latestReq.participants && !latestReq.isBundle) {
            latestReq.participants.forEach(p => {
              const exactDay = p.day || latestReq.day || (latestReq.startDate ? latestReq.startDate.split('-')[2] : null);
              if (!exactDay) return;

              const currentSystemShift = monthSchedBase?.[p.name]?.[Number(exactDay)];
              const normalize = (v) => {
                const s = (v === null || v === undefined) ? "-" : String(v).trim();
                return (s === "" || s === "-") ? "-" : s;
              };
              const clean = (val) => val.replace(/#|\(國\)/g, '');

              if (clean(normalize(currentSystemShift)) !== clean(normalize(p.oldShift))) {
                isAllShiftsValid = false;
                errorMsg += `【${p.name}】的班別不符（目前首頁：${normalize(currentSystemShift)}，紀錄：${p.oldShift}）\n`;
              }
            });
          }

          if (!isAllShiftsValid) {
            outcome = { ok: false, msg: `無法核定換班！\n\n${errorMsg}\n請組長再次確認「首頁」目前的最新班表。` };
            return;
          }

          let daysArray = [];
          if (latestReq.isBundle && latestReq.daysToSwap) {
            daysArray = [...latestReq.daysToSwap];
          } else {
            const exactDay = latestReq.day || (latestReq.date ? Number(latestReq.date.split('-')[2]) : null);
            if (exactDay) daysArray = [exactDay];
          }

          daysArray.forEach(dRaw => {
            // daysToSwap 可能是 "YYYY-MM-DD"（整段換班）或純數字（單日換班），統一換算成當月的「日」數字
            const d = latestReq.isBundle ? Number(String(dRaw).split('-')[2]) : dRaw;
            if (!latestReq.participants || latestReq.participants.length < 2) return;

            const originalShifts = latestReq.participants.map(p => {
              if (!monthSchedBase[p.name]) monthSchedBase[p.name] = {};
              return monthSchedBase[p.name][d] || "-";
            });

            latestReq.participants.forEach((p, idx) => {
              const nextIdx = (idx + 1) % latestReq.participants.length;
              monthSchedBase[p.name][d] = originalShifts[nextIdx];
            });
          });

          const nextSwapList = latestSwapList.map(r => r.id === req.id ? { ...r, status: 'Approved', approvedAt: new Date().toISOString() } : r).map(r => cleanBundleData(r));

          // 💡 分流寫入：schedule 只存到「目標月份自己的文件」；換班紀錄只更新這一筆申請所屬的月份文件
          // 若兩者剛好是同一份月份文件，合併成一次 tx.set，避免對同一份文件寫入兩次
          if (sameDoc) {
            tx.set(targetDocRef, { schedule: monthSchedBase, swapRequests: nextSwapList }, { merge: true });
          } else {
            tx.set(targetDocRef, { schedule: monthSchedBase }, { merge: true });
            tx.set(reqDocRef, { swapRequests: nextSwapList }, { merge: true });
          }

          const entries = buildScheduleDirEntries(monthSchedBase, employees);
          tx.set(getScheduleDirDocRef(targetMonthKey), { entries, updatedAt: new Date().toISOString() });

          outcome = { ok: true, monthSchedBase, targetMonthKey, nextSwapList, reqMonthKey };
        });
      } catch (error) {
        console.error("核定換班 Transaction 失敗:", error);
        outcome = { ok: false, msg: "核定換班時發生錯誤，可能是網路問題，請重新操作一次。" };
      }

      if (!outcome || !outcome.ok) {
        alert(outcome?.msg || "核定換班失敗。");
        return;
      }

      setSchedule(prev => ({ ...prev, [outcome.targetMonthKey]: outcome.monthSchedBase }));
      setSwapRequestsByMonth(prev => ({ ...prev, [outcome.reqMonthKey]: outcome.nextSwapList }));
      doUnlock();
    }
  }
  else if (action === 'Reject' || action === 'Delete') {
    patchSwapRequestsMonth(reqMonthKey, list => (action === 'Delete')
      ? list.filter(r => r.id !== req.id)
      : list.map(r => r.id === req.id ? { ...r, status: 'Rejected' } : r));
    doUnlock();
  }
};

const handleParticipantApprove = (reqId) => {
  // 先找出這筆申請屬於哪個月份，才能只更新那個月份自己的文件
  const monthKey = Object.keys(swapRequestsByMonth).find(m => (swapRequestsByMonth[m] || []).some(r => r.id === reqId));
  if (!monthKey) return;

  patchSwapRequestsMonth(monthKey, list => list.map(req => {
    if (req.id !== reqId) return req;
    const nextApprovals = (req.approvals || []).map(a => 
      a.id === currentUser.id 
        ? { ...a, status: 'Approved', updatedAt: new Date().toISOString() } 
        : a
    );
    const allOthersApproved = nextApprovals.every(a => a.status === 'Approved');
    return { ...req, approvals: nextApprovals, status: allOthersApproved ? 'PendingAdmin' : 'WaitingParticipants' };
  }));
};

    const exportScheduleCSV = (prefix = "") => {
    const rt = toROCTitle(currentMonth), fp = prefix ? `${prefix}_` : "";
    let csv = `\ufeff台大醫院雲林分院藥劑部 ${rt} 班表,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,\n`; csv += "員編,姓名," + daysInMonth.map(d => `${d.day}(${d.dayOfWeek})`).join(",") + "\n";
    activeEmployees.forEach(emp => { if (emp.isSeparator) return; let row = [emp.id, emp.name]; daysInMonth.forEach(d => row.push(schedule[currentMonth]?.[emp.name]?.[d.day] || "-")); csv += row.join(",") + "\n"; });
    const b = new Blob([csv], { type: 'text/csv;charset=utf-8' }), l = document.createElement("a"); l.href = URL.createObjectURL(b); l.download = `${fp}班表_${currentMonth}.csv`; l.click();
  };

  // ---------------------------------------------------------------------------------
  // 💡 系統完整備份 / 還原 (對應「Firestore 欄位數上限、想手動下載備份」需求)
  // 下載：把 meta 文件 + 全部 monthlyData 子集合文件，打包成一份 JSON 讓管理員存在自己電腦
  // 上傳：讀取 JSON，寫回 meta 文件與每一份月份文件 (逐一 setDoc，不受 20000 欄位限制影響)
  // ---------------------------------------------------------------------------------
  const handleExportFullBackup = async () => {
    try {
      const metaSnap = await getDoc(mainDocRef);
      const meta = metaSnap.exists() ? metaSnap.data() : {};
      const monthsSnap = await getDocs(monthlyColRef);
      const monthlyData = {};
      monthsSnap.forEach(docSnap => { monthlyData[docSnap.id] = docSnap.data(); });

      const backup = {
        exportedAt: new Date().toISOString(),
        version: 'V1.12',
        meta: {
          employees: meta.employees || [],
          shifts: meta.shifts || [],
          holidays: meta.holidays || {},
          personDayRules: meta.personDayRules || [],
          shiftTimeTable: meta.shiftTimeTable || INITIAL_SHIFT_TIME_TABLE,
          // 💡 換班紀錄現在存在各月份文件裡（monthlyData 已包含），這裡不再重複備份
          preLeaveMeta: meta.preLeaveMeta || { weekendLimit: 10, weekdayLimit: 3, lotteryDay: 15, drawnMonths: [] }
        },
        monthlyData
      };

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8;' });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `藥劑部班表系統_完整備份_${new Date().toISOString().split('T')[0]}.json`;
      link.click();
    } catch (error) {
      console.error("備份下載失敗:", error);
      alert("備份下載失敗，請檢查網路連線後再試一次。");
    }
  };

  const handleImportFullBackup = (file) => {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const backup = safeJSONParse(ev.target.result);
        if (!backup || !backup.meta) { alert("備份檔格式錯誤，找不到 meta 資料。"); return; }

        const confirmRestore = window.confirm(
          `⚠️ 即將用此備份檔(匯出時間: ${backup.exportedAt || '未知'})覆蓋雲端目前的所有資料！\n\n` +
          `包含：人員名冊、班別代碼、假日設定、人日規則、換班紀錄，以及全部月份的班表/顏色/預假資料。\n\n` +
          `此動作無法復原，確定要繼續嗎？`
        );
        if (!confirmRestore) return;

        await setDoc(mainDocRef, {
          employees: backup.meta.employees || [],
          shifts: backup.meta.shifts || [],
          holidays: backup.meta.holidays || {},
          personDayRules: backup.meta.personDayRules || [],
          shiftTimeTable: backup.meta.shiftTimeTable || INITIAL_SHIFT_TIME_TABLE,
          preLeaveMeta: backup.meta.preLeaveMeta || { weekendLimit: 10, weekdayLimit: 3, lotteryDay: 15, drawnMonths: [] },
          // 順手清掉舊版可能殘留在主文件裡的舊格式欄位（包含舊版把換班紀錄整包放在這裡的情況）
          schedule: deleteField(),
          cellColors: deleteField(),
          preLeaveData: deleteField(),
          swapRequests: deleteField()
        }, { merge: true });

        // 💡 完整備份還原會直接寫入 employees，繞過 runMetaTransaction，
        // 這裡補上同一份「員編->姓名」摘要文件重建，確保還原後不會跟摘要文件對不起來
        {
          const entries = {};
          const campuses = {};
          (backup.meta.employees || []).forEach(emp => {
            if (!emp.isSeparator && emp.id && emp.name) { entries[emp.id] = emp.name; campuses[emp.id] = getCampus(emp); }
          });
          await setDoc(directoryDocRef, { entries, campuses, updatedAt: new Date().toISOString() });
        }

        const monthlyData = deepClone(backup.monthlyData || {});

        // 💡 相容舊版備份檔：如果備份是舊格式、換班紀錄整包放在 meta.swapRequests，
        // 依每筆申請的日期分組，補進對應月份的 monthlyData 裡再一起寫回
        if (backup.meta.swapRequests && Array.isArray(backup.meta.swapRequests)) {
          backup.meta.swapRequests.forEach(req => {
            const m = getReqMonthKey(req);
            if (!monthlyData[m]) monthlyData[m] = {};
            if (!Array.isArray(monthlyData[m].swapRequests)) monthlyData[m].swapRequests = [];
            monthlyData[m].swapRequests.push(req);
          });
        }

        for (const monthKey of Object.keys(monthlyData)) {
          await setDoc(getMonthDocRef(monthKey), monthlyData[monthKey], { merge: true });
        }

        alert(`還原完成！已寫回 ${Object.keys(monthlyData).length} 個月份的資料。`);
      } catch (error) {
        console.error("還原失敗:", error);
        alert(`還原失敗，JSON 解析錯誤：\n${error.message}\n\n這通常代表檔案在下載後被其他程式重新存檔過（常見於雲端同步/防毒軟體），\n可以試著直接用「下載完整備份」重新下載一次，中間不要用任何軟體開啟或搬動這個檔案，直接上傳看看。`);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex flex-col h-screen bg-white font-sans text-gray-900 overflow-hidden">
      <Header 
        currentMonth={currentMonth} 
        setCurrentMonth={setCurrentMonth} 
        currentPage={currentPage} 
        handlePageChange={handlePageChange} 
        isLoggedIn={isLoggedIn} 
        currentUser={currentUser} 
        handleLogout={async ()=>{ await logoutEmployee(auth); setIsLoggedIn(false); setCurrentUser(null); setCurrentPage('home');}} 
        exportScheduleCSV={exportScheduleCSV} 
        swapRequests={swapRequests} 
        isDirty={isDirty}
        reportDot={reportDot}
      />
      <main className="flex-grow flex flex-col overflow-hidden">
        {(() => {
          const isAdmin = currentUser?.role === '0';
          const adminOnlyPages = ['account', 'shifts', 'schedule', 'report'];
          // 💡 防呆：即使頁面被直接切換過去（例如網址列/重整），非管理員一律導回首頁
          if (adminOnlyPages.includes(currentPage) && !isAdmin) {
            return (
              <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-3">
                <ShieldAlert size={40} />
                <p className="font-black">此功能僅限管理員使用</p>
              </div>
            );
          }
          switch (currentPage) {
            case 'home': return <ScheduleTableView currentMonth={currentMonth} employees={activeEmployees} schedule={schedule} cellColors={cellColors} daysInMonth={daysInMonth} swapRequests={swapRequests} currentPage={currentPage} currentUser={currentUser} />;
            case 'rotation': return <RotationView rotationDocRef={rotationDocRef} rotationLogColRef={rotationLogColRef} rotationDraftRef={rotationDraftRef} schedule={schedule} setRotationDirty={setRotationDirty} currentUser={currentUser} isAdmin={isLoggedIn && currentUser?.role === '0'} employees={employees} activeEmployees={activeEmployees} currentMonth={currentMonth} shiftTimeTable={shiftTimeTable} />;
            case 'shiftTimes': return <ShiftTimeTableView shiftTimeTable={shiftTimeTable} updateShiftTimeTable={updateShiftTimeTable} isAdmin={isLoggedIn && currentUser?.role === '0'} kpiItems={kpiItems} updateKpiItems={updateKpiItems} />;
            case 'account': return <AccountManagementView employees={employees} updateEmployees={updateEmployees} setDeleteTarget={setDeleteTarget} currentUser={currentUser} mainDocRef={mainDocRef} onExportFullBackup={handleExportFullBackup} onImportFullBackup={handleImportFullBackup} />;
            case 'shifts': return <ShiftsManagementView shifts={shifts} updateShifts={updateShifts} holidays={holidays} updateHolidays={updateHolidays} setDeleteShiftTarget={setDeleteShiftTarget} personDayRules={personDayRules} updatePersonDayRules={updatePersonDayRules} />;
            case 'swap': return <ScheduleTableView currentMonth={currentMonth} employees={activeEmployees} schedule={schedule} cellColors={cellColors} daysInMonth={daysInMonth} onCellClick={handleSwapApply} swapRequests={swapRequests} currentPage={currentPage} currentUser={currentUser} swapTarget={swapTarget} handleSwapBack={handleSwapBack} isCycleEnd={isCycleEnd}/>;
            case 'records': return <RecordsView currentUser={currentUser} swapRequests={swapRequests} onAction={handleRecordAction} onApprove={handleParticipantApprove} setRejectingReq={setRejectingReq} schedule={schedule} currentMonth={currentMonth} />;
            case 'leave':  return  <PreLeaveView currentMonth={currentMonth} employees={activeEmployees} daysInMonth={daysInMonth} currentUser={currentUser} schedule={schedule} setSchedule={setSchedule} preLeaveData={preLeaveData} setPreLeaveData={setPreLeaveData} savePreLeaveMonth={savePreLeaveMonth} saveMetaPreLeave={saveMetaPreLeave} saveScheduleMonth={saveScheduleMonth} saveMonthDoc={saveMonthDoc} runLotteryTransaction={runLotteryTransaction} resetMonthDraw={resetMonthDraw} restorePreUnlockBackup={restorePreUnlockBackup} />;
            case 'schedule': return <SchedulingView currentMonth={currentMonth} employees={activeEmployees} daysInMonth={daysInMonth} schedule={schedule} setSchedule={setSchedule} cellColors={cellColors} setCellColors={setCellColors} shifts={shifts} exportScheduleCSV={exportScheduleCSV} setCurrentPage={setCurrentPage} setIsDirty={setIsDirty} saveScheduleMonth={saveScheduleMonth} saveCellColorsMonth={saveCellColorsMonth} preLeaveData={preLeaveData} setPreLeaveData={setPreLeaveData} savePreLeaveMonth={savePreLeaveMonth} isAdmin={currentUser?.role === '0'} isMonthDrawn={(preLeaveData.drawnMonths || []).includes(currentMonth)} /> ;
            case 'report': return <ManagementReportView currentMonth={currentMonth} employees={activeEmployees} schedule={schedule} personDayRules={personDayRules} holidays={holidays} shifts={shifts} cellColors={cellColors} kpiItems={kpiItems} pendingCodeSwaps={pendingCodeSwaps} onCodeDownload={recordCodeDownload}/>;
            case 'login': {
              return <LoginPage employees={employees} onLogin={handleLoginAction} />;
            }
            default: return null;
          }
        })()}
      </main>
      <Modal isOpen={showExitConfirm} onClose={() => { setShowExitConfirm(false); setTargetPage(null); }} onConfirm={confirmExit} title="班表尚未發佈" message="您有變更排班表，但尚未「發佈班表」。確定要離開嗎？" confirmText="仍要離開" cancelText="留在這裏" />

      <SwapRequestModal 
        isOpen={isModalOpen && !!swapTarget}  
        data={swapTarget} 
        schedule={schedule} 
        currentMonth={currentMonth}
        setIsModalOpen={setIsModalOpen}
        handleSwapBack={handleSwapBack} 
        onClose={() => { 
          setSwapTarget(null); 
          setIsModalOpen(false); 
        }} 
        onConfirm={() => {
          const targetDateStr = swapTarget.date;

          const approvalList = swapTarget.participants
            .filter(p => p.id !== currentUser.id)
            .map(p => ({ id: p.id, name: p.name, status: 'Pending', updatedAt: null }));

          const newRequest = {
            id: Date.now().toString(),
            type: swapTarget.isBundle ? 'Bundle' : 'Single',
            status: 'WaitingParticipants',
            date: targetDateStr,
            day: swapTarget.day,
            timestamp: Date.now(),
            participants: swapTarget.participants,
            approvals: approvalList,
            createdAt: new Date().toISOString(),
            creatorId: swapTarget.creatorId,
            creatorName: swapTarget.creatorName,
            creatorShift: swapTarget.creatorShift,
            targetId: swapTarget.targetId,
            targetName: swapTarget.targetName,
            targetShift: swapTarget.targetShift,
            isBundle: swapTarget.isBundle,
            startDate: swapTarget.startDate,
            endDate: swapTarget.endDate,
            daysToSwap: swapTarget.daysToSwap
          };

          let datesToLock = [targetDateStr];
          if (swapTarget.isBundle && swapTarget.daysToSwap) {
            datesToLock = [...swapTarget.daysToSwap];
          }

          const allParticipantIds = swapTarget.participants.map(p => p.id);

          // 💡 新申請只會寫入「這筆申請所屬月份」自己的文件，不會動到其他月份的換班紀錄
          patchSwapRequestsMonth(getReqMonthKey(newRequest), list => [newRequest, ...list]);

          // 💡 上鎖同樣走 transaction 安全更新，避免跟其他同時發生的員工異動互相覆蓋
          updateEmployees(latest => latest.map(e => {
            if (!allParticipantIds.includes(e.id)) return e;
            const dates = Array.isArray(e.applyingDates) ? e.applyingDates : [];
            return { ...e, applyingDates: Array.from(new Set([...dates, ...datesToLock])) };
          }));

          if (currentUser) {
            setCurrentUser(prev => ({
              ...prev,
              applyingDates: Array.from(new Set([...(prev.applyingDates || []), ...datesToLock]))
            }));
          }

          setSwapTarget(null);
          setIsModalOpen(false);
        }}
      />

      <Modal 
        isOpen={!!rejectingReq} 
        onClose={()=>setRejectingReq(null)} 
        onConfirm={()=>{ 
          const participantsToUnlock = rejectingReq.participants 
            ? rejectingReq.participants.map(p => p.id) 
            : [rejectingReq.creatorId, rejectingReq.targetId];

          let datesToUnlock = rejectingReq.date ? [rejectingReq.date] : [];
          if (rejectingReq.isBundle && Array.isArray(rejectingReq.daysToSwap)) {
            datesToUnlock = [...rejectingReq.daysToSwap];
          }

          patchSwapRequestsMonth(getReqMonthKey(rejectingReq), list => list.map(r => r.id === rejectingReq.id ? { ...r, status: 'Rejected', adminNote: rejectNote || "管理員否決" } : r));

          updateEmployees(latest => latest.map(e => {
            if (!participantsToUnlock.includes(e.id)) return e;
            const currentDates = e.applyingDates || [];
            return { ...e, applyingDates: currentDates.filter(d => !datesToUnlock.includes(d)) };
          }));

          if (currentUser && participantsToUnlock.includes(currentUser.id)) {
            setCurrentUser(prev => ({
              ...prev,
              applyingDates: (prev.applyingDates || []).filter(d => !datesToUnlock.includes(d))
            }));
          }

          setRejectNote(""); 
          setRejectingReq(null); 
        }} 
        title="否決換班申請" 
        confirmText="確認否決"
      >
        <textarea className="w-full border-2 rounded-2xl p-3 text-sm outline-none" placeholder="原因..." rows={3} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} />
      </Modal>
      <Modal isOpen={!!deleteTarget} onClose={()=>setDeleteTarget(null)} onConfirm={()=>{ updateEmployees(latest => latest.filter(e=>e.id!==deleteTarget.id)); setDeleteTarget(null); }} title="確定刪除人員？" message="移除該人員將影響本期報表。" />
      <Modal isOpen={!!deleteShiftTarget} onClose={()=>setDeleteShiftTarget(null)} onConfirm={()=>{ updateShifts(latest => latest.filter(s=>s.id!==deleteShiftTarget.id)); setDeleteShiftTarget(null); }} title="確定刪除班別？" message={`移除 ${deleteShiftTarget?.name}。`} />
    </div>
  );
};

// 💡 登入頁維持單頁（員編＋密碼同時輸入），依使用者要求不拆分成多步驟
const LoginPage = ({ employees, onLogin }) => {
  const [showPassword, setShowPassword] = useState(false);

  const triggerLogin = () => {
    const id = document.getElementById('uid')?.value.toUpperCase();
    const pwd = document.getElementById('upwd')?.value;
    if (!pwd) { alert("請輸入密碼！"); return; }
    onLogin(id, pwd);
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] p-4">
      <div className="bg-white p-10 rounded-[2.5rem] shadow-2xl border max-w-sm w-full text-center">
        <h2 className="text-xl font-black mb-2 text-gray-800">藥劑部 班表系統登入</h2>
        <div className="text-[10px] text-gray-400 font-bold mb-8">第一次輸入的密碼會自動設定為密碼</div>
        <div className="space-y-4">
          <input
            className="w-full border-2 p-3 rounded-2xl outline-none font-mono text-center uppercase"
            placeholder="員編" id="uid" autoComplete="off"
            onInput={(e) => e.target.value = e.target.value.toUpperCase()}
            onKeyDown={(e) => e.key === 'Enter' && triggerLogin()}
          />
          <div className="relative">
            <input
              className="w-full border-2 p-3 rounded-2xl outline-none text-center"
              type={showPassword ? "text" : "password"} placeholder="密碼" id="upwd"
              autoComplete="current-password"
              onKeyDown={(e) => e.key === 'Enter' && triggerLogin()}
            />
            <button onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-4 text-gray-400">{showPassword ? <Eye size={18}/> : <EyeOff size={18}/>}</button>
          </div>
          <button onClick={triggerLogin} className="w-full bg-blue-600 text-white p-3 rounded-2xl font-black shadow transition-all transform active:scale-95">進入系統</button>
          <div className="text-xs text-gray-400 font-bold pt-1">忘記密碼？請聯絡門診組長</div>
        </div>
      </div>
      <div className="mt-12 text-[11px] text-gray-400 font-bold tracking-wider">© 2026 NTUH Yunlin Pharmacy - V1.11</div>
    </div>
  );
};

export default App;
