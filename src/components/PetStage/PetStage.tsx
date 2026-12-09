import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './PetStage.module.css';

type Reaction = 'shake' | 'bounce' | 'surprise';
const REACTIONS: Reaction[] = ['shake', 'bounce', 'surprise'];

interface PetStageProps {
  children: ReactNode;
  /** 点击小人的业务回调（台词 / 气泡等仍由调用方处理） */
  onTap?: () => void;
  className?: string;
  /** 是否开启常驻呼吸浮动 */
  breathe?: boolean;
}

/**
 * 小人动画壳：
 *   外层常驻呼吸（极慢上下浮动）
 *   内层点击反应（摇晃 / 弹跳 / 惊讶，随机且不与上一次重复）
 * 分两层是因为同一元素挂两个 animation 会互相覆盖 transform。
 */
export default function PetStage({
  children,
  onTap,
  className,
  breathe = true,
}: PetStageProps) {
  const [anim, setAnim] = useState<Reaction | null>(null);
  const timer = useRef<number | null>(null);
  const last = useRef<Reaction | null>(null);
  const reactionRef = useRef<HTMLDivElement>(null);

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const play = useCallback(() => {
    clear();
    // 连点同一种动画也要重播：先清空类名并强制重排
    setAnim(null);
    const node = reactionRef.current;
    if (node) void node.offsetWidth;

    const pool = REACTIONS.filter((r) => r !== last.current);
    const next = pool[Math.floor(Math.random() * pool.length)];
    last.current = next;
    setAnim(next);
    timer.current = window.setTimeout(() => setAnim(null), 540);
  }, [clear]);

  const handleTap = useCallback(() => {
    play();
    onTap?.();
  }, [onTap, play]);

  useEffect(() => clear, [clear]);

  return (
    <div className={`${breathe ? styles.breath : ''} ${className ?? ''}`}>
      <div
        ref={reactionRef}
        className={styles.reaction}
        data-anim={anim ?? undefined}
        onClick={handleTap}
        onAnimationEnd={() => setAnim(null)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleTap();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
