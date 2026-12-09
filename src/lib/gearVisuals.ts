/* ============================================================
 * lib/gearVisuals.ts —— 装备外观配置表（真实贴图版）
 *
 * 素材来源：用户提供的 23 张 1536×1536 整身立绘，
 * 经 tools/build-gear-assets.py 用 rembg(isnet-anime) 去背 + 头顶锚点归一化后，
 * 统一落成 1120×1140 透明画布（人物头顶在 y=19、中轴在画布正中）。
 *
 * 因此每件装备的贴图都遵守同一套绝对定位：
 *   相对立绘外框（640×1115 比例）→ left:-37.5% top:0 width:175% height:auto
 * 换算关系：画布宽 1120 / 底图宽 640 = 1.75 → width:175%，
 *          左右各多出 (1.75-1)/2 = 37.5% → left:-37.5%，
 *          纵向 1:1 不缩放，所以 top:0 就刚好头顶对齐。
 *
 * 注意：这 23 张都是「整身重绘」（同一角色、不同手臂姿态与手持物），
 * 不是纯配件图，所以同一时刻只显示一件的外观图，避免出现两个头四条胳膊。
 * 挑选规则见 pickGearVisual()：加成最高的那件优先，同加成时取槽位更靠上的。
 * ============================================================ */

import type { WornGear } from './petGear';

export interface GearVisual {
  /** 图片地址（public/assets/gear/<gearId>.webp） */
  src: string;
  /** 绝对定位参数，全部相对立绘外框 */
  left: string;
  top: string;
  width: string;
  height: string;
  /** 微调位移（CSS transform），只写需要挪的件 */
  translate?: string;
}

/** 满幅整身贴图的公共定位（所有件默认一致） */
const FULL_BODY = {
  left: '-37.5%',
  top: '0%',
  width: '175%',
  height: 'auto',
} as const;

/** 素材根：public/assets/gear，前缀用 BASE_URL，Capacitor 里也不怕根路径差异 */
const BASE = `${import.meta.env.BASE_URL}assets/gear`;

const srcOf = (gearId: string) => `${BASE}/${gearId}.webp`;

/** 一张表管全部外观：想单独挪某件，只改它自己的 left/top/width/translate */
export const GEAR_VISUALS: Record<string, GearVisual> = {
  /* ---------- 诊断器械（5） ---------- */
  laryngoscope: { src: srcOf('laryngoscope'), ...FULL_BODY },
  sphygmomanometer: { src: srcOf('sphygmomanometer'), ...FULL_BODY },
  'pulse-oximeter': { src: srcOf('pulse-oximeter'), ...FULL_BODY },
  stethoscope: { src: srcOf('stethoscope'), ...FULL_BODY },
  'headlight-loupe': { src: srcOf('headlight-loupe'), ...FULL_BODY },

  /* ---------- 基础手术器械（9） ---------- */
  'towel-clip': { src: srcOf('towel-clip'), ...FULL_BODY },
  'surgical-forceps': { src: srcOf('surgical-forceps'), ...FULL_BODY },
  'suture-needle': { src: srcOf('suture-needle'), ...FULL_BODY },
  scalpel: { src: srcOf('scalpel'), ...FULL_BODY },
  'surgical-scissors': { src: srcOf('surgical-scissors'), ...FULL_BODY },
  'tissue-forceps': { src: srcOf('tissue-forceps'), ...FULL_BODY },
  'needle-holder': { src: srcOf('needle-holder'), ...FULL_BODY },
  retractor: { src: srcOf('retractor'), ...FULL_BODY },
  hemostat: { src: srcOf('hemostat'), ...FULL_BODY },

  /* ---------- 身份胸牌（3） ---------- */
  'badge-intern': { src: srcOf('badge-intern'), ...FULL_BODY },
  'badge-attending': { src: srcOf('badge-attending'), ...FULL_BODY },
  'badge-director': { src: srcOf('badge-director'), ...FULL_BODY },

  /* ---------- 学习工具（3） ---------- */
  notebook: { src: srcOf('notebook'), ...FULL_BODY },
  tablet: { src: srcOf('tablet'), ...FULL_BODY },
  'dual-screen': { src: srcOf('dual-screen'), ...FULL_BODY },

  /* ---------- 防护用品（3，第二批素材） ---------- */
  'hazmat-suit': { src: srcOf('hazmat-suit'), ...FULL_BODY },
  'n95-goggles': { src: srcOf('n95-goggles'), ...FULL_BODY },
  mask: { src: srcOf('mask'), ...FULL_BODY },
};

/** 取某件装备的外观图配置；没有素材返回 null（防护用品三件目前没有整身图） */
export function gearVisualOf(gearId: string): GearVisual | null {
  return GEAR_VISUALS[gearId] ?? null;
}

/** 这件装备是否有真实外观图 */
export function hasGearVisual(gearId: string): boolean {
  return Boolean(GEAR_VISUALS[gearId]);
}

/**
 * 从已穿戴列表里挑出「这次要显示哪一件的整身图」。
 * 规则：加成高的优先；加成相同取槽位更靠上的（z 大）。
 * 这样换装时身上永远只有一个完整小人，不会出现双头。
 */
export function pickGearVisual(worn: WornGear[]): { worn: WornGear; visual: GearVisual } | null {
  let best: { worn: WornGear; visual: GearVisual } | null = null;

  for (const w of worn) {
    const visual = gearVisualOf(w.item.gearId);
    if (!visual) continue;
    if (
      !best ||
      w.item.bonus > best.worn.item.bonus ||
      (w.item.bonus === best.worn.item.bonus && w.z > best.worn.z)
    ) {
      best = { worn: w, visual };
    }
  }

  return best;
}