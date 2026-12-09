import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { useSyncExternalStore } from 'react';

/* ============================================================
 * 应用内版本检查（只服务安卓 APK）
 *
 * 为什么不用 PWA 那套：APK 里前端资源由 WebView 从 https://localhost
 * 直接读包内 assets，Service Worker 根本不注册（见 main.tsx），
 * 所以「SW 发现新版本」在 APK 内永远不会触发。
 * 这里改成向线上拉一个 version.json，和包内版本号比对。
 *
 * 注意：APK 里 fetch('/version.json') 读到的是打包进包里的那份，
 * 永远等于安装时的版本 —— 检查地址必须是写死的线上绝对 URL。
 * ============================================================ */

/** 包内版本号（构建时由 vite.config.ts 从 package.json.version 注入） */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0 ? __APP_VERSION__ : '0.0.0';

/**
 * 线上版本描述文件的地址。
 * 发版流程：把 public/version.json 上传到站点根目录（或任意可访问路径），
 * 然后把这里的域名换成真实域名即可。详见 README 里的部署说明。
 */
export const UPDATE_CHECK_URL = 'https://你的域名.com/version.json';

/** 这个占位符还留在代码里时不去请求，避免每次启动都抛一个无意义的网络错误 */
const PLACEHOLDER_HOST = '你的域名.com';

/** 每日节流：同一天只在启动时自动检查一次 */
const CHECK_STAMP_KEY = 'medpet:update-checked-date';
/** 调试用：可在控制台改这个键临时指向别的 version.json，不必重新打包 */
const URL_OVERRIDE_KEY = 'medpet:update-url';

/** version.json 的结构 */
export interface RemoteVersionInfo {
  version: string;
  updateUrl: string;
  releaseNotes: string;
}

export type UpdateNotice = { kind: 'info' | 'error'; text: string } | null;

interface UpdateState {
  /** 正在请求（启动时的静默检查也会置 true，但界面不显示任何 Loading） */
  checking: boolean;
  /** 弹窗是否展开 */
  modalOpen: boolean;
  /** 检测到的新版本信息 */
  info: RemoteVersionInfo | null;
  /** 手动检查的结果提示，只有「我的」页会展示 */
  notice: UpdateNotice;
}

/* ---------- 版本号比较 ---------- */

