/* ============================================================
 * lib/stats.ts —— 统计口径与属性换算（纯函数，无副作用、无 React、无 IO）
 *
 * 唯一口径：
 *   正确率 = 首次作答正确（firstCorrect）/ 已作答题目数
 *   通关   = 全章题目都做过至少一次 且 正确率 ≥ 80%
 *   属性   = 各科做题量经饱和曲线映射到 0~100（曲线参数在此表内，可调）
 * ============================================================ */

import type {
  Attributes,
  ChapterStat,
  DailyStat,
  ProgressRecord,
  Question,
  SubjectStat,
  TodaySummary,
} from '../types';
import type { CardSubjectKey } from '../types';
import { chapterIdOf } from './questions';

/* ---------- 常量 ---------- */

/** 章节通关正确率门槛 */
export const CHAPTER_CLEAR_RATE = 0.8;

/** 章节通关所需覆盖率（1 万题分章后每章上千题，全做不现实） */
export const CHAPTER_CLEAR_COVERAGE = 0.3;

/** 科目 → 归类（临床 / 基础） */
const CLINICAL_SUBJECTS = new Set([
  '内科学',
  '外科学',
  '妇产科学',
  '儿科学',
  '诊断学',
  '神经病学',
  '精神病学',
  '眼科学',
  '耳鼻咽喉科学',
  '皮肤性病学',
  '急诊医学',
  '传染病学',
  '全科医学',
]);

/** 属性换算曲线：值 = 100 × (1 - e^(-n / k))，n 为该维度累计做题数 */
export const ATTR_CURVE = {
  knowledge: { k: 400, label: '知识' },
  clinical: { k: 240, label: '临床' },
  research: { k: 180, label: '科研' },
} as const;

/* ---------- 科目归类 ---------- */

export function classifySubject(subject: string): 'clinical' | 'basic' {
  return CLINICAL_SUBJECTS.has(subject) ? 'clinical' : 'basic';
}

/** 科目 → 图鉴 Tab key（仅「药理学」进 pharm） */
export function subjectKeyOf(subject: string): CardSubjectKey {
  if (subject === '药理学') return 'pharm';
  if (subject === '病理生理学') return 'physio';
  return 'path';
}

/* ---------- 章节统计 ---------- */

/**
 * 章节统计
 * 通关口径：已做 ≥ 本章 30% 且首次作答正确率 ≥ 80%。
 * 计数直接遍历 progress.answered 的 key（progress 按章分表），不再扫全章题目。
 * @param chapterId 章节 id（派生值，见 questions.chapterIdOf）
 * @param progress 该章进度记录（可为空 = 一题没做）
 * @param questions 该章题目（用于总数）
 */
export function chapterStats(
  chapterId: string,
  progress: ProgressRecord | undefined,
  questions: Question[],
): ChapterStat {
  const total = questions.length;
  const required = total > 0 ? Math.max(1, Math.ceil(total * CHAPTER_CLEAR_COVERAGE)) : 0;

  let answered = 0;
  let correct = 0;

  if (progress) {
    const answeredKeys = Object.keys(progress.answered);
    for (const qid of answeredKeys) {
      const entry = progress.answered[qid];
      if (!entry || entry.attempts <= 0) continue;
      answered += 1;
      if (entry.firstCorrect) correct += 1;
    }
    // 换题库后旧题号可能残留，避免出现「已做 > 总数」
    if (answered > total) answered = total;
    if (correct > answered) correct = answered;
  }

  const accuracy = answered > 0 ? correct / answered : 0;
  const allDone = total > 0 && answered >= total;
  const cleared = total > 0 && answered >= required && accuracy >= CHAPTER_CLEAR_RATE;

  return { chapterId, total, answered, correct, accuracy, allDone, required, cleared };
}

/** 进度条文案：已做 X/Y · 正确率 Z%（通关目标 T 题） */
export function formatChapterLine(s: ChapterStat): string {
  const pct = Math.round(s.accuracy * 100);
  return `已做 ${s.answered}/${s.total} · 正确率 ${pct}% · 通关需 ${s.required} 题`;
}

/* ---------- 科目统计 ---------- */

/**
 * 各科统计
 * @param questions 全题库
 * @param progresses 该科目涉及的所有章节进度
 */
