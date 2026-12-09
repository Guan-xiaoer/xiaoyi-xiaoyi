import type { SessionDigest } from '../../lib/session';
import Sheet from '../Sheet/Sheet';
import styles from './ExitSheet.module.css';

interface ExitSheetProps {
  open: boolean;
  /** 结算中（finishSession 未返回） */
  settling: boolean;
  /** 结算失败文案 */
  error: string | null;
  digest: SessionDigest | null;
  /** 新点亮卡片的展示名（已由页面查好，组件不再读数据） */
  newCardNames: string[];
  onConfirm: () => void;
  /** 关闭面板继续答题（已结算的数据不会重复写） */
  onClose: () => void;
}

/**
 * 退出结算面板（半屏底部）。
 * 数据全部来自 finishSession 的 SessionDigest，面板只做展示，不参与任何计算。
 */
export default function ExitSheet({
  open,
  settling,
  error,
  digest,
  newCardNames,
  onConfirm,
  onClose,
}: ExitSheetProps) {
  const pct = digest ? Math.round(digest.accuracy * 100) : 0;

  return (
    <Sheet open={open} onClose={onClose} label="本次结算" dismissable={!settling}>
      <div className={styles.wrap}>
        <div className={styles.title}>本次练习结算</div>
        <div className={styles.subtitle}>
          {settling ? '正在保存本次记录…' : '记录已保存，可以退出了'}
        </div>

        {settling && (
          <div className={styles.settling}>
            <div className={styles.spinner} />
            <span>结算中…</span>
          </div>
        )}

        {!settling && digest && (
          <>
            <div className={styles.figure}>
              <div className={styles.cell}>
                <span className={styles.cellValue}>{digest.answeredCount}</span>
                <span className={styles.cellLabel}>本次刷题</span>
              </div>
              <div className={styles.cell}>
                <span className={styles.cellValue}>{digest.correctCount}</span>
                <span className={styles.cellLabel}>答对</span>
              </div>
              <div className={styles.cell}>
                <span className={`${styles.cellValue} ${styles.cellValuePrimary}`}>{pct}%</span>
                <span className={styles.cellLabel}>正确率</span>
              </div>
            </div>

            <div className={styles.rewardRow}>
              <div className={styles.reward}>
                <span className={`${styles.rewardValue} ${styles.rewardValueExp}`}>
                  +{digest.expDisplay}
                </span>
                <span className={styles.rewardLabel}>经验</span>
              </div>
              <div className={styles.reward}>
                <span className={`${styles.rewardValue} ${styles.rewardValueCoin}`}>
                  +{digest.coinsGained}
                </span>
                <span className={styles.rewardLabel}>金币</span>
              </div>
            </div>

            {digest.chapterBonus > 0 && (
              <div className={styles.bonusLine}>
                🏅 首次通关本章，额外 +{digest.chapterBonus} 金币（已含在上方金币内）
              </div>
            )}

            {digest.mode === 'study' && (
              <div className={styles.extraLine}>
                背题模式共浏览 {digest.viewedCount} 题，不计经验与金币
              </div>
            )}

            {newCardNames.length > 0 ? (
              <div className={styles.cardLine}>
                🃏 点亮 {newCardNames.length} 张卡片：{newCardNames.join('、')}
              </div>
            ) : digest.mode === 'practice' && digest.answeredCount > 0 ? (
              <div className={styles.extraLine}>本次没有新点亮的卡片</div>
            ) : null}
          </>
        )}

        {error && <div className={styles.errorLine}>结算失败：{error}（记录仍保留在本地）</div>}

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={onConfirm}
            disabled={settling}
          >
            确认退出
          </button>
          <button type="button" className={styles.ghostBtn} onClick={onClose} disabled={settling}>
            继续答题
          </button>
        </div>
      </div>
    </Sheet>
  );
}
