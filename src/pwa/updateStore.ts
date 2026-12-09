/* ============================================================
 * pwa/updateStore.ts —— PWA 更新状态的小型外部存储
 *
 * 职责：
 *   1. 保存「有新版本 / 已可离线 / 正在更新」三种状态
 *   2. 让 main.tsx 的 registerSW 回调与 UpdateToast 组件解耦
 *   3. 不触碰任何业务数据，也不读写 IndexedDB
 * ============================================================ */

export interface PwaUpdateState {
  /** 检测到新版本，等待用户确认 */
  needRefresh: boolean;
  /** 首次缓存完成，可离线使用 */
  offlineReady: boolean;
  /** 用户已点击「立即更新」，正在激活新 SW */
  updating: boolean;
}

type Listener = (state: PwaUpdateState) => void;
/** updateSW(reloadPage?) 的签名，由 main.tsx 注入 */
type ApplyUpdate = (reloadPage?: boolean) => Promise<void>;

let state: PwaUpdateState = {
  needRefresh: false,
  offlineReady: false,
  updating: false,
};

const listeners = new Set<Listener>();
let applyUpdate: ApplyUpdate | null = null;

/** 供 useSyncExternalStore 订阅；返回值即取消订阅函数 */
export function subscribePwaUpdate(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 供 useSyncExternalStore 读取；对象引用只在变更时替换，保证 snapshot 稳定 */
export function getPwaUpdateSnapshot(): PwaUpdateState {
  return state;
}

function emit(patch: Partial<PwaUpdateState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener(state);
}

/** main.tsx 注册 SW 后把 updateSW 交给本模块保管 */
export function bindApplyUpdate(fn: ApplyUpdate): void {
  applyUpdate = fn;
}

export function markNeedRefresh(): void {
  emit({ needRefresh: true, updating: false });
}

export function markOfflineReady(): void {
  emit({ offlineReady: true });
}

/** 用户选择「稍后」：仅关闭提示，旧版本继续可用，下次打开仍会再提示 */
export function dismissUpdate(): void {
  emit({ needRefresh: false });
}

/**
 * 用户选择「立即更新」：
 *   updateSW(true) 会激活新 SW 并 reload 页面。
 *   只刷新 Cache Storage 与页面内存，IndexedDB 不受影响。
 */
export async function applyNeedRefresh(): Promise<void> {
  if (!applyUpdate || state.updating) return;

  emit({ updating: true });

  try {
    await applyUpdate(true);
  } catch (error) {
    console.error('[PWA] 新版本激活失败：', error);
    emit({ updating: false });
  }
}
