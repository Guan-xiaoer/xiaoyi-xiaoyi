/* ============================================================
 * lib/questions.ts —— 题库索引 / 出题顺序 / 错题复习集（纯函数）
 *
 * 题库字段严格按 questions.json 样例解析，不加字段、不改字段名：
 *   id / subject / chapter / type / difficulty / stem / options / answer / explain
 * 章节路由 key（chapterId）由 subject + chapter 派生，不写进题目数据。
 * ============================================================ */

import type {
  ProgressRecord,
  Question,
  QuizOrderMode,
  QuizQuestionMode,
} from '../types';

/** 虚拟复习章节 id */
export const REVIEW_CHAPTER_ID = '__review__';

/* ---------- 章节 id 派生 ---------- */

/**
 * 由科目 + 章节名派生稳定 chapterId。
 * 形如 `ch:病理生理学:第2章 疾病概论`；路由跳转时需 encodeURIComponent，取参时 decode。
 */
export function chapterIdOf(subject: string, chapter: string): string {
  return `ch:${subject}:${chapter}`;
}

/** 反解 chapterId；__review__ 返回 null */
export function parseChapterId(chapterId: string): { subject: string; chapter: string } | null {
  if (chapterId === REVIEW_CHAPTER_ID) return null;
  const parts = chapterId.split(':');
  if (parts.length < 3 || parts[0] !== 'ch') return null;
  return { subject: parts[1], chapter: parts.slice(2).join(':') };
}

/* ---------- 题库结构 ---------- */

export interface ChapterMeta {
  chapterId: string;
  subject: string;
  chapter: string;
  total: number;
}

export interface QuestionBank {
  questions: Question[];
  /** questionId → Question */
  byId: Map<string, Question>;
  /** chapterId → 该章题目（题库原序） */
  byChapter: Map<string, Question[]>;
  chapters: ChapterMeta[];
}

/** 模块级缓存（同一进程只解析一次） */
let cachedBank: QuestionBank | null = null;

/** 并发去重：同时多次调用只发一个请求 */
let loading: Promise<QuestionBank> | null = null;

/** 题库 JSON 的运行时地址：public/data/questions.json → /data/questions.json */
export const QUESTION_DATA_URL = `${import.meta.env.BASE_URL}data/questions.json`;

/** 模块级缓存失效（仅数据热更 / 测试用） */
export function resetQuestionBankCache(): void {
  cachedBank = null;
  loading = null;
}

/** 已加载的题库；未加载完成返回 null（渲染期同步查题用） */
export function getLoadedQuestionBank(): QuestionBank | null {
  return cachedBank;
}

function buildBank(raw: Question[]): QuestionBank {
  const questions = raw.slice();
  const byId = new Map<string, Question>();
  const byChapter = new Map<string, Question[]>();
  const chapters: ChapterMeta[] = [];

  for (const q of questions) {
    byId.set(q.id, q);

    const chapterId = chapterIdOf(q.subject, q.chapter);
    let list = byChapter.get(chapterId);
    if (!list) {
      list = [];
      byChapter.set(chapterId, list);
      chapters.push({ chapterId, subject: q.subject, chapter: q.chapter, total: 0 });
    }
    list.push(q);
  }

  for (const meta of chapters) {
    meta.total = byChapter.get(meta.chapterId)?.length ?? 0;
  }

  // 章节目录按「科目首次出现顺序 + 章号」排序：
  // 题库重排/补录后，章节目录不会随数据顺序跳动。
  const subjectOrder = new Map<string, number>();
  for (const meta of chapters) {
    if (!subjectOrder.has(meta.subject)) subjectOrder.set(meta.subject, subjectOrder.size);
  }
  const chapterNo = (name: string): number => {
    const m = /第\s*(\d+)\s*章/.exec(name);
    return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
  };
  chapters.sort((a, b) => {
    const sa = subjectOrder.get(a.subject) ?? 0;
    const sb = subjectOrder.get(b.subject) ?? 0;
    if (sa !== sb) return sa - sb;
    const na = chapterNo(a.chapter);
    const nb = chapterNo(b.chapter);
    if (na !== nb) return na - nb;
    return a.chapter.localeCompare(b.chapter, 'zh');
  });

  return { questions, byId, byChapter, chapters };
}

/**
 * 异步加载题库（fetch + 内存缓存 + 并发去重）。
 * 1 万题不再打进主 bundle，首屏不会被 JSON 解析阻塞。
 */
