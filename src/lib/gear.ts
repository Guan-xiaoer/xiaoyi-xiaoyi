/* ============================================================
 * lib/gear.ts —— 装备加成（纯函数，无副作用、无 React、无 IO）
 *
 * 规则（不可调整）：
 *   1. 5 小类：诊断器械 / 基础手术器械 / 防护用品 / 身份胸牌 / 学习工具
 *   2. 小类内取最高值（不是求和），不同小类相加
 *   3. 总加成封顶 +50%（GEAR_CAP 由 lib/exp.ts 唯一定义）
 *   4. 只作用于题次经验，不加金币 / 不加任务奖励 / 不加章节奖励
 * ============================================================ */

import gearFile from '../data/gear.json';
import { GEAR_CAP } from './exp';
import type { GearCategory, GearItem, GearState } from '../types';

/* ---------- 数据 ---------- */

export interface GearCategoryMeta {
  key: GearCategory;
  name: string;
  order: number;
}

/** 分类元信息（商店分组标题用） */
export const GEAR_CATEGORIES: GearCategoryMeta[] = [...(gearFile.categories as GearCategoryMeta[])]
  .sort((a, b) => a.order - b.order);

/** 全部装备定义 */
export const GEAR_DEFS: GearItem[] = gearFile.items as GearItem[];

const DEF_MAP: Map<string, GearItem> = new Map(GEAR_DEFS.map((g) => [g.gearId, g]));

export function getGearDef(gearId: string): GearItem | undefined {
  return DEF_MAP.get(gearId);
}

/** 已拥有集合（接受 GearState[] 或 id[]；不看 equipped） */
function toOwnedIdSet(owned: GearState[] | string[]): Set<string> {
  if (owned.length === 0) return new Set<string>();
  const first = owned[0];
  if (typeof first === 'string') {
    return new Set(owned as string[]);
  }
  return new Set(
    (owned as GearState[]).filter((s) => s.owned).map((s) => s.gearId),
  );
}

/** 已穿戴集合：owned 且 equipped，才算真正生效 */
function toEquippedIdSet(owned: GearState[] | string[]): Set<string> {
  if (owned.length === 0) return new Set<string>();
  const first = owned[0];
  if (typeof first === 'string') {
    // 兼容旧的「传 id 数组」调用：视为已穿戴
    return new Set(owned as string[]);
  }
  return new Set(
    (owned as GearState[]).filter((s) => s.owned && s.equipped).map((s) => s.gearId),
  );
}

/** 某分类下的全部装备，按加成升序（商店展示用） */
export function itemsOfCategory(category: GearCategory): GearItem[] {
  return GEAR_DEFS.filter((g) => g.category === category).sort((a, b) => a.bonus - b.bonus);
}

/* ---------- 核心计算 ---------- */

export interface CategoryBonus {
  key: GearCategory;
  name: string;
  /** 本类已生效最高件，无则为 null */
  item: GearItem | null;
  /** 本类实际生效加成 */
  bonus: number;
}

export interface GearResult {
  /** 5 类最高件加成之和（未封顶） */
  rawTotal: number;
  /** 封顶后总加成（0~0.5） */
  cappedTotal: number;
  /** 是否已触顶 */
  capReached: boolean;
  /** 距离封顶还差多少（0 表示已满） */
  toCap: number;
  /** 分类明细（含「本类已生效最高件」） */
  byCategory: CategoryBonus[];
  /** 实际参与计算的装备（每类最多 1 件） */
  contributors: GearItem[];
}

/** 类内取最高：返回 5 类各自生效的装备（只算 owned && equipped） */
export function bestOfCategory(
  owned: GearState[] | string[],
): Record<GearCategory, GearItem | null> {
  const equippedIds = toEquippedIdSet(owned);
  const result = {
    diagnostic: null,
    surgical: null,
    protection: null,
    badge: null,
    study: null,
  } as Record<GearCategory, GearItem | null>;

  for (const item of GEAR_DEFS) {
    if (!equippedIds.has(item.gearId)) continue;
    const current = result[item.category];
    // 同加成时保留价格更高者，避免展示抖动
    if (!current || item.bonus > current.bonus) {
      result[item.category] = item;
    }
  }
  return result;
}

