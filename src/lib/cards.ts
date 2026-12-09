/* ============================================================
 * lib/cards.ts —— 知识卡片点亮判定 / 图鉴筛选（纯函数）
 *
 * 备份口径：
 *   分母只算 source === 'question'（180 张），成就卡永不进百分比。
 *   正确率一律按 firstCorrect（首次作答）计算。
 *   关联题在题库中找不到 → 直接跳过，不报错、不计入分母。
 * ============================================================ */

import cardsFile from '../data/cards.json';
import type {
  AnsweredEntry,
  Card,
  CardSource,
  CardState,
  CardSubjectKey,
  CardUnlockRule,
  ProgressRecord,
  Rarity,
} from '../types';
import { chapterStats, subjectKeyOf } from './stats';
import { chapterIdOf, type QuestionBank } from './questions';

/** 常规图鉴卡总数（分母口径） */
export const QUESTION_CARD_TOTAL = 180;

/** SSR 章节通关的高标准正确率 */
export const HIGH_CLEAR_RATE = 0.85;

/* ---------- 稀有度默认规则 ---------- */

/**
 * 各稀有度的规范解锁规则（生成 180 张常规卡时以它为默认值）：
 *   N   → 绑定题答对 1 次
 *   R   → 相关题累计答对 2 次
 *   SR  → 累计答对 3 次且正确率 ≥80%
 *   SSR → 章节通关（≥85%）
 */
export const RARITY_RULE: Record<Rarity, CardUnlockRule> = {
  N: { type: 'correctCount', threshold: 1 },
  R: { type: 'correctCount', threshold: 2 },
  SR: { type: 'accuracy', minCorrectCount: 3, minAccuracy: 0.8 },
  SSR: { type: 'chapterClear', minClearRate: HIGH_CLEAR_RATE },
};

export function rarityRuleOf(rarity: Rarity): CardUnlockRule {
  return { ...RARITY_RULE[rarity] };
}

/* ---------- 关联题聚合 ---------- */

export interface LinkedStats {
  /** 关联题中**存在于答题记录**的题数（缺失题已跳过） */
  linked: number;
  /** 关联题累计答对次数 */
  correctCount: number;
  /** 关联题累计作答次数 */
  attempts: number;
  /** firstCorrect 正确率（0~1） */
  accuracy: number;
}

/**
 * 聚合一张卡所有关联题的作答记录。
 * 缺失容错：linkedQuestions 里题库中不存在的 id、或从未作答的题，一律跳过。
 */
export function linkedStats(
  linkedQuestions: string[],
  answers: Map<string, AnsweredEntry>,
): LinkedStats {
  let linked = 0;
  let correctCount = 0;
  let attempts = 0;
  let firstCorrectCount = 0;

  for (const id of linkedQuestions) {
    const entry = answers.get(id);
    if (!entry || entry.attempts <= 0) continue; // 找不到 / 没做过 → 跳过
    linked += 1;
    attempts += entry.attempts;
    correctCount += entry.correctCount;
    if (entry.firstCorrect) firstCorrectCount += 1;
  }

  return {
    linked,
    correctCount,
    attempts,
    accuracy: linked > 0 ? firstCorrectCount / linked : 0,
  };
}

/** 由全局答题记录构建 Map（progress 聚合后的产物） */
export function answersMapFromRecords(
  records: Record<string, AnsweredEntry>,
): Map<string, AnsweredEntry> {
  return new Map(Object.entries(records));
}

/* ---------- 章节通关键 ---------- */

/**
 * chapterCleared 的键约定：
 *   0.80 通关 → 直接用 chapterId
 *   ≥0.85 通关 → `${chapterId}#85`（SSR 用）
 * 调用方（stats / session）在计算通关时应同时写入两个键。
 */
export function chapterClearKey(chapterId: string, rate: number = 0.8): string {
  return rate >= HIGH_CLEAR_RATE ? `${chapterId}#85` : chapterId;
}

