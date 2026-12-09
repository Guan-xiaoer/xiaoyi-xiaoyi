import { useEffect, useRef } from 'react';
import Sheet from '../Sheet/Sheet';
import styles from './AnswerSheet.module.css';

/** 答题卡单题状态：未做 / 已做答对 / 已做答错 */
export type AnswerSheetStatus = 'todo' | 'correct' | 'wrong';

export interface AnswerSheetItem {
  /** 1 基题号，与顶栏「第 X/Y 题」完全一致 */
  no: number;
  /** 题目 id（仅用于 key，组件不读题库） */
  questionId: string;
  status: AnswerSheetStatus;
}

interface AnswerSheetProps {
  /** 是否展开（由页面持有，纯受控） */
  open: boolean;
  onClose: () => void;
  /** 整章题号表，顺序 = progress.order */
  items: AnswerSheetItem[];
  /** 当前题下标（0 基） */
  current: number;
  /** 点题号跳转（0 基下标）；关面板由页面负责，保证「点完立刻跳」只走一条路径 */
  onJump: (index: number) => void;
  /** 概览数字：均与顶栏同口径（首次作答） */
  total: number;
  answered: number;
  /** 0~1 */
  accuracy: number;
}

/**
 * 答题卡（底部面板）。
 *
 * 纯展示 + 上抛跳转意图：状态由页面从 progress.answered 现算后传入，
 * 组件内不读库、不缓存，提交答案后父组件重算 items 即自动刷新红绿。
 */
export default function AnswerSheet({
  open,
  onClose,
  items,
  current,
  onJump,
  total,
  answered,
  accuracy,
}: AnswerSheetProps) {
  const currentRef = useRef<HTMLButtonElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  /*
   * 打开时把当前题滚到可滚动区正中。
   * 不用 scrollIntoView：它会把整个页面/外层容器一起滚，位置也不可控；
   * 这里直接按 offsetTop 算，只动答题卡自己的滚动条。
   */
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      const box = scrollRef.current;
      const el = currentRef.current;
      if (!box || !el) return;
      const target = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2;
      box.scrollTop = Math.max(0, target);
    }, 300);
    return () => window.clearTimeout(t);
  }, [open, current]);

  const pct = Math.round(accuracy * 100);

  return (
    <Sheet open={open} onClose={onClose} label="答题卡">
      <div className={styles.wrap}>
        <div className={styles.head}>
          <div className={styles.title}>答题卡</div>
          <div className={styles.summary}>
            共 {total} 题 · 已做 {answered} 题 · 正确率 {pct}%
          </div>
        </div>

        <div className={styles.legend}>
          <span className={styles.legendItem}>
            <i className={`${styles.dot} ${styles.dotTodo}`} />
            未做
          </span>
          <span className={styles.legendItem}>
            <i className={`${styles.dot} ${styles.dotCorrect}`} />
            答对
          </span>
          <span className={styles.legendItem}>
            <i className={`${styles.dot} ${styles.dotWrong}`} />
            答错
          </span>
          <span className={styles.legendNote}>底色按最近一次作答，正确率按首次作答</span>
        </div>

        {items.length === 0 ? (
          <div className={styles.empty}>暂无题目</div>
        ) : (
          <div className={styles.scrollArea} ref={scrollRef}>
            <div className={styles.grid}>
              {items.map((item, i) => {
                const cls = [
                  styles.cell,
                  item.status === 'correct'
                    ? styles.cellCorrect
                    : item.status === 'wrong'
                      ? styles.cellWrong
                      : styles.cellTodo,
                  i === current ? styles.cellCurrent : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={item.questionId}
                    ref={i === current ? currentRef : undefined}
                    type="button"
                    className={cls}
                    onClick={() => onJump(i)}
                    aria-label={`第 ${item.no} 题${i === current ? '（当前题）' : ''}`}
                    aria-current={i === current ? 'true' : undefined}
                  >
                    {item.no}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}