/** 装备总加成：类内 max → 跨类求和 → 封顶 50% */
export function calcGear(owned: GearState[] | string[]): GearResult {
  const best = bestOfCategory(owned);

  const byCategory: CategoryBonus[] = GEAR_CATEGORIES.map((meta) => {
    const item = best[meta.key];
    return {
      key: meta.key,
      name: meta.name,
      item,
      bonus: item ? item.bonus : 0,
    };
  });

  const rawTotal = byCategory.reduce((sum, c) => sum + c.bonus, 0);
  const cappedTotal = Math.min(GEAR_CAP, rawTotal);

  return {
    rawTotal,
    cappedTotal,
    capReached: rawTotal >= GEAR_CAP,
    toCap: Math.max(0, GEAR_CAP - rawTotal),
    byCategory,
    contributors: byCategory
      .map((c) => c.item)
      .filter((i): i is GearItem => i !== null),
  };
}

/** 便捷：只取封顶后的总加成（喂给 calcQuestionExp / settleSession） */
export function gearBonusCapped(owned: GearState[] | string[]): number {
  return calcGear(owned).cappedTotal;
}

/* ---------- 解锁 / 购买 ---------- */

/** 等级是否达到解锁要求 */
export function isUnlocked(item: GearItem, level: number): boolean {
  return level >= item.unlockLv;
}

/** 是否已拥有 */
export function isOwned(owned: GearState[] | string[], gearId: string): boolean {
  return toOwnedIdSet(owned).has(gearId);
}

export type BuyFailReason = 'ALREADY_OWNED' | 'LEVEL_LOCKED' | 'NOT_ENOUGH_COINS';

export interface BuyCheck {
  ok: boolean;
  reason?: BuyFailReason;
  /** 购买后剩余金币 */
  coinsAfter: number;
}

/** 纯判定，不写库；真正扣款在 storage.ts 的 purchaseGear 里做 */
export function canBuy(
  item: GearItem,
  ctx: { level: number; coins: number; owned: GearState[] | string[] },
): BuyCheck {
  if (isOwned(ctx.owned, item.gearId)) {
    return { ok: false, reason: 'ALREADY_OWNED', coinsAfter: ctx.coins };
  }
  if (!isUnlocked(item, ctx.level)) {
    return { ok: false, reason: 'LEVEL_LOCKED', coinsAfter: ctx.coins };
  }
  if (ctx.coins < item.price) {
    return { ok: false, reason: 'NOT_ENOUGH_COINS', coinsAfter: ctx.coins };
  }
  return { ok: true, coinsAfter: ctx.coins - item.price };
}

/** 购买提示文案 */
export function buyFailText(reason?: BuyFailReason): string {
  switch (reason) {
    case 'ALREADY_OWNED':
      return '已拥有';
    case 'LEVEL_LOCKED':
      return '等级不足';
    case 'NOT_ENOUGH_COINS':
      return '金币不足';
    default:
      return '';
  }
}

/** 顶部提示：「当前总加成 +XX% / 上限 +50%」 */
export function formatGearTopLine(result: GearResult): string {
  return `当前总加成 +${Math.round(result.cappedTotal * 100)}% / 上限 +${Math.round(GEAR_CAP * 100)}%`;
}

/** 类内已生效最高件提示：「本类已生效最高件：XXX」 */
export function formatCategoryBestLine(c: CategoryBonus): string {
  return c.item ? `本类已生效最高件：${c.item.name}` : '本类暂无生效装备';
}

/** 加成角标：EXP +XX% */
export function formatBonusTag(bonus: number): string {
  return `EXP +${Math.round(bonus * 100)}%`;
}
