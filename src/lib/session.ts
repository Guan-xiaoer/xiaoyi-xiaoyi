/* ============================================================
 * lib/session.ts —— 一次答题会话的运行态与落库编排
 *
 * 分工：
 *   pushAnswer / pushViewed —— 纯内存累加，不写库
 *   commitOneAnswer         —— 逐题入账（修正 C：即时写 progress + profile + dailyStat）
 *   finishSession           —— 只写 session 汇总 + 章节通关奖励
 *
 * 背题模式硬闸门：commitOneAnswer 第一行 return 全 0，绝不调用 commitAnswer。
 * ============================================================ */

import { applyAnswerRecord, calcCoins, calcQuestionExp, type AttemptKind } from './exp';
import {
  chapterQuestions,
  loadQuestionBank,
  resolveReviewPlan,
  REVIEW_CHAPTER_ID,
} from './questions';
import { chapterStats, toDateKey } from './stats';
import {
  bumpViewed,
  claimChapterReward,
  commitAnswer,
  commitSession,
  getProgress,
} from './storage';
import type { AnsweredEntry, ChapterStat, Question, QuizAnswerMode, SessionRecord } from '../types';

/* ---------- 运行态 ---------- */

export interface SessionRuntime {
  id: string;
  chapterId: string;
  mode: QuizAnswerMode;
  startAt: number;
  answeredCount: number;
  correctCount: number;
  expGained: number;
  coinsGained: number;
  viewedCount: number;
  wrongIds: string[];
  lastAt: number;
}

