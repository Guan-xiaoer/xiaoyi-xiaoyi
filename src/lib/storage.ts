/* ============================================================
 * lib/storage.ts —— 唯一持久化出口（Dexie / IndexedDB）
 *
 * 约束：
 *   1. 全部接口 async，返回 Promise（后期换 Capacitor SQLite 只改本文件）
 *   2. UI / 组件不得直接读写 localStorage 或 IndexedDB
 *   3. 本文件只做「读写 + 事务」，不做业务计算
 *   4. 11 张表，主键与索引全部显式声明，无隐式主键
 * ============================================================ */

import Dexie, { type Table } from 'dexie';
import { COIN_RULES } from './exp';
import { levelFromExp } from './level';
import { getGearDef, type BuyFailReason } from './gear';
import cardBank from '../data/cards.json';
import { toDateKey } from './stats';
import type {
  AchievementState,
  AnsweredEntry,
  BackupPayload,
  CardState,
  DailyDrawRecord,
  DailyStat,
  GearState,
  ProgressRecord,
  Profile,
  QuizOrderMode,
  SessionRecord,
  Settings,
  WrongEntry,
} from '../types';

/* ============================================================
 * 1. Schema
 * ============================================================ */

/** 当前数据结构版本；importAll 严格比对 */
export const SCHEMA_VERSION = 1;

/** meta 表行结构 */
export interface MetaRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

class MedPetDB extends Dexie {
  /** 章节进度，主键 chapterId */
  progress!: Table<ProgressRecord, string>;
  /** 卡片状态，主键 cardId */
  cardState!: Table<CardState, string>;
  /** 玩家档案，主键 id（固定 'main'） */
  profile!: Table<Profile, string>;
  /** 每日统计，主键 date（YYYY-MM-DD） */
  dailyStat!: Table<DailyStat, string>;
  /** 装备拥有状态，主键 gearId */
  gearState!: Table<GearState, string>;
  /** 设置，主键 id（固定 'main'） */
  settings!: Table<Settings, string>;
  /** 成就，主键 achievementId */
  achievement!: Table<AchievementState, string>;
  /** 答题会话，主键 id；索引 chapterId / endAt */
  session!: Table<SessionRecord, string>;
  /** 错题，主键 questionId；索引 chapterId / lastAt / resolved */
  wrong!: Table<WrongEntry, string>;
  /** 每日翻卡，主键 date */
  dailyDraw!: Table<DailyDrawRecord, string>;
  /** 元信息，主键 key */
  meta!: Table<MetaRow, string>;

  constructor() {
    super('medpet');

    this.version(SCHEMA_VERSION).stores({
      // & = 主键；其余为索引
      progress: '&chapterId, updatedAt',
      cardState: '&cardId, unlocked',
      profile: '&id',
      dailyStat: '&date',
      gearState: '&gearId',
      settings: '&id',
      achievement: '&achievementId, unlocked',
      session: '&id, chapterId, endAt',
      wrong: '&questionId, chapterId, lastAt, resolved',
      dailyDraw: '&date',
      meta: '&key, updatedAt',
    });
  }
}

const db = new MedPetDB();

/** 全部表与导出键的映射（exportAll / importAll 共用） */
const TABLE_MAP: Array<[string, Table<unknown, string>]> = [
  ['progress', db.progress as unknown as Table<unknown, string>],
  ['cardState', db.cardState as unknown as Table<unknown, string>],
  ['profile', db.profile as unknown as Table<unknown, string>],
  ['dailyStat', db.dailyStat as unknown as Table<unknown, string>],
  ['gearState', db.gearState as unknown as Table<unknown, string>],
  ['settings', db.settings as unknown as Table<unknown, string>],
  ['achievement', db.achievement as unknown as Table<unknown, string>],
  ['session', db.session as unknown as Table<unknown, string>],
  ['wrong', db.wrong as unknown as Table<unknown, string>],
  ['dailyDraw', db.dailyDraw as unknown as Table<unknown, string>],
  ['meta', db.meta as unknown as Table<unknown, string>],
];

/** 11 张表清单（事务用数组形式传入，避免 Dexie 变参重载上限） */
const ALL_TABLES = TABLE_MAP.map(([, table]) => table);

/* ============================================================
 * 2. 默认值与错误
 * ============================================================ */

export class StorageError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
  }
}

function defaultProfile(): Profile {
  const now = Date.now();
  return { id: 'main', exp: 0, coins: 0, createdAt: now, updatedAt: now };
}

function defaultSettings(): Settings {
  return {
    id: 'main',
    quickModeDefault: false,
    petVisible: true,
    petCollapsed: false,
    petPosition: null,
    codexTab: 'pharm',
  };
}

