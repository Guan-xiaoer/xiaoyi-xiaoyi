import { Capacitor, CapacitorHttp } from '@capacitor/core';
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
 * ⚠️ 网络层（本次重写的原因）
 * 1. raw.githubusercontent.com 在国内经常被 DNS 污染 / 连接重置，
 *    WebView 里表现为 fetch 直接抛 "Failed to fetch"。
 *    → 主地址改用 jsDelivr CDN（国内可直连），并依次回落 Fastly、
 *      gcore 两个官方镜像，最后才兜底到 GitHub Raw。
 * 2. WebView 里 https://localhost 向外部域名发请求属于跨域，
 *    走的就是 CORS。Raw / jsDelivr 都返回 Access-Control-Allow-Origin: *，
 *    所以 CORS 通常不是主因；但万一被拦，这里改成安卓原生包内用
 *    CapacitorHttp（OkHttp 发请求，不经过 WebView 的 CORS 与 DNS 策略）。
 * 3. 所有地址都是 https，不需要 Android 的 usesCleartextTraffic。
 *
 * 发版后 CDN 有缓存，记得手动 purge（浏览器打开即可）：
 *   https://purge.jsdelivr.net/gh/Guan-xiaoer/xiaoyi-xiaoyi@main/public/version.json
 * ============================================================ */

/** 包内版本号（构建时由 vite.config.ts 从 package.json.version 注入） */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0 ? __APP_VERSION__ : '0.0.0';

const REPO_GH = 'Guan-xiaoer/xiaoyi-xiaoyi';
/** version.json 在仓库里的真实路径（在 public/ 下，不是仓库根目录） */
const VERSION_FILE_PATH = 'public/version.json';

/**
 * 主检查地址：jsDelivr 的 GitHub CDN 镜像。
 * 路径必须带 public/ 前缀，否则 404。
 */
export const UPDATE_CHECK_URL = `https://cdn.jsdelivr.net/gh/${REPO_GH}@main/${VERSION_FILE_PATH}`;

/** 按顺序尝试的检查地址：主用 jsDelivr，其他都是镜像/兜底 */
export const UPDATE_CHECK_URLS: readonly string[] = [
  UPDATE_CHECK_URL,
  `https://fastly.jsdelivr.net/gh/${REPO_GH}@main/${VERSION_FILE_PATH}`,
  `https://gcore.jsdelivr.net/gh/${REPO_GH}@main/${VERSION_FILE_PATH}`,
  `https://raw.githubusercontent.com/${REPO_GH}/main/${VERSION_FILE_PATH}`,
];

/** 每日节流：同一天只在启动时自动检查一次 */
const CHECK_STAMP_KEY = 'medpet:update-checked-date';
/** 调试用：可在控制台改这个键临时指向别的 version.json，不必重新打包 */
const URL_OVERRIDE_KEY = 'medpet:update-url';

/** 单次请求超时（毫秒）。多地址串行，整体最坏 = 8000 × 地址数 */
const REQUEST_TIMEOUT_MS = 8000;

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

/* ---------- 地址与校验 ---------- */

/** 返回本次要尝试的地址列表；调试覆盖只给一个 */
function resolveCheckUrls(): string[] {
  try {
    const override = localStorage.getItem(URL_OVERRIDE_KEY);
    if (override && /^https?:\/\//i.test(override)) return [override.trim()];
  } catch {
    /* ignore */
  }
  return UPDATE_CHECK_URLS.filter((url) => /^https?:\/\//i.test(url));
}

/** 非 http(s) 地址视为「未配置」，直接跳过，不发请求 */
function isConfigured(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function withCacheBust(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`;
}

function assertInfo(raw: unknown): RemoteVersionInfo {
  if (!raw || typeof raw !== 'object') throw new Error('内容不是 JSON 对象');
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  const updateUrl = typeof obj.updateUrl === 'string' ? obj.updateUrl.trim() : '';
  const notes = typeof obj.releaseNotes === 'string' ? obj.releaseNotes : '';

  if (version.length === 0) throw new Error('缺少 version 字段');
  if (!/^https?:\/\//i.test(updateUrl)) throw new Error('updateUrl 不是 http(s) 地址');

  return { version, updateUrl, releaseNotes: notes };
}

/* ---------- 网络：原生 CapacitorHttp 优先 ---------- */

/** 给任意 Promise 套一层超时，避免插件层卡死不返回 */
function withTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label}超时`));
    }, timeoutMs);
    task.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * 原生请求（安卓 APK 内唯一通路）。
 * CapacitorHttp 是 @capacitor/core 内置插件，Android 侧在 Bridge 启动时
 * 无条件 registerPlugin(CapacitorHttp.class)，无需安装任何 npm 包。
 */
async function getJsonNative(url: string, timeoutMs: number): Promise<unknown> {
  const res = await withTimeout(
    CapacitorHttp.get({
      url: withCacheBust(url),
      headers: { Accept: 'application/json' },
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    }),
    timeoutMs,
    '原生请求',
  );

  const status = typeof res.status === 'number' ? res.status : 0;
  if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);

  const data: unknown = res.data;
  if (typeof data === 'string') {
    try {
      return JSON.parse(data) as unknown;
    } catch {
      throw new Error('返回内容不是 JSON');
    }
  }
  return data;
}

/** Web 调试环境用普通 fetch */
async function getJsonFetch(url: string, timeoutMs: number): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(withCacheBust(url), {
      method: 'GET',
      cache: 'no-store',
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as unknown;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('请求超时');
    if (error instanceof Error && error.message === 'Failed to fetch') {
      throw new Error('网络被拦截（Failed to fetch）');
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function getJson(url: string, timeoutMs: number): Promise<unknown> {
  if (Capacitor.isNativePlatform()) return getJsonNative(url, timeoutMs);
  return getJsonFetch(url, timeoutMs);
}

/**
 * 依次尝试所有地址，第一个成功即返回。
 * 全部失败时把每个域名 + 失败原因拼成一句短的，交给 UI 显示。
 */
async function fetchRemoteInfo(timeoutMs = REQUEST_TIMEOUT_MS): Promise<RemoteVersionInfo> {
  const urls = resolveCheckUrls();
  const failures: string[] = [];

  for (const url of urls) {
    try {
      const raw = await getJson(url, timeoutMs);
      return assertInfo(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${hostOf(url)} ${message}`);
      console.warn('[update] 地址失败：', url, error);
    }
  }

  const shown = failures.slice(0, 2).join('；');
  const suffix = failures.length > 2 ? `；另 ${failures.length - 2} 个地址同样失败` : '';
  throw new Error(shown + suffix);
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

  const urls = resolveCheckUrls();
  if (urls.length === 0 || !isConfigured(urls[0])) {
    if (manual) {
      setState({ notice: { kind: 'error', text: '检查地址还没配置（UPDATE_CHECK_URL 不是合法的 http(s) 地址）' } });
    }
    return;
  }

  setState({ checking: true, notice: manual ? null : state.notice });

  try {
    const info = await fetchRemoteInfo();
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
      notice: manual ? { kind: 'error', text: `检查失败：${message}` } : state.notice,
    });
  }
}

/** 启动时的静默检查：只有原生包、只有还没到「今天已经查过」时才跑 */
export function startAutoUpdateCheck(): void {
  if (!Capacitor.isNativePlatform()) return;
  const urls = resolveCheckUrls();
  if (urls.length === 0 || !isConfigured(urls[0])) {
    console.info('[update] UPDATE_CHECK_URL 未配置，已跳过自动检查');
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