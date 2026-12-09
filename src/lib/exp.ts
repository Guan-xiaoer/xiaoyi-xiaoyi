/* ============================================================
 * lib/exp.ts —— 经验与金币结算（纯函数，无副作用、无 React、无 IO）
 *
 * 单题经验 = 8 × 难度系数 × 题次系数 × (1 + 装备加成) × 软上限系数
 * 装备只作用于题次经验，不加金币 / 不加任务奖励 / 不加章节奖励。
 * 背题模式 = 0 经验 0 金币（结算层硬闸门，与 UI 无关）。
 * ============================================================ */

import type { AnsweredEntry, Difficulty } from '../types';

/* ---------- 常量（数值不可调整） ---------- */

/** 单题经验基数 */
export const BASE_EXP = 8;

/** 难度系数：易 0.8 / 中 1.0 / 难 1.5 */
export const DIFFICULTY_COEFF: Record<Difficulty, number> = {
  easy: 0.8,
  medium: 1.0,
  hard: 1.5,
};

/** 题次系数 */
export const ATTEMPT_COEFF = {
  newCorrect: 1.0,
  newWrong: 0.4,
  reviewCorrect: 0.8,
  reviewWrong: 0.4,
  mastered: 0.15,
} as const;

export type AttemptKind = keyof typeof ATTEMPT_COEFF;

/** 装备总加成硬封顶 +50% */
export const GEAR_CAP = 0.5;

/** 金币规则 */
export const COIN_RULES = {
  easy: 1,
  medium: 2,
  hard: 3,
  /** 每日打卡 */
  checkIn: 50,
  /** 章节通关（正确率 ≥80% 且全章做完），每章一次 */
  chapterClear: 200,
  /** 每日翻卡（见 lib/dailyDraw.ts） */
  draw: 20,
  /** 每日首点小人（每日上限 1 次） */
  petTap: 20,
} as const;

/** 连续答对多少次视为「已掌握」 */
export const MASTERED_CORRECT_COUNT = 2;

/* ---------- 系数计算 ---------- */

/**
 * 软上限系数（按本题作答「前」的当天累计题数判定，跨天重置）
 * t < 1500 → 1.0 ; 1500 ≤ t < 2000 → 0.6 ; 2000 ≤ t ≤ 2500 → 0.3 ; t > 2500 → 0.1
 * 例：第 1500 题（t=1499）仍为 1.0，第 1501 题（t=1500）降为 0.6。
 */
export function softCapCoeff(todayAnsweredBefore: number): number {
  const t = Math.max(0, Math.floor(todayAnsweredBefore));
  if (t < 1500) return 1.0;
  if (t < 2000) return 0.6;
  if (t <= 2500) return 0.3;
  return 0.1;
}

/**
 * 题次判定（用「本次作答前」的 consecutiveCorrect）：
 *  - 已掌握：本次作答前连续答对 ≥ 2，且本次答对 → 0.15
 *  - 新题  ：从未作答（attempts = 0）           → 对 1.0 / 错 0.4
 *  - 复习  ：其余（做过但未掌握 / 连续数被打断） → 对 0.8 / 错 0.4
 */
export function resolveAttemptKind(
  prev: AnsweredEntry | undefined,
  correct: boolean,
): AttemptKind {
  if (prev && prev.attempts > 0 && prev.consecutiveCorrect >= MASTERED_CORRECT_COUNT && correct) {
    return 'mastered';
  }
  if (!prev || prev.attempts <= 0) {
    return correct ? 'newCorrect' : 'newWrong';
  }
  return correct ? 'reviewCorrect' : 'reviewWrong';
}

/**
 * 写入一条作答记录（纯函数，UI 不得自行拼装 answered）。
 * 答错只把 consecutiveCorrect 置 0，correctCount / firstCorrect 均不动。
 */
export function applyAnswerRecord(
  prev: AnsweredEntry | undefined,
  correct: boolean,
  ts: number = Date.now(),
): AnsweredEntry {
  if (!prev || prev.attempts <= 0) {
    return {
      attempts: 1,
      correctCount: correct ? 1 : 0,
      consecutiveCorrect: correct ? 1 : 0,
      lastCorrect: correct,
      firstCorrect: correct,
      ts,
    };
  }
  return {
    attempts: prev.attempts + 1,
    correctCount: prev.correctCount + (correct ? 1 : 0),
    consecutiveCorrect: correct ? prev.consecutiveCorrect + 1 : 0,
    lastCorrect: correct,
    firstCorrect: prev.firstCorrect,
    ts,
  };
}

/** 单题金币：答对 1/2/3，答错 0（不吃装备加成） */
export function calcCoins(difficulty: Difficulty, correct: boolean): number {
  if (!correct) return 0;
  return COIN_RULES[difficulty];
}

/* ---------- 单题经验 ---------- */

export interface ExpFactors {
  base: number;
  difficulty: number;
  attempt: number;
  /** 1 + 封顶后的装备总加成 */
  gear: number;
  gearBonus: number;
  softCap: number;
  todayAnsweredBefore: number;
}

