/* ============================================================
 * components/GearIcon/GearIcon.tsx —— 装备与分类的内联 SVG 图标
 *
 * 统一 64×64 坐标系，扁平 + 细描边，蓝灰为主色，不依赖任何图片资源。
 * 用法：<GearIcon id="stethoscope" /> / <CategoryIcon id="diagnostic" />
 * ============================================================ */

import type { ReactElement } from 'react';
import type { GearCategory } from '../../types';
import styles from './GearIcon.module.css';

interface IconProps {
  /** gearId 或分类 key */
  id: string;
  size?: number;
  className?: string;
}

const METAL = '#8ba3bb';
const STEEL = '#c3d3e2';
const BLUE = '#4a90d9';
const DEEP = '#33587f';

/* ---------- 分类图标 ---------- */

function DiagnosticIcon() {
  return (
    <g>
      <path
        d="M22 14c0 12 4 18 4 26 0 8-4 14-4 18M42 14c0 12-4 18-4 26 0 8 4 14 4 18"
        fill="none"
        stroke={BLUE}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="32" cy="7" r="4" fill={DEEP} />
      <circle cx="22" cy="10" r="3.4" fill={DEEP} opacity="0" />
      <circle cx="32" cy="42" r="9" fill="#eaf4ff" stroke={BLUE} strokeWidth="3" />
      <circle cx="32" cy="42" r="4" fill={BLUE} />
      <path d="M26 48c4 8 12 8 16 4" stroke={METAL} strokeWidth="2" fill="none" />
    </g>
  );
}

function SurgicalIcon() {
  return (
    <g>
      <path d="M18 46l18-30 8 6-18 30z" fill="#e8f0f8" stroke={METAL} strokeWidth="2" />
      <path d="M36 16l10-4 4 8-8 6z" fill={STEEL} stroke="#9db0c3" strokeWidth="1.6" />
      <circle cx="18" cy="49" r="3" fill={METAL} />
    </g>
  );
}

function ProtectionIcon() {
  return (
    <g>
      <path
        d="M14 26q18-6 36 0l-5 18q-13 5-26 0z"
        fill="#eaf5fd"
        stroke="#a9cbe6"
        strokeWidth="2"
      />
      <path d="M14 26q0 8 5 12M50 26q0 8-5 12" stroke="#c2ddf0" strokeWidth="2" fill="none" />
      <path d="M20 36q12 3 24 0" stroke="#c2ddf0" strokeWidth="1.6" fill="none" />
      <path d="M14 26q-8 1-6 8M50 26q8 1 6 8" stroke="#a9cbe6" strokeWidth="2" fill="none" />
    </g>
  );
}

function BadgeIcon() {
  return (
    <g>
      <path d="M26 8l6 14" stroke={BLUE} strokeWidth="2.4" fill="none" />
      <path d="M38 8l-4 12" stroke={BLUE} strokeWidth="2.4" fill="none" />
      <rect x="16" y="22" width="32" height="34" rx="5" fill="#ffffff" stroke="#cfe0f2" strokeWidth="2" />
      <rect x="16" y="22" width="32" height="9" rx="5" fill={BLUE} />
      <circle cx="32" cy="40" r="6" fill="#eaf2fa" stroke={BLUE} strokeWidth="1.6" />
      <path d="M22 52h14M22 56h10" stroke="#dbe5ef" strokeWidth="2" />
    </g>
  );
}

function StudyIcon() {
  return (
    <g>
      <rect x="12" y="12" width="30" height="40" rx="4" fill="#f6fafd" stroke="#b9cee0" strokeWidth="2" />
      <rect x="12" y="12" width="7" height="40" rx="3" fill={BLUE} opacity="0.7" />
      <path d="M24 22h13M24 30h13M24 38h9" stroke="#bed2e2" strokeWidth="2" />
      <rect x="42" y="26" width="12" height="26" rx="3" fill="#eef6ff" stroke="#c9dcef" strokeWidth="2" />
      <path d="M45 32h6M45 38h6" stroke="#c9dcef" strokeWidth="2" />
    </g>
  );
}

