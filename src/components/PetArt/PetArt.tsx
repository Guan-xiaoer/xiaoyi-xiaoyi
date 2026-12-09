/* ============================================================
 * components/PetArt/PetArt.tsx —— 真实插画立绘（对外兼容旧 API）
 *
 * 图片放在 src/assets/pet/，由 Vite import 生成带 hash 的 URL，
 * Capacitor 打包后不会因根路径差异而 404。
 * ============================================================ */

import { useState } from 'react';
import PetGearOverlay from '../PetGearOverlay/PetGearOverlay';
import type { WornGear } from '../../lib/petGear';
import { pickGearVisual } from '../../lib/gearVisuals';
import petBase from '../../assets/pet/base.png';
import petHead from '../../assets/pet/head.png';
import styles from './PetArt.module.css';

export type PetMood = 'idle' | 'happy' | 'sad';

interface PetArtProps {
  worn?: WornGear[];
  mood?: PetMood;
  className?: string;
  float?: boolean;
  title?: string;
}

export default function PetArt({
  worn = [],
  className,
  float = false,
  title = '小医小医',
}: PetArtProps) {
  const [ok, setOk] = useState(true);
  const gearSprite = pickGearVisual(worn);

  return (
    <div className={`${styles.art} ${float ? styles.bob : ''} ${className ?? ''}`}>
      {ok ? (
        <img
          className={styles.image}
          src={petBase}
          alt={title}
          loading="eager"
          decoding="async"
          draggable={false}
          style={gearSprite ? { visibility: 'hidden' } : undefined}
          onError={() => setOk(false)}
        />
      ) : (
        <span className={styles.fallback} role="img" aria-label={title}>
          医
        </span>
      )}
      <PetGearOverlay worn={worn} />
    </div>
  );
}

/* ---------- 小头像（折叠态 / 列表用） ---------- */

export function PetAvatar({ size = 44, title = '小医小医' }: { size?: number; title?: string }) {
  const [ok, setOk] = useState(true);

  return ok ? (
    <img
      className={styles.avatar}
      style={{ width: size, height: size }}
      src={petHead}
      alt={title}
      draggable={false}
      onError={() => setOk(false)}
    />
  ) : (
    <span className={styles.avatarFallback} style={{ width: size, height: size }} aria-hidden="true">
      医
    </span>
  );
}