export interface ExpResult {
  /** 原始精度经验 */
  exp: number;
  /** 展示用（保留 1 位小数） */
  expDisplay: number;
  kind: AttemptKind;
  factors: ExpFactors;
}

export interface CalcExpInput {
  difficulty: Difficulty;
  /** 该题历史记录，无则为新题 */
  prev?: AnsweredEntry;
  correct: boolean;
  /** 已封顶的装备总加成（0~0.5） */
  gearBonus: number;
  /** 本题作答前的当天累计题数 */
  todayAnsweredBefore: number;
}

export function calcQuestionExp(input: CalcExpInput): ExpResult {
  const { difficulty, prev, correct, todayAnsweredBefore } = input;

  const gearBonus = Math.min(GEAR_CAP, Math.max(0, input.gearBonus || 0));
  const kind = resolveAttemptKind(prev, correct);

  const difficultyCoeff = DIFFICULTY_COEFF[difficulty];
  const attemptCoeff = ATTEMPT_COEFF[kind];
  const softCap = softCapCoeff(todayAnsweredBefore);

  const exp =
    BASE_EXP * difficultyCoeff * attemptCoeff * (1 + gearBonus) * softCap;

  return {
    exp,
    expDisplay: Math.round(exp * 10) / 10,
    kind,
    factors: {
      base: BASE_EXP,
      difficulty: difficultyCoeff,
      attempt: attemptCoeff,
      gear: 1 + gearBonus,
      gearBonus,
      softCap,
      todayAnsweredBefore,
    },
  };
}

/* ---------- 会话结算 ---------- */

export interface QuizEvent {
  questionId: string;
  difficulty: Difficulty;
  correct: boolean;
  /** 本题作答前的历史记录 */
  prev?: AnsweredEntry;
}

export type SessionMode = 'practice' | 'study';

export interface SettleInput {
  mode: SessionMode;
  events: QuizEvent[];
  gearBonus: number;
  /** 会话开始前的当天累计题数 */
  todayAnsweredBefore: number;
  /** 由 lib/stats.ts 的 chapterStats 计算并传入（口径不在此重复） */
  chapterClearedNow: boolean;
  /** 该章通关奖励是否已发过 */
  chapterRewardedBefore: boolean;
  /** 本次新点亮的卡片 id */
  newCardIds?: string[];
}

export interface SettledEvent {
  questionId: string;
  kind: AttemptKind;
  exp: number;
  coins: number;
}

export interface SettleResult {
  study: boolean;
  /** 原始精度经验合计 */
  expTotal: number;
  /** 展示用整数 */
  expDisplay: number;
  coinsTotal: number;
  coinDetail: { fromQuestions: number; fromChapter: number };
  chapterBonus: number;
  perQuestion: SettledEvent[];
  answeredCount: number;
  correctCount: number;
  newCardIds: string[];
}

/**
 * 退出答题页时统一结算（不中途打断）。
 * 硬闸门：mode === 'study' 直接返回全 0，不写错题本、不计正确率、不点亮卡片。
 */
export function settleSession(input: SettleInput): SettleResult {
  const { mode, events, gearBonus, todayAnsweredBefore } = input;

  if (mode === 'study') {
    return {
      study: true,
      expTotal: 0,
      expDisplay: 0,
      coinsTotal: 0,
      coinDetail: { fromQuestions: 0, fromChapter: 0 },
      chapterBonus: 0,
      perQuestion: [],
      answeredCount: 0,
      correctCount: 0,
      newCardIds: [],
    };
  }

  let today = Math.max(0, Math.floor(todayAnsweredBefore));
  let expTotal = 0;
  let fromQuestions = 0;
  let answeredCount = 0;
  let correctCount = 0;

  const perQuestion: SettledEvent[] = [];

  for (const ev of events) {
    const result = calcQuestionExp({
      difficulty: ev.difficulty,
      prev: ev.prev,
      correct: ev.correct,
      gearBonus,
      todayAnsweredBefore: today,
    });
    const coins = calcCoins(ev.difficulty, ev.correct);

    expTotal += result.exp;
    fromQuestions += coins;
    answeredCount += 1;
    if (ev.correct) correctCount += 1;

    perQuestion.push({
      questionId: ev.questionId,
      kind: result.kind,
      exp: result.expDisplay,
      coins,
    });

    // 软上限按「本题作答前」的累计数判定，逐题递增
    today += 1;
  }

  const chapterBonus =
    input.chapterClearedNow && !input.chapterRewardedBefore
      ? COIN_RULES.chapterClear
      : 0;

  return {
    study: false,
    expTotal,
    expDisplay: Math.round(expTotal),
    coinsTotal: fromQuestions + chapterBonus,
    coinDetail: { fromQuestions, fromChapter: chapterBonus },
    chapterBonus,
    perQuestion,
    answeredCount,
    correctCount,
    newCardIds: input.newCardIds ?? [],
  };
}

/** 单题经验明细文案，供气泡 / 结算面板展示 */
export function describeExpFactors(f: ExpFactors): string {
  const bonusPct = Math.round(f.gearBonus * 100);
  return `8 × ${f.difficulty} × ${f.attempt} × (1+${bonusPct}%) × ${f.softCap}`;
}