/** 1.6.0 / v1.6 / 1.6.0-beta → [1,6,0]；非数字段落按 0 处理 */
function parseVersion(value: string): number[] {
  return String(value)
    .trim()
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

/**
 * 比较两个版本号：a > b 返回 1，相等 0，a < b 返回 -1。
 * 只比较前三段数字（1.6.0-beta 视作 1.6.0），发版请统一用三段数字。
 */
export function compareVersion(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/* ---------- 每日节流 ---------- */

function todayStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function hasCheckedToday(): boolean {
  try {
    return localStorage.getItem(CHECK_STAMP_KEY) === todayStamp();
  } catch {
    // 隐私模式 / WebView 禁 localStorage：当作没检查过，宁可多查一次
    return false;
  }
}

function markCheckedToday(): void {
  try {
    localStorage.setItem(CHECK_STAMP_KEY, todayStamp());
  } catch {
    /* 写不进去就算了，不影响主流程 */
  }
}

/** 供调试与「立即检查」清标记用 */
export function resetDailyCheckStamp(): void {
  try {
    localStorage.removeItem(CHECK_STAMP_KEY);
  } catch {
    /* ignore */
  }
}

/* ---------- 网络 ---------- */

function resolveCheckUrl(): string {
  try {
    const override = localStorage.getItem(URL_OVERRIDE_KEY);
    if (override && /^https?:\/\//i.test(override)) return override;
  } catch {
    /* ignore */
  }
  return UPDATE_CHECK_URL;
}

/** 占位域名 / 非 http(s) 时视为「未配置」，直接跳过，不发请求 */
function isConfigured(url: string): boolean {
  return /^https?:\/\//i.test(url) && !url.includes(PLACEHOLDER_HOST);
}

function withCacheBust(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`;
}

function assertInfo(raw: unknown): RemoteVersionInfo {
  if (!raw || typeof raw !== 'object') throw new Error('version.json 不是对象');
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  const updateUrl = typeof obj.updateUrl === 'string' ? obj.updateUrl.trim() : '';
  const notes = typeof obj.releaseNotes === 'string' ? obj.releaseNotes : '';

  if (version.length === 0) throw new Error('version.json 缺少 version 字段');
  if (!/^https?:\/\//i.test(updateUrl)) throw new Error('version.json 的 updateUrl 必须是 http(s) 地址');

  return { version, updateUrl, releaseNotes: notes };
}

async function fetchRemoteInfo(url: string, timeoutMs = 8000): Promise<RemoteVersionInfo> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(withCacheBust(url), {
      method: 'GET',
      // 绝不走 HTTP 缓存：刚发的版本必须立刻可见
      cache: 'no-store',
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return assertInfo(await res.json());
  } finally {
    window.clearTimeout(timer);
  }
}

/* ---------- 状态仓库（极小 store，配合 useSyncExternalStore） ---------- */

let state: UpdateState = {
  checking: false,
  modalOpen: false,
  info: null,
  notice: null,
};

const listeners = new Set<() => void>();

function setState(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): UpdateState {
  return state;
}

/**
 * 执行一次检查。
 * manual=true 时把结果写进 notice（给「我的」页看），自动检查静默失败。
 */
export async function runUpdateCheck(options: { manual?: boolean } = {}): Promise<void> {
  const manual = options.manual === true;
  if (state.checking) return;

  const url = resolveCheckUrl();
  if (!isConfigured(url)) {
    if (manual) {
      setState({ notice: { kind: 'error', text: '检查地址还没配置，请先把 UPDATE_CHECK_URL 换成真实域名' } });
    }
    return;
  }

  setState({ checking: true, notice: manual ? null : state.notice });

  try {
    const info = await fetchRemoteInfo(url);
    const newer = compareVersion(info.version, APP_VERSION) > 0;

    markCheckedToday();

    if (newer) {
      setState({
        checking: false,
        info,
        modalOpen: true,
        notice: { kind: 'info', text: `发现新版本 ${info.version}` },
      });
    } else {
      setState({
        checking: false,
        info: null,
        notice: { kind: 'info', text: `已是最新版本 v${APP_VERSION}` },
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '未知错误';
    console.warn('[update] 版本检查失败：', error);
    setState({
      checking: false,
      notice: manual
        ? { kind: 'error', text: `检查失败：${message}（请确认网络与 version.json 地址）` }
        : state.notice,
    });
  }
}

/** 启动时的静默检查：只有原生包、只有还没到「今天已经查过」时才跑 */
export function startAutoUpdateCheck(): void {
  if (!Capacitor.isNativePlatform()) return;
  if (!isConfigured(resolveCheckUrl())) {
    console.info('[update] UPDATE_CHECK_URL 仍是占位地址，已跳过自动检查');
    return;
  }
  if (hasCheckedToday()) return;
  void runUpdateCheck();
}

/* ---------- 用户动作 ---------- */

export function dismissUpdateModal(): void {
  setState({ modalOpen: false });
}

/** 打开下载页：APK 内用系统浏览器（@capacitor/browser），网页端开新标签 */
export async function openDownloadPage(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Browser.open({ url, presentationStyle: 'popover' });
      return;
    } catch (error) {
      console.warn('[update] 系统浏览器打开失败，回退到窗口跳转：', error);
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** 手动检查（「我的」页按钮） */
export function checkUpdateNow(): void {
  void runUpdateCheck({ manual: true });
}

/* ---------- React 侧入口 ---------- */

export interface AppUpdateApi {
  currentVersion: string;
  checking: boolean;
  modalOpen: boolean;
  info: RemoteVersionInfo | null;
  notice: UpdateNotice;
  checkNow: () => void;
  dismiss: () => void;
  openDownload: (url: string) => void;
}

export function useAppUpdate(): AppUpdateApi {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    currentVersion: APP_VERSION,
    checking: snapshot.checking,
    modalOpen: snapshot.modalOpen,
    info: snapshot.info,
    notice: snapshot.notice,
    checkNow: checkUpdateNow,
    dismiss: dismissUpdateModal,
    openDownload: (url: string) => {
      void openDownloadPage(url);
    },
  };
}