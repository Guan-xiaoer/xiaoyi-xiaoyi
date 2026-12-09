/* ============================================================
 * 全局类型唯一真源
 * 约定：所有持久化结构、所有跨模块数据结构都必须在此声明；
 *      lib 层只允许 import type，不得反向依赖 UI。
 * ============================================================ */

/* ---------- 题目 ---------- */

/** 难度：易 / 中 / 难 */
export type Difficulty = 'easy' | 'medium' | 'hard';

/** 题型：单选 / 判断（严格按题库样例） */
export type QuestionType = 'choice' | 'judge';

export interface Question {
  id: string;
  subject: string;
  /** 章节名，含章号前缀，如 "第1章 绪论"（不含科目） */
  chapter: string;
  type: QuestionType;
  difficulty: Difficulty;
  stem: string;
  options: string[];
  /** 正确选项下标（判断题：0=正确，1=错误） */
  answer: number[];
  explain: string;
}

/* ---------- 答题进度 ---------- */

/** 顺序 / 随机（只影响 order 的生成方式） */
export type QuizOrderMode = 'sequential' | 'random';

/** 做题 / 背题（背题是独立数据通道：0 经验、0 金币、不判定） */
export type QuizAnswerMode = 'practice' | 'study';

/** 按题型筛选：全部 / 单选 / 多选 / 判断 */
export type QuizQuestionMode = 'all' | 'single' | 'multiple' | 'judge';

/**
 * 单题作答记录（key = questionId）。
 * 正确率 / 通关 / 卡片点亮一律用 firstCorrect；
 * 已掌握用 consecutiveCorrect（连续答对 2 次），答错只清零连续数、不清累计数。
 */
export interface AnsweredEntry {
  /** 累计作答次数 */
  attempts: number;
  /** 累计答对次数（答错不清零） */
  correctCount: number;
  /** 连续答对次数（答错置 0） —— 已掌握判定用 */
  consecutiveCorrect: number;
  /** 最近一次作答是否正确 */
  lastCorrect: boolean;
  /** 首次作答是否正确 —— 正确率 / 通关 / 卡片点亮计数的唯一基准 */
  firstCorrect: boolean;
  /** 最近一次作答时间 */
  ts: number;
}

export interface ProgressRecord {
  chapterId: string;
  mode: QuizOrderMode;
  /**
   * 顺序=自然序；随机=洗一次后固定保存（只在切换模式 / 重新开始 时重洗）。
   * 元素为题目 id —— 重洗 order 不会错位，无需任何迁移函数。
   */
  order: string[];
  /** 当前题在 order 数组中的下标（语义不变） */
  cursor: number;
  /** key = questionId */
  answered: Record<string, AnsweredEntry>;
  /** 背题模式浏览过的题目 id */
  viewed: string[];
  wrongIds: string[];
  updatedAt: number;
  /** 章节通关奖励（+200）是否已发放 —— 每章只发一次 */
  chapterRewarded?: boolean;
}

/* ---------- 知识卡片 ---------- */

export type CardSource = 'question' | 'achievement';
export type Rarity = 'N' | 'R' | 'SR' | 'SSR';
export type CardSubjectKey = 'pharm' | 'path' | 'physio';

export interface CardUnlockRule {
  /** correctCount：相关题累计答对 N 次；accuracy：答对数 + 正确率双条件 */
  type: 'correctCount' | 'accuracy' | 'chapterClear' | 'achievement';
  /** correctCount 用：累计答对次数门槛 */
  threshold?: number;
  /** accuracy 用：关联题累计答对总数门槛 */
  minCorrectCount?: number;
  /** accuracy 用：正确率门槛（0~1，firstCorrect 基准） */
  minAccuracy?: number;
  /** chapterClear 用：要求通关的章节 */
  chapterId?: string;
  /** chapterClear 用：通关正确率门槛（0~1） */
  minClearRate?: number;
  /** achievement 用 */
  achievementId?: string;
}

export interface CardBack {
  /** 1-3 条，按题库原文断句，每条尽量 ≤24 字 */
  keyPoints: string[];
  mnemonic: string;
}

export interface Card {
  cardId: string;
  source: CardSource;
  subject: string;
  chapter: string;
  rarity: Rarity;
  name: string;
  illustration: string;
  accentColor: string;
  back: CardBack;
  linkedQuestions: string[];
  unlockRule: CardUnlockRule;
  /** source=achievement 时必填，指向成就 id */
  unlockAchievement?: string;
}

export interface CardState {
  cardId: string;
  unlocked: boolean;
  unlockedAt?: number;
  collected: boolean;
  collectedAt?: number;
}

export type CodexLitFilter = 'all' | 'lit' | 'unlit' | 'collected';
export type CodexSourceFilter = 'all' | 'question' | 'achievement';

/* ---------- 装备 ---------- */

export type GearCategory = 'diagnostic' | 'surgical' | 'protection' | 'badge' | 'study';