export function subjectStats(
  questions: Question[],
  progresses: ProgressRecord[],
): SubjectStat[] {
  const byChapter = new Map(progresses.map((p) => [p.chapterId, p]));
  const acc = new Map<string, SubjectStat>();

  for (const q of questions) {
    let row = acc.get(q.subject);
    if (!row) {
      row = {
        subject: q.subject,
        subjectKey: subjectKeyOf(q.subject),
        total: 0,
        answered: 0,
        correct: 0,
        accuracy: 0,
      };
      acc.set(q.subject, row);
    }

    row.total += 1;

    const prog = byChapter.get(chapterIdOf(q.subject, q.chapter));
    const entry = prog?.answered[q.id];
    if (entry && entry.attempts > 0) {
      row.answered += 1;
      if (entry.firstCorrect) row.correct += 1;
    }
  }

  const rows = [...acc.values()].map((r) => ({
    ...r,
    accuracy: r.answered > 0 ? r.correct / r.answered : 0,
  }));

  return rows.sort((a, b) => b.total - a.total);
}

/* ---------- 属性换算 ---------- */

function saturate(n: number, k: number): number {
  if (n <= 0) return 0;
  return Math.round(100 * (1 - Math.exp(-n / k)));
}

/**
 * 属性：知识 / 临床 / 科研
 *   知识 = 全科做题量
 *   临床 = 临床科目做题量
 *   科研 = 基础科目做题量
 */
export function attributesFrom(stats: SubjectStat[]): Attributes {
  let knowledgeCount = 0;
  let clinicalCount = 0;
  let researchCount = 0;

  for (const s of stats) {
    knowledgeCount += s.answered;
    if (classifySubject(s.subject) === 'clinical') clinicalCount += s.answered;
    else researchCount += s.answered;
  }

  return {
    knowledge: saturate(knowledgeCount, ATTR_CURVE.knowledge.k),
    clinical: saturate(clinicalCount, ATTR_CURVE.clinical.k),
    research: saturate(researchCount, ATTR_CURVE.research.k),
  };
}

/* ---------- 日期 / 打卡 ---------- */

/** 本地时区 YYYY-MM-DD */
export function toDateKey(input: Date | number = new Date()): string {
  const d = typeof input === 'number' ? new Date(input) : input;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 日期键偏移（-1 = 昨天） */
export function shiftDateKey(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + delta);
  return toDateKey(date);
}

/**
 * 连续打卡：当前连胜（今天或昨天为止）+ 历史最长
 */
export function streakOf(
  daily: DailyStat[],
  today: string = toDateKey(),
): { current: number; best: number } {
  const checked = new Set(daily.filter((d) => d.checkIn).map((d) => d.date));

  // 当前
  let current = 0;
  let cursor = checked.has(today) ? today : shiftDateKey(today, -1);
  while (checked.has(cursor)) {
    current += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  // 历史最长
  const keys = [...checked].sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const k of keys) {
    run = prev && shiftDateKey(prev, 1) === k ? run + 1 : 1;
    if (run > best) best = run;
    prev = k;
  }

  return { current, best };
}

/** 今日数据摘要 */
export function todaySummary(stat: DailyStat | undefined): TodaySummary {
  if (!stat) {
    return {
      answered: 0,
      correct: 0,
      accuracy: 0,
      expGained: 0,
      coinsGained: 0,
      viewed: 0,
      checkedIn: false,
    };
  }
  return {
    answered: stat.answered,
    correct: stat.correct,
    accuracy: stat.answered > 0 ? stat.correct / stat.answered : 0,
    expGained: stat.expGained,
    coinsGained: stat.coinsGained,
    viewed: stat.viewed,
    checkedIn: stat.checkIn,
  };
}

/** 总正确率（首次作答基准） */
export function overallAccuracy(questions: Question[], progresses: ProgressRecord[]): number {
  const byChapter = new Map(progresses.map((p) => [p.chapterId, p]));
  let answered = 0;
  let correct = 0;
  for (const q of questions) {
    const entry = byChapter.get(chapterIdOf(q.subject, q.chapter))?.answered[q.id];
    if (!entry || entry.attempts <= 0) continue;
    answered += 1;
    if (entry.firstCorrect) correct += 1;
  }
  return answered > 0 ? correct / answered : 0;
}