function defaultDaily(date: string): DailyStat {
  return {
    date,
    answered: 0,
    correct: 0,
    expGained: 0,
    coinsGained: 0,
    viewed: 0,
    checkIn: false,
    petTapped: false,
    drawUsed: false,
    chapterCleared: 0,
  };
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/* ============================================================
 * 3. 初始化 / meta
 * ============================================================ */

/**
 * 打开数据库并补齐默认数据（profile / settings / meta.schemaVersion）。
 * 副作用：可能写入三张表；事务内执行。
 */
export async function initStorage(): Promise<void> {
  await db.open();

  await db.transaction(
    'rw',
    db.profile,
    db.settings,
    db.meta,
    db.cardState,
    db.gearState,
    async () => {
    if (!(await db.profile.get('main'))) {
      await db.profile.put(defaultProfile());
    }
    if (!(await db.settings.get('main'))) {
      await db.settings.put(defaultSettings());
    }
    const versionRow = await db.meta.get('schemaVersion');
    if (!versionRow) {
      await db.meta.put({ key: 'schemaVersion', value: SCHEMA_VERSION, updatedAt: Date.now() });
    }

    /*
     * 装备穿戴字段迁移：老存档只有 owned，没有 equipped。
     * 旧逻辑是「拥有即自动穿」，升级时一次性补成 equipped=true，保持原视觉不变。
     * 新购买 / toggle 之后由用户自己控制。
     */
    const gearRows = await db.gearState.toArray();
    for (const row of gearRows) {
      if (typeof row.equipped !== 'boolean') {
        await db.gearState.put({ ...row, equipped: row.owned === true });
      }
    }

    /*
     * 知识卡同步（换卡片库时自动生效）：
     *   只清掉 cards.json 里已不存在的旧卡状态，避免孤儿记录。
     *   新卡一律不写种子记录：默认未点亮，答对关联题后由答题流程点亮。
     */
    const known = new Set(cardBank.map((c) => c.cardId));
    const existing = await db.cardState.toArray();

    for (const row of existing) {
      if (!known.has(row.cardId)) await db.cardState.delete(row.cardId);
    }
  });
}

/**
 * 读取 meta。
 * @returns 值；不存在返回 undefined。副作用：无（readonly）。
 */
export async function getMeta<T = unknown>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key);
  return row ? (row.value as T) : undefined;
}

/**
 * 写入 meta。
 * 副作用：写 meta 表；事务内执行。
 */
export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value, updatedAt: Date.now() });
}

/* ============================================================
 * 4. progress 表
 *
 * 字段语义（读代码时必看）：
 *   order    —— 题目 id 数组（不是下标）。顺序=自然序；随机=洗一次后固定保存。
 *   answered —— key 为 questionId 的记录表；重洗 order 不会错位。
 *   cursor   —— 当前题在 order 数组中的下标（唯一的下标语义）。
 *   __review__ 的 order 由 lib/questions.ts 的 buildReviewSet 负责重建，
 *              本文件只读写，绝不自行重建 order。
 * ============================================================ */

/**
 * 读取某章进度。
 * 副作用：无（readonly）。
 */
export async function getProgress(chapterId: string): Promise<ProgressRecord | undefined> {
  return db.progress.get(chapterId);
}

/**
 * 读取全部章节进度（章节列表页用）。
 * 副作用：无（readonly）。
 */
export async function listProgress(): Promise<ProgressRecord[]> {
  return db.progress.toArray();
}

/**
 * 覆盖写入整条进度。
 * 副作用：写 progress 表。
 */
export async function saveProgress(record: ProgressRecord): Promise<void> {
  await db.progress.put({ ...record, updatedAt: Date.now() });
}

/**
 * 不存在则创建一条空进度（order 由调用方传入，storage 不生成）。
 * @param order 题目 id 数组
 * 副作用：可能写 progress 表；事务内执行。
 */
export async function ensureProgress(
  chapterId: string,
  mode: QuizOrderMode,
  order: string[],
): Promise<ProgressRecord> {
  return db.transaction('rw', db.progress, async () => {
    const existing = await db.progress.get(chapterId);
    if (existing) return existing;

    const record: ProgressRecord = {
      chapterId,
      mode,
      order: [...order],
      cursor: 0,
      answered: {},
      viewed: [],
      wrongIds: [],
      updatedAt: Date.now(),
      chapterRewarded: false,
    };
    await db.progress.put(record);
    return record;
  });
}

/**
 * 重置游标与 order（「切换模式」/「重新开始」唯一入口）。
 * 只改 mode / order / cursor，answered、wrongIds、正确率统计一律保留。
 * @param order 新生成的题目 id 数组
 * 副作用：写 progress 表；事务内执行。
 */
