/* ============================================================
 * components/UpdateToast/UpdateToast.tsx
 *
 * PWA 顶部提示条（非原生 alert）：
 *   1. 有新版本 —— 「发现新版本，是否立即更新？」+「立即更新 / 稍后」
 *   2. 首次可离线 —— 「已可离线使用」自动消失
 * ============================================================ */
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  applyNeedRefresh,
  dismissUpdate,
  getPwaUpdateSnapshot,
  subscribePwaUpdate,
} from '../../pwa/updateStore';
import styles from './UpdateToast.module.css';

/** 退出动画时长，需与 css 中的 transition 保持一致 */
const EXIT_MS = 180;
const OFFLINE_TIP_MS = 4200;

export default function UpdateToast() {
  const state = useSyncExternalStore(
    subscribePwaUpdate,
    getPwaUpdateSnapshot,
    getPwaUpdateSnapshot,
  );

  const [closing, setClosing] = useState(false);
  const [showOffline, setShowOffline] = useState(false);

  // 首次可离线：显示 4 秒后自动收起（有新版本提示时让位给更新条）
  useEffect(() => {
    if (!state.offlineReady) {
      setShowOffline(false);
      return;
    }

    setShowOffline(true);
    const timer = window.setTimeout(() => setShowOffline(false), OFFLINE_TIP_MS);
    return () => window.clearTimeout(timer);
  }, [state.offlineReady]);

  // 新版本提示出现时，取消残留的退场状态
  useEffect(() => {
    if (state.needRefresh) setClosing(false);
  }, [state.needRefresh]);

  const closeWith = (after?: () => void) => {
    setClosing(true);
    window.setTimeout(() => {
      setClosing(false);
      after?.();
    }, EXIT_MS);
  };

  const kind: 'update' | 'offline' | null = state.needRefresh
    ? 'update'
    : showOffline
      ? 'offline'
      : null;

  if (!kind) return null;

  return (
    <div
      className={`${styles.toast} ${closing ? styles.closing : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className={styles.badge} aria-hidden="true">
        {kind === 'update' ? '↑' : '✓'}
      </span>

      <div className={styles.content}>
        <p className={styles.title}>
          {kind === 'update' ? '发现新版本' : '已可离线使用'}
        </p>
        <p className={styles.desc}>
          {kind === 'update'
            ? '是否立即更新？更新不会清除本地刷题数据。'
            : '断网也能继续刷题，数据仍保存在本机。'}
        </p>
      </div>

      {kind === 'update' ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.laterBtn}
            disabled={state.updating}
            onClick={() => closeWith(dismissUpdate)}
          >
            稍后
          </button>
          <button
            type="button"
            className={styles.updateBtn}
            disabled={state.updating}
            onClick={() => void applyNeedRefresh()}
          >
            {state.updating ? '更新中…' : '立即更新'}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={styles.closeBtn}
          aria-label="关闭提示"
          onClick={() => closeWith(() => setShowOffline(false))}
        >
          ×
        </button>
      )}
    </div>
  );
}