/* ---------- 点亮判定 ---------- */

/**
 * 判定一张卡是否达成解锁条件。
 * @param card 卡片
 * @param answers 全局答题记录（questionId → AnsweredEntry）
 * @param chapterCleared 章节通关标记（键见 chapterClearKey）
 * @returns true = 可点亮
 *
 * 成就卡（source=achievement）不走本函数，由 achievement.grantedCardIds 直接赠送。
 */
export function evaluateUnlock(
  card: Card,
  answers: Map<string, AnsweredEntry>,
  chapterCleared: Record<string, boolean>,
): boolean {
  const rule = card.unlockRule;
  if (!rule) return false;
  if (card.source === 'achievement' || rule.type === 'achievement') return false;

  if (rule.type === 'chapterClear') {
    const needHigh = (rule.minClearRate ?? 0.8) >= HIGH_CLEAR_RATE;
    if (!rule.chapterId) {
      // 未指定章节：任一章节达成该标准即可
      return Object.keys(chapterCleared).some((k) =>
        needHigh
          ? k.endsWith('#85') && chapterCleared[k]
          : !k.endsWith('#85') && chapterCleared[k],
      );
    }
    return chapterCleared[chapterClearKey(rule.chapterId, rule.minClearRate ?? 0.8)] === true;
  }

  const stats = linkedStats(card.linkedQuestions ?? [], answers);

  /*
   * 换题库容错：关联题号在新的 1 万题题库里可能全部失效，
   * 此时不能把卡永久锁死 —— 只要该卡所属章节已通关，仍然点亮。
   */
  if (stats.linked === 0) {
    const fallbackKey = chapterClearKey(chapterIdOf(card.subject, card.chapter), 0.8);
    if (chapterCleared[fallbackKey] === true) return true;
  }

  if (rule.type === 'correctCount') {
    return stats.correctCount >= (rule.threshold ?? 1);
  }

  if (rule.type === 'accuracy') {
    const needCorrect = rule.minCorrectCount ?? 3;
    const needAcc = rule.minAccuracy ?? 0.8;
    // 正确率分母为「有记录的关联题」，无记录直接不满足
    return stats.linked > 0 && stats.correctCount >= needCorrect && stats.accuracy >= needAcc;
  }

  return false;
}

/** 批量判定，返回本次可点亮的 cardId（顺序与入参一致） */
export function evaluateUnlockAll(
  cards: Card[],
  answers: Map<string, AnsweredEntry>,
  chapterCleared: Record<string, boolean>,
): string[] {
  return cards
    .filter((c) => c.source === 'question')
    .filter((c) => evaluateUnlock(c, answers, chapterCleared))
    .map((c) => c.cardId);
}

/* ---------- 图鉴进度 / 筛选 ---------- */

function stateMap(states: CardState[]): Map<string, CardState> {
  return new Map(states.map((s) => [s.cardId, s]));
}

export function isLit(states: Map<string, CardState>, cardId: string): boolean {
  return states.get(cardId)?.unlocked === true;
}

export interface CodexProgress {
  lit: number;
  /** 分母：只算 source=question */
  total: number;
  /** 0~1 */
  pct: number;
}

/**
 * 图鉴进度：分母只算常规卡（180），成就卡不计入。
 * @param subject 传入 pharm / path 时只统计该科目
 */
export function codexProgress(
  cards: Card[],
  states: CardState[],
  subject?: CardSubjectKey,
): CodexProgress {
  const map = stateMap(states);
  const pool = cards.filter(
    (c) => c.source === 'question' && (!subject || subjectKeyOf(c.subject) === subject),
  );
  const lit = pool.filter((c) => isLit(map, c.cardId)).length;
  return { lit, total: pool.length, pct: pool.length > 0 ? lit / pool.length : 0 };
}

export type CodexStatus = 'all' | 'lit' | 'unlit' | 'collected';
export type CodexSource = CardSource | 'all';