export async function resetProgressCursor(
  chapterId: string,
  mode: QuizOrderMode,
  order: string[],
): Promise<ProgressRecord> {
  return db.transaction('rw', db.progress, async () => {
    const existing = await db.progress.get(chapterId);
    if (!existing) {
      throw new StorageError('PROGRESS_NOT_FOUND', `进度不存在：${chapterId}`);
    }
    const next: ProgressRecord = {
      ...existing,
      mode,
      order: [...order],
      cursor: 0,
      updatedAt: Date.now(),
    };
    await db.progress.put(next);
    return next;
  });
}

/**
 * 「重新开始」：重置 order / cursor，**并清空 answered**。
 * 与 resetProgressCursor 的区别：
 *   - resetProgressCursor 保留 answered（用于切模式 / 换顺序，成绩不清零）；
 *   - restartProgress 清空 answered（用户主动重刷，成绩从 0 计）。
 * 保留：wrongIds（错题本是历史事实）、viewed（浏览记录）、chapterRewarded（通关奖励每章一次）。
 * 副作用：写 progress 表；事务内执行。
 */
export async function restartProgress(
  chapterId: string,
  mode: QuizOrderMode,
  order: string[],
): Promise<ProgressRecord> {
  return db.transaction('rw', db.progress, async () => {
    const existing = await db.progress.get(chapterId);
    if (!existing) {
      throw new StorageError('PROGRESS_NOT_FOUND', `进度不存在：${chapterId}`);
    }
    const next: ProgressRecord = {
      ...existing,
      mode,
      order: [...order],
      cursor: 0,
      answered: {},
      updatedAt: Date.now(),
    };
    await db.progress.put(next);
    return next;
  });
}

/**
 * 写入单题作答结果，并推进 cursor。
 *
 * 【调用契约 — 不得违反】
 * 调用方必须先取 prev 内存对象，用同一份 prev 依次调用
 * resolveAttemptKind、calcQuestionExp、applyAnswerRecord，
 * 再把 applyAnswerRecord 的返回值传入本函数。不得二次查库拿 prev。
 *
 * @param chapterId  章节 id
 * @param questionId 题目 id（answered 的 key，不是 order 下标）
 * @param entry      applyAnswerRecord 的返回值
 * @param cursor     写入后的 cursor；不传则保持原值
 * @returns 写入后的完整进度
 * 副作用：写 progress 表（answered[questionId] + cursor + updatedAt）；事务内执行。
 */
export async function patchAnswered(
  chapterId: string,
  questionId: string,
  entry: AnsweredEntry,
  cursor?: number,
): Promise<ProgressRecord> {
  return db.transaction('rw', db.progress, async () => {
    const existing = await db.progress.get(chapterId);
    if (!existing) {
      throw new StorageError('PROGRESS_NOT_FOUND', `进度不存在：${chapterId}`);
    }
    const next: ProgressRecord = {
      ...existing,
      answered: { ...existing.answered, [questionId]: entry },
      cursor: cursor ?? existing.cursor,
      updatedAt: Date.now(),
    };
    await db.progress.put(next);
    return next;
  });
}

/**
 * 背题模式：记录浏览过的题目 id（去重）。
 * 副作用：写 progress.viewed；事务内执行。
 */
export async function patchViewed(chapterId: string, questionId: string): Promise<ProgressRecord> {
  return db.transaction('rw', db.progress, async () => {
    const existing = await db.progress.get(chapterId);
    if (!existing) {
      throw new StorageError('PROGRESS_NOT_FOUND', `进度不存在：${chapterId}`);
    }
    if (existing.viewed.includes(questionId)) return existing;

    const next: ProgressRecord = {
      ...existing,
      viewed: [...existing.viewed, questionId],
      updatedAt: Date.now(),
    };
    await db.progress.put(next);
    return next;
  });
}

/**
 * 追加错题 id（去重）。
 * 副作用：写 progress.wrongIds；事务内执行。
 */
export async function pushWrongIds(chapterId: string, ids: string[]): Promise<ProgressRecord> {
  return db.transaction('rw', db.progress, async () => {
    const existing = await db.progress.get(chapterId);
    if (!existing) {
      throw new StorageError('PROGRESS_NOT_FOUND', `进度不存在：${chapterId}`);
    }
    const merged = Array.from(new Set([...existing.wrongIds, ...ids]));
    const next: ProgressRecord = { ...existing, wrongIds: merged, updatedAt: Date.now() };
    await db.progress.put(next);
    return next;
  });
}

export interface ClaimChapterResult {
  ok: boolean;
  /** 本次发放的通关奖励 */
  bonus: number;
  /** 发放后金币余额 */
  coins: number;
}

