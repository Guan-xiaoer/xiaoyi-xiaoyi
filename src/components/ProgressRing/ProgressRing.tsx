import styles from './ProgressRing.module.css';

interface ProgressRingProps {
  /** 外径 px */
  size?: number;
  /** 环宽 px */
  strokeWidth?: number;
  /** 已做比例 0~1 */
  progress: number;
  /** 正确率 0~1（<60% 自动转红） */
  accuracy: number;
  /** 指定颜色（覆盖默认规则） */
  color?: string;
  /** 中心文本，默认显示 progress 百分比 */
  label?: string;
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/**
 * 纯 SVG 进度环（零依赖）
 * - 底环灰色轨道 + 上层彩色弧表示「已做」比例
 * - 正确率 < 60% 时弧色转 --color-error，否则 --color-primary
 * - 中心显示已做百分比
 */
export default function ProgressRing({
  size = 56,
  strokeWidth = 6,
  progress,
  accuracy,
  color,
  label,
}: ProgressRingProps) {
  const p = clamp01(progress);
  const a = clamp01(accuracy);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * p;

  const strokeColor = color ?? (a < 0.6 ? 'var(--color-error)' : 'var(--color-primary)');
  const text = label ?? `${Math.round(p * 100)}%`;

  return (
    <div
      className={styles.wrap}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`已做 ${Math.round(p * 100)}%，正确率 ${Math.round(a * 100)}%`}
    >
      <svg
        className={styles.svg}
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={strokeWidth}
        />
        {p > 0 && (
          <circle
            className={styles.arc}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference - dash}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>

      <span
        className={styles.text}
        aria-hidden="true"
        style={{ fontSize: Math.max(10, Math.round(size * 0.22)) }}
      >
        {text}
      </span>
    </div>
  );
}
