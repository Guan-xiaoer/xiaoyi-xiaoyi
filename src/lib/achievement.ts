/* ============================================================
 * lib/achievement.ts —— 成就触发与成就卡赠送（纯函数）
 *
 * 数据源：src/data/achievements.json（30 条，每条赠送 1 张成就卡）
 * 成就卡不进刷题池、不进翻卡池、不计入图鉴百分比。
 * ============================================================ */

import achievementsFile from '../data/achievements.json';
import type { AchievementDef, AchievementState } from '../types';

/** 全部成就定义 */
export const ACHIEVEMENTS: AchievementDef[] = (
  achievementsFile as { achievements: AchievementDef[] }
).achievements;

/** 成就总数（30） */
export const ACHIEVEMENT_TOTAL = ACHIEVEMENTS.length;

/** 成就卡总张数（30） */
export const ACHIEVEMENT_CARD_TOTAL = ACHIEVEMENTS.reduce(
  (sum, def) => sum + def.rewardCardIds.length,
  0,
);

/** 按 id 取定义 */
export function findAchievement(achievementId: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((def) => def.achievementId === achievementId);
}

/* ---------- 判定上下文 ---------- */

/**
 * 判定所需的全部统计量（由 stats.ts / storage.ts 汇总后传入）。
 * subjectChapters 同时提供「总数」和「已通关数」，用于 subjectAllChapters。
 */
export interface AchievementCtx {
  totalAnswered: number;
  subjectAnswered: Record<string, number>;
  subjectAccuracy: Record<string, number>;
  subjectChapters: Record<string, { total: number; cleared: number }>;
  streak: number;
  litCards: number;
  coins: number;
  level: number;
}

/* ---------- 单条进度 ---------- */

/** 全科已通关章节总数 */
export function clearedChapterCount(ctx: AchievementCtx): number {
  return Object.values(ctx.subjectChapters).reduce((sum, s) => sum + s.cleared, 0);
}

/** 某科目的章节通关情况 */
function subjectChapterStat(
  ctx: AchievementCtx,
  subject?: string,
): { total: number; cleared: number } {
  if (subject) return ctx.subjectChapters[subject] ?? { total: 0, cleared: 0 };
  const all = Object.values(ctx.subjectChapters);
  return {
    total: all.reduce((s, v) => s + v.total, 0),
    cleared: all.reduce((s, v) => s + v.cleared, 0),
  };
}

/** 当前进度值（与 condition.value 同量纲） */
export function achievementCurrent(def: AchievementDef, ctx: AchievementCtx): number {
  const { type, subject } = def.condition;
  switch (type) {
    case 'totalAnswered':
      return ctx.totalAnswered;
    case 'subjectAnswered':
      return subject ? (ctx.subjectAnswered[subject] ?? 0) : ctx.totalAnswered;
    case 'subjectAccuracy':
      return subject ? (ctx.subjectAccuracy[subject] ?? 0) : 0;
    case 'chapterCleared':
      return clearedChapterCount(ctx);
    case 'subjectAllChapters': {
      const s = subjectChapterStat(ctx, subject);
      return s.total > 0 ? s.cleared : 0;
    }
    case 'streak':
      return ctx.streak;
    case 'litCards':
      return ctx.litCards;
    case 'coins':
      return ctx.coins;
    case 'level':
      return ctx.level;
    default:
      return 0;
  }
}

/** 目标值（subjectAllChapters 用章节总数，其余直接用 value） */
export function achievementTarget(def: AchievementDef, ctx: AchievementCtx): number {
  if (def.condition.type === 'subjectAllChapters') {
    const s = subjectChapterStat(ctx, def.condition.subject);
    return s.total;
  }
  return def.condition.value;
}

/** 是否达成 */
export function achievementMet(def: AchievementDef, ctx: AchievementCtx): boolean {
  const target = achievementTarget(def, ctx);
  if (target <= 0) return false;
  return achievementCurrent(def, ctx) >= target;
}

export interface AchievementProgress {
  def: AchievementDef;
  current: number;
  target: number;
  ratio: number;
  done: boolean;
}

/** 单条进度（/me 成就列表用） */
export function achievementProgress(def: AchievementDef, ctx: AchievementCtx): AchievementProgress {
  const target = achievementTarget(def, ctx);
  const current = achievementCurrent(def, ctx);
  return {
    def,
    current,
    target,
    ratio: target > 0 ? Math.min(1, current / target) : 0,
    done: target > 0 && current >= target,
  };
}

/** 全部成就进度（按是否完成排序：未完成在前，便于玩家知道下一步） */
export function achievementProgressList(
  states: AchievementState[],
  ctx: AchievementCtx,
): AchievementProgress[] {
  const unlocked = new Set(states.filter((s) => s.unlocked).map((s) => s.achievementId));
  return ACHIEVEMENTS.map((def) => achievementProgress(def, ctx)).sort((a, b) => {
    const ua = unlocked.has(a.def.achievementId) ? 1 : 0;
    const ub = unlocked.has(b.def.achievementId) ? 1 : 0;
    if (ua !== ub) return ua - ub;
    return b.ratio - a.ratio;
  });
}

/* ---------- 批量触发 ---------- */

/** 一条成就赠送的卡片 id（用于点亮入库） */
export function grantedCardIds(def: AchievementDef): string[] {
  return [...def.rewardCardIds];
}

export interface EvalAchievementsResult {
  /** 本次新解锁的成就 */
  unlocked: AchievementDef[];
  /** 新的完整状态数组（已是新对象，可直接落库） */
  states: AchievementState[];
  /** 新赠送的成就卡 id（已去重） */
  grantedCardIds: string[];
}

/**
 * 批量检测成就。
 * 已解锁的跳过；本次达成的返回并生成新状态。
 * @returns 新解锁清单 + 新状态数组 + 待赠送卡片 id
 */
export function evalAchievements(
  defs: AchievementDef[],
  states: AchievementState[],
  ctx: AchievementCtx,
): EvalAchievementsResult {
  const now = Date.now();
  const merged: AchievementState[] = states.map((s) => ({ ...s }));
  const byId = new Map(merged.map((s) => [s.achievementId, s]));

  const unlocked: AchievementDef[] = [];

  for (const def of defs) {
    const existing = byId.get(def.achievementId);
    if (existing?.unlocked) continue;
    if (!achievementMet(def, ctx)) continue;

    const next: AchievementState = {
      achievementId: def.achievementId,
      unlocked: true,
      unlockedAt: now,
    };
    if (existing) Object.assign(existing, next);
    else {
      merged.push(next);
      byId.set(def.achievementId, next);
    }
    unlocked.push(def);
  }

  const granted = Array.from(
    new Set(unlocked.flatMap((def) => def.rewardCardIds)),
  );

  return { unlocked, states: merged, grantedCardIds: granted };
}