/** 新建会话运行态（纯内存，不写库） */
export function createSession(chapterId: string, mode: QuizAnswerMode): SessionRuntime {
  const now = Date.now();
  return {
    id: `sess_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    chapterId,
    mode,
    startAt: now,
    answeredCount: 0,
    correctCount: 0,
    expGained: 0,
    coinsGained: 0,
    viewedCount: 0,
    wrongIds: [],
    lastAt: now,
  };
}

/**
 * 累加一次作答（不写库）。
 * @param exp 单题经验（calcQuestionExp 结果），背题模式传 0
 * @param coins 单题金币，背题模式传 0
 */
export function pushAnswer(
  rt: SessionRuntime,
  question: Question,
  correct: boolean,
  exp: number,
  coins: number,
): void {
  rt.answeredCount += 1;
  if (correct) rt.correctCount += 1;
  else if (!rt.wrongIds.includes(question.id)) rt.wrongIds.push(question.id);
  rt.expGained += exp;
  rt.coinsGained += coins;
  rt.lastAt = Date.now();
}

/** 累加一次背题浏览（不写库） */
export function pushViewed(rt: SessionRuntime, _question: Question): void {
  rt.viewedCount += 1;
  rt.lastAt = Date.now();
}

/* ---------- 逐题入账 ---------- */

export interface AnswerCommit {
  /** false = 背题模式，未落库 */
  applied: boolean;
  exp: number;
  coins: number;
  kind: AttemptKind | null;
}

/**
 * 提交一题：算经验 → 写库 → 更新运行态。
 * @param prev 本题作答前的记录（必须由调用方从内存 progress 中取，不要在本函数外二次查库）
 * @param gearBonus 已封顶的装备总加成
 * @param todayAnsweredBefore 本题作答前的当天累计题数（软上限基准）
 * 副作用：写 progress / profile / dailyStat / wrong（事务内）；并累加 rt。
 */
export async function commitOneAnswer(
  rt: SessionRuntime,
  question: Question,
  correct: boolean,
  prev: AnsweredEntry | undefined,
  gearBonus: number,
  todayAnsweredBefore: number,
): Promise<AnswerCommit> {
  // 硬闸门：背题模式 0 经验 0 金币，不写任何账
  if (rt.mode === 'study') {
    return { applied: false, exp: 0, coins: 0, kind: null };
  }

  const expResult = calcQuestionExp({
    difficulty: question.difficulty,
    prev,
    correct,
    gearBonus,
    todayAnsweredBefore,
  });
  const coins = calcCoins(question.difficulty, correct);
  const entry = applyAnswerRecord(prev, correct);

  // 只为定位 cursor 读一次进度（不是拿 prev）
  const progress = await getProgress(rt.chapterId);
  const index = progress ? progress.order.indexOf(question.id) : -1;
  const cursor = progress ? (index >= 0 ? index + 1 : progress.cursor) : 0;

  await commitAnswer(
    rt.chapterId,
    question.id,
    entry,
    cursor,
    expResult.exp,
    coins,
    toDateKey(),
  );

  pushAnswer(rt, question, correct, expResult.exp, coins);

  return { applied: true, exp: expResult.exp, coins, kind: expResult.kind };
}

/* ---------- 退出结算 ---------- */

export interface SessionDigest {
  id: string;
  chapterId: string;
  mode: QuizAnswerMode;
  startAt: number;
  endAt: number;
  durationMs: number;
  answeredCount: number;
  correctCount: number;
  accuracy: number;
  expGained: number;
  /** 展示用整数 */
  expDisplay: number;
  coinsGained: number;
  /** 本次触发的章节通关奖励（0 或 200） */
  chapterBonus: number;
  viewedCount: number;
  newCardIds: string[];
  chapterStat: ChapterStat;
}

export interface FinishOptions {
  /** 本次新点亮的卡片（由卡片逻辑计算后传入，session 层不依赖 cards.ts） */
  newCardIds?: string[];
}

/**
 * 结束会话：领章节奖励 → 写会话汇总 → 记背题浏览量。
 * @returns 退出结算面板所需的全部数据
 * 副作用：写 session / dailyStat / progress（仅通关奖励标记）；事务分别在各自函数内。
 */
export async function finishSession(
  rt: SessionRuntime,
  options: FinishOptions = {},
): Promise<SessionDigest> {
  const endAt = Date.now();
  const dateKey = toDateKey(endAt);
  const bank = await loadQuestionBank();
  const progress = await getProgress(rt.chapterId);

  const questions: Question[] =
    rt.chapterId === REVIEW_CHAPTER_ID
      ? (progress?.order ?? [])
          .map((id) => bank.byId.get(id))
          .filter((q): q is Question => q !== undefined)
      : chapterQuestions(bank, rt.chapterId);

  const stat = chapterStats(rt.chapterId, progress, questions);

  // 章节通关奖励：仅做题模式、非复习虚拟章节、本次达到通关且从未领过
  let chapterBonus = 0;
  if (
    rt.mode === 'practice' &&
    rt.chapterId !== REVIEW_CHAPTER_ID &&
    stat.cleared &&
    !progress?.chapterRewarded
  ) {
    const claimed = await claimChapterReward(rt.chapterId, dateKey);
    if (claimed.ok) {
      chapterBonus = claimed.bonus;
      rt.coinsGained += claimed.bonus;
    }
  }

  const record: SessionRecord = {
    id: rt.id,
    chapterId: rt.chapterId,
    mode: rt.mode,
    startAt: rt.startAt,
    endAt,
    answeredCount: rt.answeredCount,
    correctCount: rt.correctCount,
    expGained: rt.expGained,
    coinsGained: rt.coinsGained,
  };
  await commitSession(record);

  if (rt.viewedCount > 0) {
    await bumpViewed(dateKey, rt.viewedCount);
  }

  return {
    id: record.id,
    chapterId: rt.chapterId,
    mode: rt.mode,
    startAt: rt.startAt,
    endAt,
    durationMs: endAt - rt.startAt,
    answeredCount: rt.answeredCount,
    correctCount: rt.correctCount,
    accuracy: rt.answeredCount > 0 ? rt.correctCount / rt.answeredCount : 0,
    expGained: rt.expGained,
    expDisplay: Math.round(rt.expGained),
    coinsGained: rt.coinsGained,
    chapterBonus,
    viewedCount: rt.viewedCount,
    newCardIds: options.newCardIds ?? [],
    chapterStat: stat,
  };
}

/**
 * 复习章节的 order 解析（决策在 questions.ts，这里只做落库编排）。
 * 存在未刷完的旧 order → 沿用；否则按当前 wrongIds 重建并写入 cursor=0。
 * 副作用：可能写 progress 表（resetProgressCursor / ensureProgress）。
 */
export async function prepareReviewOrder(
  chapterId: string,
  wrongIds: string[],
): Promise<{ order: string[]; questions: Question[]; rebuilt: boolean }> {
  const bank = await loadQuestionBank();
  const progress = await getProgress(chapterId);
  const plan = resolveReviewPlan(bank, progress, wrongIds);
  return { order: plan.order, questions: plan.questions, rebuilt: plan.rebuild };
}