const CATEGORY_ICON: Record<GearCategory, () => ReactElement> = {
  diagnostic: DiagnosticIcon,
  surgical: SurgicalIcon,
  protection: ProtectionIcon,
  badge: BadgeIcon,
  study: StudyIcon,
};

/* ---------- 具体装备图标 ---------- */

function gearShape(id: string, category: GearCategory): ReactElement {
  switch (id) {
    case 'stethoscope':
      return (
        <g>
          <path
            d="M20 16c0 14 5 20 5 28 0 8-5 14-5 18M44 16c0 14-5 20-5 28 0 8 5 14 5 18"
            fill="none"
            stroke={BLUE}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <circle cx="20" cy="14" r="3" fill={DEEP} />
          <circle cx="44" cy="14" r="3" fill={DEEP} />
          <circle cx="32" cy="46" r="8" fill="#eaf4ff" stroke={BLUE} strokeWidth="2.6" />
          <circle cx="32" cy="46" r="3.4" fill={BLUE} />
        </g>
      );

    case 'pulse-oximeter':
      return (
        <g>
          <rect x="14" y="26" width="30" height="16" rx="8" fill="#e6f2fc" stroke="#a9cbe6" strokeWidth="2.4" />
          <rect x="18" y="30" width="16" height="8" rx="4" fill="#ffffff" stroke="#c9dcef" strokeWidth="1.6" />
          <circle cx="44" cy="31" r="2.6" fill={BLUE} />
          <path d="M48 34q6 6 0 12" stroke={METAL} strokeWidth="2" fill="none" />
        </g>
      );

    case 'sphygmomanometer':
      return (
        <g>
          <rect x="8" y="34" width="22" height="18" rx="8" fill="#e8f2fb" stroke="#b9d4ea" strokeWidth="2.4" />
          <path
            d="M30 34c6 0 8-6 8-10"
            fill="none"
            stroke={METAL}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="44" cy="22" r="12" fill="#ffffff" stroke={METAL} strokeWidth="2.6" />
          <path d="M44 22V12M44 22l7 5" stroke={DEEP} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );

    case 'headlight-loupe':
      return (
        <g>
          <path d="M14 30c10-10 26-10 36 0" fill="none" stroke="#5b6b7e" strokeWidth="3" />
          <circle cx="32" cy="30" r="9" fill="#f4faff" stroke="#5b6b7e" strokeWidth="2.6" />
          <circle cx="32" cy="30" r="4" fill="#9ec6e8" />
          <path d="M40 34l8 8" stroke="#5b6b7e" strokeWidth="2.4" fill="none" />
          <path d="M15 20l6 4M49 20l-6 4" stroke="#c7d6e4" strokeWidth="2" fill="none" />
        </g>
      );

    case 'laryngoscope':
      return (
        <g>
          <path d="M22 50V26c0-6 6-10 12-10h10" fill="none" stroke="#4f6a86" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M44 16q10 4 6 16-3 8-11 6z" fill={STEEL} stroke="#9db0c3" strokeWidth="2" />
          <circle cx="24" cy="54" r="3.6" fill={METAL} />
        </g>
      );

    case 'towel-clip':
      return (
        <g>
          <path d="M26 54l6-20 8 2-6 20z" fill="#e8f0f8" stroke={METAL} strokeWidth="2" />
          <path d="M30 20c-4-6 2-12 8-10s6 8 0 11" fill="none" stroke={METAL} strokeWidth="2.4" />
          <circle cx="26" cy="55" r="2.6" fill={METAL} />
        </g>
      );

    case 'surgical-forceps':
    case 'tissue-forceps':
      return (
        <g stroke={METAL} strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M24 54l4-24 22-24" />
          <path d="M32 54l-2-24 22-24" />
          <path d="M50 6l4 5-6 3" stroke={STEEL} strokeWidth="2" />
        </g>
      );

    case 'suture-needle':
      return (
        <g>
          <path d="M20 54c-6-14 6-30 20-30" fill="none" stroke="#6b8aa6" strokeWidth="2.6" />
          <path d="M20 54q10 4 16-2t16 2" fill="none" stroke="#a7bccf" strokeWidth="1.6" />
          <path d="M40 24l4-6" stroke="#8ba3bb" strokeWidth="2.4" />
        </g>
      );

    case 'scalpel':
      return (
        <g transform="rotate(-8 32 32)">
          <rect x="12" y="36" width="30" height="7" rx="3.4" fill="#5f7183" />
          <path d="M42 39l12-6 0 12z" fill={STEEL} stroke="#8ba0b4" strokeWidth="1.6" />
        </g>
      );

    case 'surgical-scissors':
      return (
        <g stroke="#4f6a86" strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M22 16l14 28" />
          <path d="M42 16l-14 28" />
          <circle cx="18" cy="50" r="5" />
          <circle cx="46" cy="50" r="5" />
        </g>
      );

    case 'needle-holder':
      return (
        <g>
          <g stroke="#4f6a86" strokeWidth="2.8" fill="none" strokeLinecap="round">
            <path d="M20 52l8-22" />
            <path d="M34 52l-4-22" />
            <circle cx="18" cy="55" r="4" />
            <circle cx="34" cy="55" r="4" />
          </g>
          <path d="M36 18l14-6" stroke={METAL} strokeWidth="2.2" />
        </g>
      );

    case 'retractor':
      return (
        <g stroke={METAL} strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M28 50V18" />
          <path d="M28 18h12q4 0 4 4v6" />
          <path d="M20 50h16" strokeWidth="4" />
        </g>
      );

    case 'hemostat':
      return (
        <g stroke="#4f6a86" strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M22 14l10 26" />
          <path d="M34 14l-8 26" />
          <circle cx="18" cy="46" r="4.6" />
          <circle cx="32" cy="46" r="4.6" />
          <path d="M42 20l8 6M42 26l8 2" stroke={STEEL} strokeWidth="2" />
        </g>
      );

    case 'mask':
      return (
        <g>
          <path d="M12 24q20-6 40 0l-5 20q-15 6-30 0z" fill="#eaf5fd" stroke="#a9cbe6" strokeWidth="2.4" />
          <path d="M12 24q0 9 5 13M52 24q0 9-5 13" stroke="#c2ddf0" strokeWidth="2" fill="none" />
          <path d="M18 36q14 4 28 0" stroke="#c2ddf0" strokeWidth="1.8" fill="none" />
        </g>
      );

    case 'n95-goggles':
      return (
        <g>
          <path d="M12 40q20-6 40 0l-5 16q-15 5-30 0z" fill="#eaf5fd" stroke="#a9cbe6" strokeWidth="2" />
          <g stroke={BLUE} strokeWidth="2.6">
            <ellipse cx="24" cy="22" rx="10" ry="8" fill="#dcecf9" />
            <ellipse cx="40" cy="22" rx="10" ry="8" fill="#dcecf9" />
            <path d="M34 22h-0.5" />
          </g>
          <path d="M14 21q-6 1-8 4M50 21q6 1 8 4" stroke={BLUE} strokeWidth="2.2" fill="none" />
        </g>
      );

    case 'hazmat-suit':
      return (
        <g>
          <path
            d="M32 8c9 0 15 6 15 13 0 4-3 6-3 6-2-5-6-8-12-8s-10 3-12 8c0 0-3-2-3-6 0-7 6-13 15-13z"
            fill="#eef6fd"
            stroke="#c9dcef"
            strokeWidth="2"
          />
          <path d="M14 26h36v22q0 8-8 8H22q-8 0-8-8z" fill="#f3f8fd" stroke="#c9dcef" strokeWidth="2.4" />
          <path d="M32 27v28" stroke="#d9e7f3" strokeWidth="1.8" />
        </g>
      );

    case 'badge-intern':
    case 'badge-attending':
    case 'badge-director': {
      const color =
        id === 'badge-director' ? '#e0a63a' : id === 'badge-attending' ? '#8b6bd6' : BLUE;
      return (
        <g>
          <path d="M24 6l6 16M40 6l-6 16" stroke={color} strokeWidth="2.8" fill="none" />
          <rect x="16" y="22" width="32" height="34" rx="6" fill="#ffffff" stroke="#cfe0f2" strokeWidth="2" />
          <rect x="16" y="22" width="32" height="10" rx="6" fill={color} />
          <circle cx="32" cy="42" r="6.4" fill="#eef4fb" stroke={color} strokeWidth="1.8" />
          <path d="M22 54h16M22 58h10" stroke="#dbe5ef" strokeWidth="2" />
        </g>
      );
    }

    case 'notebook':
      return (
        <g>
          <rect x="12" y="10" width="36" height="44" rx="4" fill="#f6fafd" stroke="#b9cee0" strokeWidth="2.4" />
          <rect x="12" y="10" width="8" height="44" rx="3" fill={BLUE} opacity="0.72" />
          <path d="M26 24h16M26 33h16M26 42h10" stroke="#bed2e2" strokeWidth="2.2" />
        </g>
      );

    case 'tablet':
      return (
        <g>
          <rect x="14" y="8" width="34" height="48" rx="6" fill="#3f5872" stroke="#2d4257" strokeWidth="2" />
          <rect x="18" y="14" width="26" height="34" rx="3" fill="#dcebf8" />
          <path d="M22 22h18M22 29h18M22 36h12" stroke="#9dbdd8" strokeWidth="2" />
        </g>
      );

    case 'dual-screen':
      return (
        <g>
          <rect x="6" y="20" width="26" height="20" rx="3" fill="#3f5872" />
          <rect x="9" y="23" width="20" height="14" rx="2" fill="#8ec0ea" />
          <rect x="34" y="20" width="24" height="20" rx="3" fill="#3f5872" />
          <rect x="37" y="23" width="18" height="14" rx="2" fill="#8ec0ea" />
          <path d="M18 44v5M46 44v5" stroke="#4f6a86" strokeWidth="2.4" />
          <path d="M12 50h12M40 50h12" stroke="#8ba3bb" strokeWidth="2.4" />
        </g>
      );

    default:
      return CATEGORY_ICON[category]();
  }
}

