import type { ReactNode } from 'react';
import styles from './Sheet.module.css';

interface SheetProps {
  /** 是否展开（纯 CSS 过渡，始终挂载） */
  open: boolean;
  /** 点遮罩：默认关闭 */
  onClose?: () => void;
  /** 面板内容 */
  children: ReactNode;
  /** 无障碍标签 */
  label?: string;
  /** 是否允许点遮罩关闭 */
  dismissable?: boolean;
}

/**
 * 底部半屏面板底座（断点弹窗 / 退出结算 / 后续商店确认共用）。
 * 不使用原生 dialog/alert：fixed 遮罩 + absolute 面板 + CSS transition。
 * 面板本身固定挂载，靠 open 切换 class 做滑入滑出，便于随时打断。
 */
export default function Sheet({ open, onClose, children, label, dismissable = true }: SheetProps) {
  const handleBackdrop = () => {
    if (dismissable && onClose) onClose();
  };

  return (
    <div
      className={`${styles.backdrop} ${open ? styles.backdropShow : ''}`}
      onClick={handleBackdrop}
      aria-hidden={!open}
    >
      <div
        className={`${styles.panel} ${open ? styles.panelShow : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.grabber} />
        {children}
      </div>
    </div>
  );
}