/**
 * 原子领取章节通关奖励（+200），并同步金币与当日统计。
 * 经验已在 commitAnswer 逐题入账，本函数只管章节奖励。
 * @param dateKey 统计日期
 * @returns ok=false 表示已领过
 * 副作用：写 progress.chapterRewarded / profile.coins / dailyStat；事务内执行。
 */
export async function claimChapterReward(
  chapterId: string,
  dateKey: string = toDateKey(),
): Promise<ClaimChapterResult> {
  return db.transaction('rw', db.progress, db.profile, db.dailyStat, async () => {
    const progress = await db.progress.get(chapterId);
    if (!progress) {
      throw new StorageError('PROGRESS_NOT_FOUND', `进度不存在：${chapterId}`);
    }
    const profile = (await db.profile.get('main')) ?? defaultProfile();

    if (progress.chapterRewarded) {
      return { ok: false, bonus: 0, coins: profile.coins };
    }

    const bonus = COIN_RULES.chapterClear;
    const stat = (await db.dailyStat.get(dateKey)) ?? defaultDaily(dateKey);

    const nextProfile: Profile = {
      ...profile,
      coins: profile.coins + bonus,
      updatedAt: Date.now(),
    };
    const nextStat: DailyStat = {
      ...stat,
      coinsGained: stat.coinsGained + bonus,
      chapterCleared: (stat.chapterCleared ?? 0) + 1,
    };

    await db.progress.put({ ...progress, chapterRewarded: true, updatedAt: Date.now() });
    await db.profile.put(nextProfile);
    await db.dailyStat.put(nextStat);

    return { ok: true, bonus, coins: nextProfile.coins };
  });
}

/**
 * 累加当日背题浏览数（背题不计经验，只记浏览量）。
 * 副作用：写 dailyStat；事务内执行。
 */
export async function bumpViewed(
  dateKey: string,
  delta: number,
): Promise<DailyStat> {
  return db.transaction('rw', db.dailyStat, async () => {
    const stat = (await db.dailyStat.get(dateKey)) ?? defaultDaily(dateKey);
    const next: DailyStat = { ...stat, viewed: stat.viewed + Math.max(0, delta) };
    await db.dailyStat.put(next);
    return next;
  });
}

/* ============================================================
 * 5. profile 表
 * ============================================================ */

/**
 * 读取玩家档案（不存在则返回默认值，不写入）。
 * 副作用：无（readonly）。
 */
export async function getProfile(): Promise<Profile> {
  return (await db.profile.get('main')) ?? defaultProfile();
}

/**
 * 局部更新档案。
 * 副作用：写 profile 表；事务内执行。
 */
export async function updateProfile(patch: Partial<Omit<Profile, 'id'>>): Promise<Profile> {
  return db.transaction('rw', db.profile, async () => {
    const existing = (await db.profile.get('main')) ?? defaultProfile();
    const next: Profile = { ...existing, ...patch, id: 'main', updatedAt: Date.now() };
    await db.profile.put(next);
    return next;
  });
}

export interface CommitAnswerResult {
  progress: ProgressRecord;
  profile: Profile;
  stat: DailyStat;
}

/**
 * 逐题入账（修正 C 的唯一答题写入口）。
 * 单事务写 progress（answered/cursor）+ profile（exp/coins）+ dailyStat，
 * 并在同一事务内维护 wrong 表（答错计数 +1 / 答对置 resolved）；任一步失败整体回滚。
 *
 * 【调用契约】entry 必须是 applyAnswerRecord(prev, correct) 的返回值，
 * 且 prev 必须是调用方内存中的同一份对象，不得在本函数内二次查库重算。
 *
 * @param chapterId 章节 id（__review__ 也是一条普通进度）
 * @param questionId 题目 id
 * @param entry 作答记录
 * @param cursor 写入后的 cursor（order 下标）
 * @param expDelta 本题经验（calcQuestionExp.exp）
 * @param coinDelta 本题金币（calcCoins）
 * @param dateKey 统计日期 YYYY-MM-DD
 * 副作用：写 progress / profile / dailyStat / wrong；事务内执行。
 */
