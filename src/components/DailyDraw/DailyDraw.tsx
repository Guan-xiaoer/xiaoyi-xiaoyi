import { useEffect, useState } from 'react';
import CardFront from '../CardFront/CardFront';
import Sheet from '../Sheet/Sheet';
import { getDrawStatus, rollDraw } from '../../lib/dailyDraw';
import { commitDailyDraw, getDailyDraw, unlockCards } from '../../lib/storage';
import { toDateKey } from '../../lib/stats';
import type { Card, CardState, DailyDrawRecord } from '../../types';
import styles from './DailyDraw.module.css';

interface DailyDrawProps {
  /** 面板是否展开 */
  open: boolean;
  /** 全量卡片 */
  cards: Card[];
  /** 当前卡片状态 */
  states: CardState[];
  onClose: () => void;
  /** 新卡入库后通知父级刷新 */
  onDrawn: (cardId: string) => void;
}

/**
 * 每日单翻面板
 * - 一天一次，必得 1 张未点亮常规卡，+20 金币
 * - 池空：入口置灰、不可翻、不补金币
 * - 已翻过：展示今天翻到的卡，不再扣次数
 */
export default function DailyDraw({ open, cards, states, onClose, onDrawn }: DailyDrawProps) {
  const today = toDateKey();

  const [record, setRecord] = useState<DailyDrawRecord | undefined>(undefined);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 每次打开都重新读当日记录，避免跨天后状态错位
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setBusy(false);
    setError(null);
    setLoading(true);

    void (async () => {
      try {
        const rec = await getDailyDraw(today);
        if (!alive) return;
        setRecord(rec);
        setRevealedId(rec?.cardId ?? null);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : '读取翻卡记录失败');
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [open, today]);

  const status = getDrawStatus(today, cards, states, record);
  const revealedCard = revealedId ? cards.find((c) => c.cardId === revealedId) : undefined;

  const handleDraw = async () => {
    if (busy || loading || !status.canDraw) return;
    setBusy(true);
    setError(null);

    try {
      const picked = rollDraw(cards, states);
      const result = await commitDailyDraw(today, picked.cardId, picked.coins);

      if (!result.ok) {
        // 并发/跨天守卫：以库里已有记录为准
        const rec = await getDailyDraw(today);
        setRecord(rec);
        setRevealedId(rec?.cardId ?? null);
        setError('今天已经翻过了，明天再来');
        return;
      }

      const newly = await unlockCards([picked.cardId]);
      const rec: DailyDrawRecord = {
        date: today,
        cardId: picked.cardId,
        coins: picked.coins,
        ts: Date.now(),
      };
      setRecord(rec);
      setRevealedId(picked.cardId);
      onDrawn(picked.cardId);

      if (newly.length === 0) {
        // 极端情况：卡在翻出前已被别的入口点亮，仍然落库里翻卡记录
        setError('这张卡已经点亮过了，已记入今日翻卡');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '翻卡失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} label="每日翻卡">
      <div className={styles.body}>
        <h2 className={styles.title}>每日翻卡</h2>
        <p className={styles.sub}>每日 1 次 · 必得 1 张未点亮常规卡 · +20 金币</p>

        <div className={styles.slotWrap}>
          <div className={`${styles.slot} ${revealedCard ? styles.slotRevealed : ''}`}>
            {revealedCard ? (
              <CardFront card={revealedCard} lit />
            ) : status.poolExhausted ? (
              <div className={styles.exhausted} aria-hidden="true">
                <span className={styles.exhaustedIcon}>🎉</span>
                <span className={styles.exhaustedText}>图鉴已集齐</span>
              </div>
            ) : (
              <div className={styles.backDesign} aria-hidden="true">
                <span className={styles.backGlyph}>?</span>
                <span className={styles.backWord}>MED CARD</span>
                <span className={styles.backLine} />
              </div>
            )}
          </div>

          {revealedCard && record && (
            <span className={styles.coinToast}>+{record.coins} 金币</span>
          )}
        </div>

        <p className={styles.status}>
          {status.poolExhausted
            ? '常规卡已全部点亮，明天不用再来了'
            : status.alreadyDrawn
              ? '今日已翻，明天再来'
              : `池中还有 ${status.remaining} 张未点亮`}
        </p>

        {error && <p className={styles.error}>{error}</p>}

        {status.poolExhausted ? (
          <button type="button" className={styles.drawBtn} disabled>
            图鉴已集齐
          </button>
        ) : status.alreadyDrawn ? (
          <button type="button" className={styles.drawBtn} onClick={onClose}>
            知道了
          </button>
        ) : (
          <button
            type="button"
            className={styles.drawBtn}
            onClick={() => void handleDraw()}
            disabled={busy || loading}
          >
            {busy ? '翻开中…' : loading ? '读取中…' : '翻开一张'}
          </button>
        )}

        <p className={styles.note}>
          翻卡池只含常规卡（成就卡不参与）；全部点亮后入口自动置灰，不再补发金币。
        </p>
      </div>
    </Sheet>
  );
}
