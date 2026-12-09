/* ============================================================
 * lib/dailyDraw.ts —— 每日单翻（纯函数）
 *
 * 规则（修正版）：
 *   1. 池 = source=question 且未点亮的常规卡（180 张内）
 *   2. 一天只能翻一次；翻中 +20 金币
 *   3. 池空 → 入口置灰「常规图鉴已集齐 🎉」，不可点、不给金币、无补偿
 *   4. rollDraw 只允许在 canDraw === true 时调用，池空直接 throw
 * ============================================================ */

import type { Card, CardState, DailyDrawRecord } from '../types';

/** 单次翻卡奖励金币 */
export const DRAW_COINS = 20;

export interface DrawStatus {
  /** 今天还能翻吗 */
  canDraw: boolean;
  /** 今天翻过了 */
  alreadyDrawn: boolean;
  /** 池子空了（常规卡全部点亮） */
  poolExhausted: boolean;
  /** 池内剩余未点亮常规卡数 */
  remaining: number;
}

/** 可翻卡池：source=question 且未点亮 */
export function drawPool(cards: Card[], states: CardState[]): Card[] {
  const lit = new Set(states.filter((s) => s.unlocked).map((s) => s.cardId));
  return cards.filter((c) => c.source === 'question' && !lit.has(c.cardId));
}

/**
 * 计算今日翻卡状态。
 * @param date 今日 YYYY-MM-DD
 * @param record 今日翻卡记录（无则不传）
 */
export function getDrawStatus(
  date: string,
  cards: Card[],
  states: CardState[],
  record?: DailyDrawRecord,
): DrawStatus {
  const remaining = drawPool(cards, states).length;
  const alreadyDrawn = record?.date === date;
  const poolExhausted = remaining === 0;

  return {
    canDraw: !alreadyDrawn && !poolExhausted,
    alreadyDrawn,
    poolExhausted,
    remaining,
  };
}

/**
 * 随机翻一张未点亮的常规卡。
 * @param rng 随机源（测试可注入固定值）
 * @throws 池空时抛出 Error('rollDraw called with empty pool')
 */
export function rollDraw(
  cards: Card[],
  states: CardState[],
  rng: () => number = Math.random,
): { cardId: string; coins: number } {
  const pool = drawPool(cards, states);
  if (pool.length === 0) {
    throw new Error('rollDraw called with empty pool');
  }
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return { cardId: pool[idx].cardId, coins: DRAW_COINS };
}

/** 入口文案：三态互斥 */
export function drawEntranceText(status: DrawStatus): string {
  if (status.poolExhausted) return '常规图鉴已集齐 🎉';
  if (status.alreadyDrawn) return '今日已翻，明天再来';
  return '每日翻卡 · 今日 1 次';
}