export async function commitAnswer(
  chapterId: string,
  questionId: string,
  entry: AnsweredEntry,
  cursor: number,
  expDelta: number,
  coinDelta: number,
  dateKey: string,
): Promise<CommitAnswerResult> {
  const now = Date.now();

  return db.transaction(
    'rw',
    db.progress,
    db.profile,
    db.dailyStat,
    db.wrong,
    async () => {
      const progress = await db.progress.get(chapterId);
      if (!progress) {
        throw new StorageError('PROGRESS_NOT_FOUND', `进度不存在：${chapterId}`);
      }

      const nextProgress: ProgressRecord = {
        ...progress,
        answered: { ...progress.answered, [questionId]: entry },
        cursor,
        updatedAt: now,
      };

      const profile = (await db.profile.get('main')) ?? defaultProfile();
      const nextProfile: Profile = {
        ...profile,
        exp: Math.max(0, profile.exp + expDelta),
        coins: Math.max(0, profile.coins + coinDelta),
        updatedAt: now,
      };

      const stat = (await db.dailyStat.get(dateKey)) ?? defaultDaily(dateKey);
      const nextStat: DailyStat = {
        ...stat,
        answered: stat.answered + 1,
        correct: stat.correct + (entry.lastCorrect ? 1 : 0),
        expGained: stat.expGained + expDelta,
        coinsGained: stat.coinsGained + coinDelta,
      };

      await db.progress.put(nextProgress);
      await db.profile.put(nextProfile);
      await db.dailyStat.put(nextStat);

      const wrongRow = await db.wrong.get(questionId);
      if (!entry.lastCorrect) {
        await db.wrong.put({
          questionId,
          chapterId,
          count: (wrongRow?.count ?? 0) + 1,
          lastAt: now,
          resolved: false,
        });
      } else if (wrongRow && !wrongRow.resolved) {
        await db.wrong.put({ ...wrongRow, resolved: true, lastAt: now });
      }

      return { progress: nextProgress, profile: nextProfile, stat: nextStat };
    },
  );
}

/* ============================================================
 * 6. gearState 表 / 购买
 * ============================================================ */

export type PurchaseResult =
  | { ok: true; gearId: string; coinsAfter: number; level: number }
  | { ok: false; reason: BuyFailReason | 'UNKNOWN_GEAR'; coinsAfter: number; level: number };

/**
 * 购买装备。
 * 判定（已拥有 / 等级 / 金币）+ 扣款 + 写 gearState 三步在同一事务内，
 * 任一步失败整体回滚；不做「先查后改」的顺序调用。
 * @returns 购买结果（含失败原因）
 * 副作用：写 profile.coins 与 gearState；事务内执行。
 */
export async function purchaseGear(gearId: string): Promise<PurchaseResult> {
  const item = getGearDef(gearId);
  if (!item) {
    return { ok: false, reason: 'UNKNOWN_GEAR', coinsAfter: 0, level: 1 };
  }

  return db.transaction('rw', db.profile, db.gearState, async () => {
    const profile = (await db.profile.get('main')) ?? defaultProfile();
    const ownedRow = await db.gearState.get(gearId);
    const level = levelFromExp(profile.exp).level;
    const owned = ownedRow?.owned === true;

    if (owned) {
      return { ok: false, reason: 'ALREADY_OWNED' as const, coinsAfter: profile.coins, level };
    }
    if (level < item.unlockLv) {
      return { ok: false, reason: 'LEVEL_LOCKED' as const, coinsAfter: profile.coins, level };
    }
    if (profile.coins < item.price) {
      return { ok: false, reason: 'NOT_ENOUGH_COINS' as const, coinsAfter: profile.coins, level };
    }

    const nextProfile: Profile = {
      ...profile,
      coins: profile.coins - item.price,
      updatedAt: Date.now(),
    };
    const nextGear: GearState = {
      gearId,
      owned: true,
      equipped: true,
      ownedAt: Date.now(),
    };

    await db.profile.put(nextProfile);
    await db.gearState.put(nextGear);

    return { ok: true, gearId, coinsAfter: nextProfile.coins, level };
  });
}

/**
 * 读取全部装备拥有状态。
 * 副作用：无（readonly）。
 */
export async function listGearStates(): Promise<GearState[]> {
  return db.gearState.toArray();
}

/**
 * 穿 / 脱装备（衣柜系统唯一入口）。
 * 只切 equipped，不动 owned；未拥有的直接拒绝。
 * @returns 切换后的装备状态
 * 副作用：写 gearState；事务内执行。
 */
export async function toggleGearEquip(gearId: string): Promise<GearState> {
  return db.transaction('rw', db.gearState, async () => {
    const row = await db.gearState.get(gearId);
    if (!row || !row.owned) {
      throw new StorageError('GEAR_NOT_OWNED', `未拥有该装备：${gearId}`);
    }
    const next: GearState = { ...row, equipped: !row.equipped };
    await db.gearState.put(next);
    return next;
  });
}

/**
 * 读取单件装备状态。
 * 副作用：无（readonly）。
 */
export async function getGearState(gearId: string): Promise<GearState | undefined> {
  return db.gearState.get(gearId);
}

/* ============================================================
 * 7. dailyStat 表 / 打卡 / 首点小人
 * ============================================================ */

/**
 * 读取某日统计（不存在返回默认值，不写入）。
 * 副作用：无（readonly）。
 */