export interface CodexFilter {
  /** 'pharm' / 'path'，或具体科目名；'all' 或不传 = 全部 */
  subject?: CardSubjectKey | string;
  rarity?: Rarity | 'all';
  source?: CodexSource;
  status?: CodexStatus;
  keyword?: string;
}

/**
 * 图鉴筛选（多维度同时生效，默认全部）。
 * 不改变卡片顺序，保证网格布局稳定。
 */
export function pickPool(cards: Card[], states: CardState[], filter: CodexFilter = {}): Card[] {
  const map = stateMap(states);

  return cards.filter((card) => {
    if (filter.subject && filter.subject !== 'all') {
      const matchSubject =
        card.subject === filter.subject || subjectKeyOf(card.subject) === filter.subject;
      if (!matchSubject) return false;
    }
    if (filter.rarity && filter.rarity !== 'all' && card.rarity !== filter.rarity) return false;
    if (filter.source && filter.source !== 'all' && card.source !== filter.source) return false;

    const state = map.get(card.cardId);
    switch (filter.status ?? 'all') {
      case 'lit':
        if (!state?.unlocked) return false;
        break;
      case 'unlit':
        if (state?.unlocked) return false;
        break;
      case 'collected':
        if (!state?.collected) return false;
        break;
      default:
        break;
    }

    if (filter.keyword) {
      const kw = filter.keyword.trim();
      if (kw && !card.name.includes(kw)) return false;
    }
    return true;
  });
}

/** 未点亮卡片的提示文案 */
export const UNLIT_HINT = '答对相关题目即可点亮';

/** 收藏位上限（主页展示 1~3 张） */
export const MAX_COLLECT_SHOWCASE = 3;

/** 取收藏卡片（按 collectedAt 倒序，最多 3 张） */
export function collectedCards(cards: Card[], states: CardState[]): Card[] {
  const map = stateMap(states);
  return cards
    .filter((c) => map.get(c.cardId)?.collected && map.get(c.cardId)?.unlocked)
    .sort((a, b) => (map.get(b.cardId)?.collectedAt ?? 0) - (map.get(a.cardId)?.collectedAt ?? 0))
    .slice(0, MAX_COLLECT_SHOWCASE);
}

/* ---------- 卡片数据加载 ---------- */

/** 模块级缓存：cards.json 只解析一次 */
let cachedCards: Card[] | null = null;

/**
 * 加载卡片定义（模块级缓存，readonly）。
 * 卡片的 linkedQuestions 一律以题库真实 id 为准；找不到的题会被 linkedStats 跳过。
 */
export function loadCardBank(): Card[] {
  if (!cachedCards) cachedCards = cardsFile as unknown as Card[];
  return cachedCards;
}

/** 缓存失效（数据热更 / 测试用） */
export function resetCardBankCache(): void {
  cachedCards = null;
}

/* ---------- 全局章节通关键 ---------- */

/**
 * 从全部章节进度聚合出 chapterCleared 标记（键约定见 chapterClearKey）。
 * 通关口径复用 stats.chapterStats，不在 UI 里重算。
 * @param progresses listProgress() 的结果
 * @param bank      loadQuestionBank() 的结果
 */
export function collectChapterCleared(
  progresses: ProgressRecord[],
  bank: QuestionBank,
): Record<string, boolean> {
  const flags: Record<string, boolean> = {};
  const byChapterId = new Map(progresses.map((p) => [p.chapterId, p]));

  for (const meta of bank.chapters) {
    const stat = chapterStats(
      meta.chapterId,
      byChapterId.get(meta.chapterId),
      bank.byChapter.get(meta.chapterId) ?? [],
    );
    if (!stat.cleared) continue;
    flags[meta.chapterId] = true;
    if (stat.accuracy >= HIGH_CLEAR_RATE) {
      flags[chapterClearKey(meta.chapterId, HIGH_CLEAR_RATE)] = true;
    }
  }
  return flags;
}
