/* ============================================================
 * lib/level.ts —— 等级 / 星级计算（纯函数，无副作用、无 React、无 IO）
 *
 * 数值来源：src/data/levels.json（唯一真源，改数值只改 json）
 * 口径：requiredExp = 本级增量；Lv1~Lv7 累计 260,000；Lv8 起每 120,000 一级，无尽。
 * ============================================================ */

import levelsFile from '../data/levels.json';
import type { LevelDef, LevelInfo } from '../types';

/* ---------- 常量 ---------- */

const FINITE_LEVELS: LevelDef[] = levelsFile.levels;

/** 每级星数（5） */
export const STARS_PER_LEVEL: number = levelsFile.starsPerLevel;

/** 每星占本级经验比例（20%） */
export const STAR_RATIO: number = levelsFile.starRatio;

/** 无尽段称号 */
export const ENDLESS_TITLE: string = levelsFile.endless.title;

/** 无尽段每级所需经验（120,000） */
export const ENDLESS_REQUIRED_EXP: number = levelsFile.endless.requiredExp;

/** 有限段最大等级（7） */
export const MAX_FINITE_LEVEL: number = FINITE_LEVELS.length;

/** 各等级的累计起点（CUM_START[level]） */
const CUM_START: Record<number, number> = (() => {
  const map: Record<number, number> = {};
  let acc = 0;
  for (const lv of FINITE_LEVELS) {
    map[lv.level] = acc;
    acc += lv.requiredExp;
  }
  return map;
})();

/** Lv7 满级所需的累计经验（应为 260,000） */
export const FULL_LEVEL_EXP: number = FINITE_LEVELS.reduce(
  (sum, lv) => sum + lv.requiredExp,
  0,
);

/* ---------- 基础查询 ---------- */

/** 该等级的累计起点经验 */
export function levelThreshold(level: number): number {
  if (level <= 1) return 0;
  if (level <= MAX_FINITE_LEVEL) return CUM_START[level] ?? 0;
  return FULL_LEVEL_EXP + (level - MAX_FINITE_LEVEL) * ENDLESS_REQUIRED_EXP;
}

/** 该等级的本级所需经验 */
export function requiredExpOf(level: number): number {
  const def = FINITE_LEVELS.find((lv) => lv.level === level);
  return def ? def.requiredExp : ENDLESS_REQUIRED_EXP;
}

/** 该等级的职称 */
export function titleOf(level: number): string {
  const def = FINITE_LEVELS.find((lv) => lv.level === level);
  return def ? def.title : ENDLESS_TITLE;
}

/** 是否处于无尽段（Lv8 及以后） */
export function isEndlessLevel(level: number): boolean {
  return level > MAX_FINITE_LEVEL;
}

/* ---------- 主入口 ---------- */

/**
 * 累计总经验 → 等级全信息
 * exp 允许小数（内部保留精度），判级用原值，不做四舍五入。
 */
export function levelFromExp(totalExp: number): LevelInfo {
  const exp = Math.max(0, Number.isFinite(totalExp) ? totalExp : 0);

  let level = 1;

  if (exp >= FULL_LEVEL_EXP) {
    // 无尽段：Lv8 起点 = 260,000，每 +120,000 升一级
    level = MAX_FINITE_LEVEL + 1 + Math.floor((exp - FULL_LEVEL_EXP) / ENDLESS_REQUIRED_EXP);
  } else {
    for (let i = FINITE_LEVELS.length - 1; i >= 0; i -= 1) {
      const lv = FINITE_LEVELS[i];
      if (exp >= CUM_START[lv.level]) {
        level = lv.level;
        break;
      }
    }
  }

  const cumStart = levelThreshold(level);
  const requiredExp = requiredExpOf(level);
  const expInLevel = exp - cumStart;
  const ratio = requiredExp > 0 ? Math.min(1, expInLevel / requiredExp) : 0;
  const starSize = requiredExp * STAR_RATIO;

  // 星级：每星 = 本级 20%，取整向下，封顶 5 星
  const stars =
    starSize > 0
      ? Math.min(STARS_PER_LEVEL, Math.max(0, Math.floor(expInLevel / starSize)))
      : 0;

  return {
    level,
    title: titleOf(level),
    isEndless: isEndlessLevel(level),
    requiredExp,
    expInLevel,
    ratio,
    stars,
    starSize,
    cumStart,
    nextLevelExp: cumStart + requiredExp,
    totalExp: exp,
  };
}

/** 距离下一级还差多少经验 */
export function expToNextLevel(totalExp: number): number {
  const info = levelFromExp(totalExp);
  return Math.max(0, info.nextLevelExp - info.totalExp);
}

/** 等级标签，如 "Lv7 · 副主任医师 · ★★★☆☆" */
export function formatLevelLabel(info: LevelInfo): string {
  const full = '★'.repeat(info.stars);
  const empty = '☆'.repeat(Math.max(0, STARS_PER_LEVEL - info.stars));
  return `Lv${info.level} · ${info.title} · ${full}${empty}`;
}

/* ---------- 自检 ---------- */

export interface LevelTableCheck {
  finiteLevels: number;
  computedTotal: number;
  expectedTotal: number;
  ok: boolean;
  endlessRequired: number;
  lv8Start: number;
  lv9Start: number;
}

/** 供 /me 或开发期自检使用：验证等级表与 spec 的 260,000 吻合 */
export function levelTableSelfCheck(): LevelTableCheck {
  return {
    finiteLevels: MAX_FINITE_LEVEL,
    computedTotal: FULL_LEVEL_EXP,
    expectedTotal: 260000,
    ok: FULL_LEVEL_EXP === 260000,
    endlessRequired: ENDLESS_REQUIRED_EXP,
    lv8Start: levelThreshold(8),
    lv9Start: levelThreshold(9),
  };
}