export async function getDailyStat(date: string = toDateKey()): Promise<DailyStat> {
  return (await db.dailyStat.get(date)) ?? defaultDaily(date);
}

/**
 * 读取日期区间内的每日统计（连续打卡 / 图鉴日历用）。
 * 副作用：无（readonly）。
 */
export async function listDailyStats(from?: string, to?: string): Promise<DailyStat[]> {
  const rows = await db.dailyStat.toArray();
  return rows
    .filter((r) => (!from || r.date >= from) && (!to || r.date <= to))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * 局部更新某日统计（不存在则创建）。
 * 副作用：写 dailyStat 表；事务内执行。
 */
export async function patchDailyStat(
  date: string,
  patch: Partial<Omit<DailyStat, 'date'>>,
): Promise<DailyStat> {
  return db.transaction('rw', db.dailyStat, async () => {
    const existing = (await db.dailyStat.get(date)) ?? defaultDaily(date);
    const next: DailyStat = { ...existing, ...patch, date };
    await db.dailyStat.put(next);
    return next;
  });
}

export interface ClaimResult {
  ok: boolean;
  /** 本次获得金币 */
  gained: number;
  /** 领取后金币余额 */
  coins: number;
}

/**
 * 每日打卡（+50 金币，每日一次）。不受翻卡池空影响。
 * 副作用：写 profile.coins 与 dailyStat；事务内执行。
 */
export async function claimDailyCheckIn(date: string = toDateKey()): Promise<ClaimResult> {
  return db.transaction('rw', db.profile, db.dailyStat, async () => {
    const profile = (await db.profile.get('main')) ?? defaultProfile();
    const stat = (await db.dailyStat.get(date)) ?? defaultDaily(date);

    if (stat.checkIn) {
      return { ok: false, gained: 0, coins: profile.coins };
    }

    const gained = COIN_RULES.checkIn;
    const nextProfile: Profile = { ...profile, coins: profile.coins + gained, updatedAt: Date.now() };
    const nextStat: DailyStat = {
      ...stat,
      checkIn: true,
      coinsGained: stat.coinsGained + gained,
    };

    await db.profile.put(nextProfile);
    await db.dailyStat.put(nextStat);
    return { ok: true, gained, coins: nextProfile.coins };
  });
}

/**
 * 每日首次点击小人（+20 金币，每日上限 1 次）。
 * 副作用：写 profile.coins 与 dailyStat；事务内执行。
 */
export async function claimPetTap(date: string = toDateKey()): Promise<ClaimResult> {
  return db.transaction('rw', db.profile, db.dailyStat, async () => {
    const profile = (await db.profile.get('main')) ?? defaultProfile();
    const stat = (await db.dailyStat.get(date)) ?? defaultDaily(date);

    if (stat.petTapped) {
      return { ok: false, gained: 0, coins: profile.coins };
    }

    const gained = COIN_RULES.petTap;
    const nextProfile: Profile = { ...profile, coins: profile.coins + gained, updatedAt: Date.now() };
    const nextStat: DailyStat = {
      ...stat,
      petTapped: true,
      coinsGained: stat.coinsGained + gained,
    };

    await db.profile.put(nextProfile);
    await db.dailyStat.put(nextStat);
    return { ok: true, gained, coins: nextProfile.coins };
  });
}

/* ============================================================
 * 8. session 表
 * ============================================================ */

/**
 * 写入一次答题会话汇总。
 * 只写 session 表：exp / coins 已在 commitAnswer 逐题入账，这里不再改 profile。
 * @returns 落库后的完整记录（id 为空时自动生成）
 * 副作用：写 session 表；事务内执行。
 */
export async function commitSession(record: SessionRecord): Promise<SessionRecord> {
  const row: SessionRecord = {
    ...record,
    id: record.id || uid('sess'),
    answeredCount: record.answeredCount ?? 0,
    correctCount: record.correctCount ?? 0,
  };
  await db.transaction('rw', db.session, async () => {
    await db.session.put(row);
  });
  return row;
}

/**
 * 读取会话流水（按结束时间倒序）。
 * 副作用：无（readonly）。
 */
export async function listSessions(limit = 50): Promise<SessionRecord[]> {
  const rows = await db.session.toArray();
  return rows.sort((a, b) => b.endAt - a.endAt).slice(0, limit);
}

/* ============================================================
 * 9. wrong 表
 * ============================================================ */

/**
 * 记录一次答错（计数 +1，并把 resolved 置回 false）。
 * 副作用：写 wrong 表；事务内执行。
 */
export async function recordWrong(questionId: string, chapterId: string): Promise<WrongEntry> {
  return db.transaction('rw', db.wrong, async () => {
    const existing = await db.wrong.get(questionId);
    const next: WrongEntry = {
      questionId,
      chapterId: chapterId || existing?.chapterId || '',
      count: (existing?.count ?? 0) + 1,
      lastAt: Date.now(),
      resolved: false,
    };
    await db.wrong.put(next);
    return next;
  });
}

/**
 * 标记某错题已复习答对（仍保留在错题本）。
 * 副作用：写 wrong 表；事务内执行。
 */
export async function resolveWrong(questionId: string): Promise<void> {
  await db.transaction('rw', db.wrong, async () => {
    const existing = await db.wrong.get(questionId);
    if (!existing) return;
    await db.wrong.put({ ...existing, resolved: true, lastAt: Date.now() });
  });
}

/**
 * 读取全部错题（按最近答错倒序）。
 * 副作用：无（readonly）。
 */
export async function listWrong(): Promise<WrongEntry[]> {
  const rows = await db.wrong.toArray();
  return rows.sort((a, b) => b.lastAt - a.lastAt);
}

/**
 * 删除一条错题。
 * 副作用：删除 wrong 表记录；事务内执行。
 */
export async function removeWrong(questionId: string): Promise<void> {
  await db.wrong.delete(questionId);
}

/* ============================================================
 * 10. cardState 表
 * ============================================================ */

/**
 * 读取全部卡片状态。
 * 副作用：无（readonly）。
 */
export async function listCardStates(): Promise<CardState[]> {
  return db.cardState.toArray();
}

/**
 * 读取单张卡片状态。
 * 副作用：无（readonly）。
 */
export async function getCardState(cardId: string): Promise<CardState | undefined> {
  return db.cardState.get(cardId);
}

/**
 * 批量写入卡片状态。
 * 副作用：写 cardState 表；事务内执行。
 */
export async function saveCardStates(list: CardState[]): Promise<void> {
  if (list.length === 0) return;
  await db.transaction('rw', db.cardState, async () => {
    await db.cardState.bulkPut(list);
  });
}

/**
 * 批量点亮卡片（已点亮的不重复处理）。
 * @returns 本次新点亮的 cardId 列表（顺序与入参一致）
 * 副作用：写 cardState 表；事务内执行。
 */
export async function unlockCards(cardIds: string[]): Promise<string[]> {
  if (cardIds.length === 0) return [];

  return db.transaction('rw', db.cardState, async () => {
    const newly: string[] = [];
    for (const cardId of cardIds) {
      const existing = await db.cardState.get(cardId);
      if (existing?.unlocked) continue;
      await db.cardState.put({
        cardId,
        unlocked: true,
        unlockedAt: Date.now(),
        collected: existing?.collected ?? false,
        collectedAt: existing?.collectedAt,
      });
      newly.push(cardId);
    }
    return newly;
  });
}

/**
 * 收藏 / 取消收藏。
 * 读-改-写在同一事务内，避免与 unlockCards 并发覆盖。
 * 副作用：写 cardState 表；事务内执行。
 */
export async function setCardCollected(cardId: string, collected: boolean): Promise<CardState> {
  return db.transaction('rw', db.cardState, async () => {
    const existing = (await db.cardState.get(cardId)) ?? {
      cardId,
      unlocked: false,
      collected: false,
    };
    const next: CardState = {
      ...existing,
      collected,
      collectedAt: collected ? Date.now() : undefined,
    };
    await db.cardState.put(next);
    return next;
  });
}

/* ============================================================
 * 11. achievement 表
 * ============================================================ */

/**
 * 读取全部成就状态。
 * 副作用：无（readonly）。
 */
export async function listAchievements(): Promise<AchievementState[]> {
  return db.achievement.toArray();
}

/**
 * 批量解锁成就。
 * @returns 本次新解锁的 achievementId
 * 副作用：写 achievement 表；事务内执行。
 */
export async function unlockAchievements(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];

  return db.transaction('rw', db.achievement, async () => {
    const newly: string[] = [];
    for (const achievementId of ids) {
      const existing = await db.achievement.get(achievementId);
      if (existing?.unlocked) continue;
      await db.achievement.put({ achievementId, unlocked: true, unlockedAt: Date.now() });
      newly.push(achievementId);
    }
    return newly;
  });
}