export interface GearItem {
  gearId: string;
  name: string;
  category: GearCategory;
  price: number;
  /** 小数表示，如 0.2 = +20% */
  bonus: number;
  /** 解锁等级 */
  unlockLv: number;
  desc?: string;
  icon?: string;
}

export interface GearState {
  gearId: string;
  owned: boolean;
  /** 是否穿戴中：只有 owned && equipped 才计入加成与立绘 */
  equipped: boolean;
  ownedAt: number;
}

/* ---------- 玩家 / 每日 ---------- */

export interface Profile {
  id: 'main';
  /** 累计总经验（内部保留小数，显示时取整） */
  exp: number;
  coins: number;
  createdAt: number;
  updatedAt: number;
}

export interface DailyStat {
  /** YYYY-MM-DD（本地时区） */
  date: string;
  /** 当天做题模式的作答题数（软上限按此判定） */
  answered: number;
  correct: number;
  expGained: number;
  coinsGained: number;
  /** 当天背题浏览题数 */
  viewed: number;
  checkIn: boolean;
  /** 每日首点小人（每日上限 1 次） */
  petTapped: boolean;
  /** 每日翻卡是否已用 */
  drawUsed: boolean;
  /** 当天是否通关过章节（用于成就判定） */
  chapterCleared?: number;
}

/** 会话汇总（只存汇总，经验/金币已在 commitAnswer 逐题入账） */
export interface SessionRecord {
  id: string;
  chapterId: string;
  mode: QuizAnswerMode;
  startAt: number;
  endAt: number;
  answeredCount: number;
  correctCount: number;
  expGained: number;
  coinsGained: number;
}

export interface WrongEntry {
  questionId: string;
  chapterId: string;
  count: number;
  lastAt: number;
  /** 复习答对后置 true，仍保留在错题本里可再刷 */
  resolved: boolean;
}

export interface DailyDrawRecord {
  date: string;
  cardId: string;
  coins: number;
  ts: number;
}

/* ---------- 成就 ---------- */

export interface AchievementDef {
  achievementId: string;
  name: string;
  desc: string;
  /** 阈值型条件，按 type 解释 */
  condition: {
    type:
      | 'totalAnswered'
      | 'subjectAnswered'
      | 'subjectAccuracy'
      | 'chapterCleared'
      | 'subjectAllChapters'
      | 'streak'
      | 'litCards'
      | 'coins'
      | 'level';
    value: number;
    subject?: string;
  };
  /** 完成后赠送的成就卡 cardId 列表 */
  rewardCardIds: string[];
}

export interface AchievementState {
  achievementId: string;
  unlocked: boolean;
  unlockedAt?: number;
}

/* ---------- 设置 ---------- */

export interface Settings {
  id: 'main';
  /** 快速模式全局默认 */
  quickModeDefault: boolean;
  /** 小人悬浮层显示 */
  petVisible: boolean;
  petCollapsed: boolean;
  /** 悬浮层位置（IndexedDB 持久化） */
  petPosition: { x: number; y: number } | null;
  codexTab: CardSubjectKey;
}

/* ---------- 统计 / 属性 ---------- */

export interface ChapterStat {
  chapterId: string;
  total: number;
  /** 已做过至少一次的题目数 */
  answered: number;
  /** 首次作答即正确的题目数 */
  correct: number;
  /** correct / answered（首次作答基准） */
  accuracy: number;
  /** 全章题目都做过至少一次 */
  allDone: boolean;
  /** 通关所需最少题量（30% 覆盖，向上取整，至少 1 题） */
  required: number;
  /** 已做够 30% 且正确率 ≥ 80% */
  cleared: boolean;
}

export interface SubjectStat {
  subject: string;
  subjectKey: CardSubjectKey;
  total: number;
  answered: number;
  correct: number;
  accuracy: number;
}

export interface Attributes {
  knowledge: number;
  clinical: number;
  research: number;
}

export interface TodaySummary {
  answered: number;
  correct: number;
  accuracy: number;
  expGained: number;
  coinsGained: number;
  viewed: number;
  checkedIn: boolean;
}

/* ---------- 等级 ---------- */

export interface LevelDef {
  level: number;
  title: string;
  requiredExp: number;
}

export interface LevelInfo {
  level: number;
  title: string;
  isEndless: boolean;
  /** 本级所需经验 */
  requiredExp: number;
  /** 本级内已获得经验 */
  expInLevel: number;
  /** expInLevel / requiredExp，0~1 */
  ratio: number;
  /** 0~5 */
  stars: number;
  /** 每星所需经验（requiredExp * 0.2） */
  starSize: number;
  /** 本级累计起点 */
  cumStart: number;
  /** 升到下一级所需的累计经验 */
  nextLevelExp: number;
  totalExp: number;
}

/* ---------- 备份 ---------- */

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: number;
  tables: Record<string, unknown[]>;
}