export async function loadQuestionBank(): Promise<QuestionBank> {
  if (cachedBank) return cachedBank;
  if (loading) return loading;

  loading = (async () => {
    const res = await fetch(QUESTION_DATA_URL, { cache: 'force-cache' });
    if (!res.ok) {
      throw new Error(`题库加载失败（HTTP ${res.status}）`);
    }
    const raw = (await res.json()) as Question[];
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new Error('题库文件为空或格式不正确');
    }
    const bank = buildBank(raw);
    cachedBank = bank;
    return bank;
  })();

  try {
    return await loading;
  } finally {
    loading = null;
  }
}

/** 取某章题目（题库原序）；不存在返回空数组 */
export function chapterQuestions(bank: QuestionBank, chapterId: string): Question[] {
  return bank.byChapter.get(chapterId) ?? [];
}

/** 按 id 取题；不存在返回 undefined */
export function findQuestion(bank: QuestionBank, questionId: string): Question | undefined {
  return bank.byId.get(questionId);
}

/** 题库总题数 */
export function totalQuestions(bank: QuestionBank): number {
  return bank.questions.length;
}

/* ---------- 题型筛选 / 全库搜索 ---------- */

/** 按题型模式过滤（单选 = choice 且只有一个正确项；多选 = choice 且多个正确项） */
export function filterByQuestionMode(
  questions: Question[],
  mode: QuizQuestionMode,
): Question[] {
  switch (mode) {
    case 'single':
      return questions.filter((q) => q.type === 'choice' && q.answer.length === 1);
    case 'multiple':
      return questions.filter((q) => q.type === 'choice' && q.answer.length > 1);
    case 'judge':
      return questions.filter((q) => q.type === 'judge');
    default:
      return questions;
  }
}

/** 把任意字符串归一成合法模式 */
export function normalizeQuestionMode(raw: string | null | undefined): QuizQuestionMode {
  return raw === 'single' || raw === 'multiple' || raw === 'judge' ? raw : 'all';
}

/** 题干模糊搜索：全库匹配 stem，最多返回 limit 条 */
export function searchQuestions(
  bank: QuestionBank,
  keyword: string,
  limit = 50,
): Question[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return [];
  const out: Question[] = [];
  for (const q of bank.questions) {
    if (q.stem.toLowerCase().includes(kw)) {
      out.push(q);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/* ---------- 出题顺序 ---------- */

/** 默认随机源（纯函数保持可注入，测试可传固定种子） */
export const defaultRng: () => number = Math.random;

/**
 * 生成 order（返回题目 id 数组）。
 * sequential → 题库原序；random → 洗牌一次（结果由调用方立即落库，之后不再重洗）。
 * @param ids 本次出题的题目 id 列表（长度即题数 n）
 */
export function buildOrder(
  ids: string[],
  mode: QuizOrderMode,
  rng: () => number = defaultRng,
): string[] {
  const order = [...ids];
  if (mode === 'sequential') return order;

  // Fisher–Yates，只用注入的 rng，保证可复现
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }
  return order;
}

/* ---------- 错题复习集 ---------- */

/**
 * 按 wrongIds 生成复习集（锁定当前 id 快照，去重、过滤已不存在的题）。
 * 返回题目对象；调用方用 .map(q => q.id) 得到 order。
 */
export function buildReviewSet(bank: QuestionBank, wrongIds: string[]): Question[] {
  const seen = new Set<string>();
  const result: Question[] = [];

  for (const id of wrongIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const q = bank.byId.get(id);
    if (q) result.push(q);
  }
  return result;
}

export interface ReviewPlan {
  /** 本次应使用的 order（题目 id 数组） */
  order: string[];
  /** true = 由当前 wrongIds 重建；false = 沿用旧 order */
  rebuild: boolean;
  /** 实际可出的题目（已过滤题库中不存在的 id） */
  questions: Question[];
}

/**
 * __review__ 的 order 重建决策（唯一实现，storage 不重建）。
 * 规则：
 *   存在 progress 且 cursor < order.length → 沿用旧 order（继续上次）
 *   否则 → 按当前 wrongIds 重建，cursor 归 0
 */
export function resolveReviewPlan(
  bank: QuestionBank,
  progress: ProgressRecord | undefined,
  wrongIds: string[],
): ReviewPlan {
  const canResume =
    !!progress && progress.order.length > 0 && progress.cursor < progress.order.length;

  if (canResume) {
    const questions = progress!.order
      .map((id) => bank.byId.get(id))
      .filter((q): q is Question => q !== undefined);
    return { order: [...progress!.order], rebuild: false, questions };
  }

  const questions = buildReviewSet(bank, wrongIds);
  return { order: questions.map((q) => q.id), rebuild: true, questions };
}