/* ============================================================
 * 12. settings 表
 * ============================================================ */

/**
 * 读取设置（与默认值合并，不存在也不写入）。
 * 副作用：无（readonly）。
 */
export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('main');
  return { ...defaultSettings(), ...(row ?? {}), id: 'main' };
}

/**
 * 局部更新设置（含小人悬浮层位置）。
 * 副作用：写 settings 表；事务内执行。
 */
export async function updateSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<Settings> {
  return db.transaction('rw', db.settings, async () => {
    const existing = (await db.settings.get('main')) ?? defaultSettings();
    const next: Settings = { ...existing, ...patch, id: 'main' };
    await db.settings.put(next);
    return next;
  });
}

/* ============================================================
 * 13. dailyDraw 表
 * ============================================================ */

/**
 * 读取某日翻卡记录。
 * 副作用：无（readonly）。
 */
export async function getDailyDraw(date: string = toDateKey()): Promise<DailyDrawRecord | undefined> {
  return db.dailyDraw.get(date);
}

/**
 * 提交每日翻卡结果（一天只能一次）。
 * 池空判定在 lib/dailyDraw.ts，本函数只做写入守卫。
 * @returns ok=false 表示今日已翻过
 * 副作用：写 dailyDraw / profile.coins / dailyStat；事务内执行。
 */
