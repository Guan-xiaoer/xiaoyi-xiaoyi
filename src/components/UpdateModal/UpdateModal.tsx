import { useEffect } from 'react';
import type { RemoteVersionInfo } from '../../lib/appUpdate';
import styles from './UpdateModal.module.css';

interface UpdateModalProps {
  open: boolean;
  /** 当前安装的版本，例如 1.5.0 */
  currentVersion: string;
  /** 检测到的新版本信息 */
  info: RemoteVersionInfo | null;
  /** 「稍后」/ 关闭 */
  onLater: () => void;
  /** 「立即更新」 */
  onUpdate: () => void;
}

/** "1. 优化了刷题界面" → "优化了刷题界面"，避免和自绘的圆点重复 */
function cleanNoteLine(line: string): string {
  return line.replace(/^\s*(?:\d+|[①-⑳])?\s*[.、)）]?\s*/, '').trim();
}

function splitNotes(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(cleanNoteLine)
    .filter((line) => line.length > 0);
}

/**
 * 新版本提示弹窗（居中）。
 * 只负责展示与上抛动作，检查逻辑与状态都在 lib/appUpdate 里，
 * 这样自动检查与「我的」页手动检查共用同一个弹窗。
 */
export default function UpdateModal({
  open,
  currentVersion,
  info,
  onLater,
  onUpdate,
}: UpdateModalProps) {
  // Esc 关闭；打开时锁住背景滚动
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onLater();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onLater]);

  if (!open || !info) return null;

  const notes = splitNotes(info.releaseNotes);

  return (
    <div className={styles.backdrop} role="presentation" onClick={onLater}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.glow} aria-hidden="true" />

        <button type="button" className={styles.close} onClick={onLater} aria-label="关闭">
          ✕
        </button>

        <div className={styles.badgeRow}>
          <span className={styles.badge}>NEW</span>
          <span className={styles.badgeText}>发现新版本</span>
        </div>

        <h2 className={styles.title} id="update-modal-title">
          小医小医 {info.version}
        </h2>

        <div className={styles.versionRow}>
          <span className={styles.versionChip}>当前 v{currentVersion}</span>
          <span className={styles.arrow} aria-hidden="true">
            →
          </span>
          <span className={`${styles.versionChip} ${styles.versionChipNew}`}>
            最新 v{info.version}
          </span>
        </div>

        <div className={styles.notesBox}>
          <div className={styles.notesTitle}>本次更新</div>
          {notes.length > 0 ? (
            <ul className={styles.notes}>
              {notes.map((line, i) => (
                <li key={`${i}-${line.slice(0, 8)}`} className={styles.noteItem}>
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.notesEmpty}>这次是稳定性与细节修复，装上新包即可。</p>
          )}
        </div>

        <p className={styles.hint}>
          下载完成后点开安装，进度、卡片与错题都保存在本机，不会丢。
        </p>

        <div className={styles.actions}>
          <button type="button" className={styles.primaryBtn} onClick={onUpdate}>
            立即更新
          </button>
          <button type="button" className={styles.ghostBtn} onClick={onLater}>
            稍后再说
          </button>
        </div>
      </div>
    </div>
  );
}