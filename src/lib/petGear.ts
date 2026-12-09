/* ============================================================
 * lib/petGear.ts —— 纸娃娃换装：装备 → 身体部位 的映射（纯函数）
 *
 * 规则：
 *   1. 只认「已生效」的装备，即 calcGear().contributors（每类最高件）
 *   2. 默认按小类落位，个别装备用 override 精确落位
 *   3. 只输出图层描述，不涉及任何 DOM / 样式，方便以后换成真实图
 * ============================================================ */

import type { GearCategory, GearItem } from '../types';

/* ---------- 部位 ---------- */

export type GearSlot = 'head' | 'face' | 'neck' | 'chest' | 'body' | 'hand' | 'offhand';

export interface SlotMeta {
  key: GearSlot;
  /** 中文部位名，给 title / 无障碍用 */
  label: string;
  /** Home.module.css 里的类名键 */
  className: string;
  /** 叠放顺序：身体 < 手 < 胸 < 颈 < 脸 < 头 */
  z: number;
}

export const SLOT_META: Record<GearSlot, SlotMeta> = {
  body: { key: 'body', label: '身体（外套）', className: 'gearBody', z: 3 },
  offhand: { key: 'offhand', label: '左手', className: 'gearOffhand', z: 4 },
  hand: { key: 'hand', label: '右手', className: 'gearHand', z: 5 },
  chest: { key: 'chest', label: '左胸', className: 'gearChest', z: 6 },
  neck: { key: 'neck', label: '颈部', className: 'gearNeck', z: 7 },
  face: { key: 'face', label: '面部', className: 'gearFace', z: 8 },
  head: { key: 'head', label: '头部', className: 'gearHead', z: 9 },
};

/* ---------- 落位规则 ---------- */

/** 小类默认落位 */
const CATEGORY_SLOT: Record<GearCategory, GearSlot> = {
  diagnostic: 'neck', // 诊断器械 → 挂脖子
  surgical: 'hand', // 基础手术器械 → 拿在右手
  protection: 'face', // 防护用品 → 戴在脸上
  badge: 'chest', // 身份胸牌 → 别在左胸
  study: 'offhand', // 学习工具 → 夹在左手
};

/** 单件覆盖：体积 / 形态不适合默认部位时单独指定 */
const ITEM_SLOT_OVERRIDE: Record<string, GearSlot> = {
  'headlight-loupe': 'head', // 医用头灯+放大镜戴头上
  'hazmat-suit': 'body', // 全套防护服盖住身体
  'n95-goggles': 'face',
  'sphygmomanometer': 'hand', // 血压计提在手里
  'pulse-oximeter': 'hand',
  'laryngoscope': 'hand',
  'tissue-forceps': 'hand',
  'retractor': 'hand',
  'notebook': 'offhand',
  'tablet': 'offhand',
  'dual-screen': 'offhand',
};

export function slotOf(item: GearItem): GearSlot {
  return ITEM_SLOT_OVERRIDE[item.gearId] ?? CATEGORY_SLOT[item.category];
}

/* ---------- 占位视觉（没有真图时用） ---------- */

const CATEGORY_EMOJI: Record<GearCategory, string> = {
  diagnostic: '🩺',
  surgical: '🔪',
  protection: '😷',
  badge: '🪪',
  study: '📓',
};

const ITEM_EMOJI: Record<string, string> = {
  stethoscope: '🩺',
  'pulse-oximeter': '📟',
  sphygmomanometer: '💓',
  'headlight-loupe': '🔦',
  laryngoscope: '🔭',
  'towel-clip': '📌',
  'surgical-forceps': '🥢',
  'suture-needle': '🧵',
  scalpel: '🔪',
  'surgical-scissors': '✂️',
  'tissue-forceps': '🥢',
  'needle-holder': '🧷',
  retractor: '🪝',
  hemostat: '🗜️',
  mask: '😷',
  'n95-goggles': '🥽',
  'hazmat-suit': '🧥',
  'badge-intern': '🪪',
  'badge-attending': '🎖️',
  'badge-director': '👑',
  notebook: '📓',
  tablet: '📱',
  'dual-screen': '🖥️',
};

/** 色块底色：按小类给一套柔和色，占位时也能一眼分清是什么 */
const CATEGORY_TONE: Record<GearCategory, { bg: string; border: string }> = {
  diagnostic: { bg: '#e3f0ff', border: '#9dc4ee' },
  surgical: { bg: '#e6eef7', border: '#a9bfd6' },
  protection: { bg: '#ffeef0', border: '#f2b3bd' },
  badge: { bg: '#fff5da', border: '#ecc76a' },
  study: { bg: '#e9f7ee', border: '#a8d8b9' },
};

/* ---------- 输出 ---------- */

export interface WornGear {
  item: GearItem;
  slot: GearSlot;
  slotLabel: string;
  /** 直接丢给 CSS Module：styles[slotClass] */
  slotClass: string;
  z: number;
  emoji: string;
  tone: { bg: string; border: string };
}

/** 把「每类生效最高件」转成待渲染的图层列表（同部位内按加成升序） */
export function wornGearOf(contributors: GearItem[]): WornGear[] {
  return contributors
    .map((item) => {
      const meta = SLOT_META[slotOf(item)];
      return {
        item,
        slot: meta.key,
        slotLabel: meta.label,
        slotClass: meta.className,
        z: meta.z,
        emoji: ITEM_EMOJI[item.gearId] ?? CATEGORY_EMOJI[item.category],
        tone: CATEGORY_TONE[item.category],
      };
    })
    .sort((a, b) => a.z - b.z || a.item.bonus - b.item.bonus);
}

/* ---------- 素材路径 ---------- */

/** 单件装备素材目录：public/assets/gear */
export const GEAR_ASSET_BASE = `${import.meta.env.BASE_URL}assets/gear`;

export function gearAssetUrl(gearId: string, ext = 'webp'): string {
  return `${GEAR_ASSET_BASE}/${gearId}.${ext}`;
}