/* ---------- 导出 ---------- */

export default function GearIcon({ id, size = 40, className }: IconProps) {
  const category = (id as GearCategory) in CATEGORY_ICON ? (id as GearCategory) : 'diagnostic';
  return (
    <svg
      className={`${styles.icon} ${className ?? ''}`}
      style={{ width: size, height: size }}
      viewBox="0 0 64 64"
      role="img"
      aria-label={id}
      xmlns="http://www.w3.org/2000/svg"
    >
      {gearShape(id, category)}
    </svg>
  );
}

export function CategoryIcon({
  id,
  size = 36,
  className,
}: {
  id: GearCategory;
  size?: number;
  className?: string;
}) {
  const Shape = CATEGORY_ICON[id];
  return (
    <svg
      className={`${styles.icon} ${className ?? ''}`}
      style={{ width: size, height: size }}
      viewBox="0 0 64 64"
      role="img"
      aria-label={id}
      xmlns="http://www.w3.org/2000/svg"
    >
      <Shape />
    </svg>
  );
}

/** 金币图标（替代原来的 🪙） */
export function CoinIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      className={styles.coin}
      style={{ width: size, height: size }}
      viewBox="0 0 24 24"
      role="img"
      aria-label="金币"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="12" cy="12" r="10" fill="#f7d071" stroke="#dda93c" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="6.6" fill="#ffe9a8" />
      <path d="M12 8v8M9.4 12h5.2" stroke="#c98f27" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