export async function commitDailyDraw(
  date: string,
  cardId: string,
  coins: number,
): Promise<{ ok: boolean; coinsAfter: number }> {
  return db.transaction('rw', db.dailyDraw, db.profile, db.dailyStat, async () => {
    const profile = (await db.profile.get('main')) ?? defaultProfile();
    const existing = await db.dailyDraw.get(date);
    if (existing) {
      return { ok: false, coinsAfter: profile.coins };
    }

    const stat = (await db.dailyStat.get(date)) ?? defaultDaily(date);
    const nextProfile: Profile = {
      ...profile,
      coins: profile.coins + coins,
      updatedAt: Date.now(),
    };
    const nextStat: DailyStat = {
      ...stat,
      drawUsed: true,
      coinsGained: stat.coinsGained + coins,
    };

    await db.dailyDraw.put({ date, cardId, coins, ts: Date.now() });
    await db.profile.put(nextProfile);
    await db.dailyStat.put(nextStat);

    return { ok: true, coinsAfter: nextProfile.coins };
  });
}

/* ============================================================
 * 14. 备份 / 恢复
 * ============================================================ */

/**
 * 导出全库快照。
 * @returns { schemaVersion: 1, exportedAt, tables: { 表名: 行数组 } }
 * 副作用：无（readonly）。
 */
export async function exportAll(): Promise<BackupPayload> {
  const tables: Record<string, unknown[]> = {};
  for (const [key, table] of TABLE_MAP) {
    tables[key] = await table.toArray();
  }
  return { schemaVersion: SCHEMA_VERSION, exportedAt: Date.now(), tables };
}

export interface ImportSummary {
  mode: 'replace' | 'merge';
  imported: Record<string, number>;
}

/**
 * 从快照恢复。
 * 版本不匹配直接 throw（StorageError: SCHEMA_VERSION_MISMATCH），绝不静默降级。
 * @param mode replace = 清空后写入；merge = 按主键覆盖写入
 * 副作用：清空 / 覆盖 11 张表；整体在同一事务内，失败全部回滚。
 */
export async function importAll(
  payload: BackupPayload,
  mode: 'replace' | 'merge' = 'replace',
): Promise<ImportSummary> {
  if (!payload || typeof payload !== 'object') {
    throw new StorageError('INVALID_PAYLOAD', '备份文件格式无效');
  }
  if (payload.schemaVersion !== SCHEMA_VERSION) {
    throw new StorageError(
      'SCHEMA_VERSION_MISMATCH',
      `备份版本 ${String(payload.schemaVersion)} 与当前版本 ${SCHEMA_VERSION} 不一致，已拒绝导入`,
    );
  }
  if (!payload.tables || typeof payload.tables !== 'object') {
    throw new StorageError('INVALID_PAYLOAD', '备份文件缺少 tables 字段');
  }

  return db.transaction(
    'rw',
    ALL_TABLES,
    async () => {
      const imported: Record<string, number> = {};

      for (const [key, table] of TABLE_MAP) {
        const rows = payload.tables[key];
        if (!Array.isArray(rows)) {
          imported[key] = 0;
          continue;
        }
        if (mode === 'replace') {
          await table.clear();
        }
        if (rows.length > 0) {
          await table.bulkPut(rows as never[]);
        }
        imported[key] = rows.length;
      }

      // 恢复后补齐默认档案 / 设置，避免空库
      if (!(await db.profile.get('main'))) await db.profile.put(defaultProfile());
      if (!(await db.settings.get('main'))) await db.settings.put(defaultSettings());

      return { mode, imported };
    },
  );
}

/**
 * 清空全部数据（设置页「重置」用，破坏性操作）。
 * 副作用：清空 11 张表；整体在同一事务内。
 */
export async function clearAll(): Promise<void> {
  await db.transaction(
    'rw',
    ALL_TABLES,
    async () => {
      for (const [, table] of TABLE_MAP) {
        await table.clear();
      }
    },
  );
}
