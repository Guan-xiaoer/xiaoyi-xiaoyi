/* ============================================================
 * components/PetGearOverlay/PetGearOverlay.tsx —— 真实贴图装备层
 *
 * 23 件装备全部改成真实图片：素材由 tools/build-gear-assets.py 去背归一化，
 * 统一 1120×1140 透明画布，绝对定位盖在 base.png 上（坐标见 lib/gearVisuals.ts）。
 * 旧版用 SVG / CSS 现画听诊器、胸牌、头灯、口罩的方案已全部删除。
 *
 * 一点需要知道：23 张都是整身重绘（同一角色、不同手臂姿态），
 * 所以同屏只显示一件，由 pickGearVisual() 按加成挑出「这次穿的外观」。
 * ============================================================ */

import type { WornGear } from '../../lib/petGear';
import { pickGearVisual } from '../../lib/gearVisuals';
import styles from './PetGearOverlay.module.css';

interface PetGearOverlayProps {
  worn: WornGear[];
  className?: string;
}

export default function PetGearOverlay({ worn, className }: PetGearOverlayProps) {
  const primary = pickGearVisual(worn);
  if (!primary) return null;

  return (
    <div className={`${styles.layer} ${className ?? ''}`} aria-hidden="true">
      <img
        key={primary.worn.item.gearId}
        className={styles.sprite}
        src={primary.visual.src}
        alt=""
        draggable={false}
        decoding="async"
        loading="eager"
        data-gear-sprite={primary.worn.item.gearId}
        style={{
          left: primary.visual.left,
          top: primary.visual.top,
          width: primary.visual.width,
          height: primary.visual.height,
          transform: primary.visual.translate,
        }}
      />
    </div>
  );
}