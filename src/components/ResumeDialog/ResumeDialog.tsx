import Sheet from '../Sheet/Sheet';
import styles from './ResumeDialog.module.css';

export interface ResumeInfo {
  /** 上次停在哪一题（1 基，用于展示） */
  cursor: number;
  /** 本次可续刷的题目总数 */
  total: number;
  /** 已做题数 */
  answered: number;
  /** 已做题目中首次答对数 */
  correct: number;
}

interface ResumeDialogProps {
  open: boolean;
  info: ResumeInfo | null;
  onContinue: () => void;
  onRestart: () => void;
}

/**
 * 断点续刷弹窗。
 * 只在进入章节时出现一次：不选不做，遮罩点击等同「继续上次」，
 * 避免误触把进度清零（「重新开始」必须显式点）。
 */
export default function ResumeDialog({ open, info, onContinue, onRestart }: ResumeDialogProps) {
  if (!info) return null;

  const pct =
    info.answered > 0 ? Math.round((info.correct / info.answered) * 100) : 0;

  return (
    <Sheet open={open} onClose={onContinue} label="断点续刷">
      <div className={styles.wrap}>
        <div className={styles.title}>继续上次的进度？</div>
        <div className={styles.subtitle}>
          上次做到第 {info.cursor} 题，共 {info.total} 题
        </div>

        <div className={styles.figure}>
          <div className={styles.cell}>
            <span className={styles.cellValue}>{info.answered}</span>
            <span className={styles.cellLabel}>已做 / {info.total}</span>
          </div>
          <div className={styles.cell}>
            <span className={styles.cellValue}>{info.correct}</span>
            <span className={styles.cellLabel}>首次答对</span>
          </div>
          <div className={styles.cell}>
            <span className={styles.cellValue}>{pct}%</span>
            <span className={styles.cellLabel}>正确率</span>
          </div>
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.primaryBtn} onClick={onContinue}>
            继续上次
          </button>
          <button type="button" className={styles.ghostBtn} onClick={onRestart}>
            重新开始（清零本次记录）
          </button>
        </div>

        <div className={styles.tip}>「重新开始」只清空本章作答记录，错题本与已点亮的卡片不变</div>
      </div>
    </Sheet>
  );
}
