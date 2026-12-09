import type { Attributes } from '../../types';
import styles from './RadarChart.module.css';

interface RadarChartProps {
  /** 三维属性值（0~100，超出自动裁剪） */
  values: Attributes;
  /** 画布渲染宽度 px（viewBox 固定 240） */
  size?: number;
  /** 满值基准，默认 100 */
  max?: number;
  /** 主色（默认取全局 --color-primary） */
  color?: string;
}

/** 三根轴：顶（知识）/ 右下（临床）/ 左下（科研） */
const AXES = [
  { key: 'knowledge' as const, label: '知识', angle: -90 },
  { key: 'clinical' as const, label: '临床', angle: 30 },
  { key: 'research' as const, label: '科研', angle: 150 },
] as const;

const VIEW = 240;
const CX = 120;
const CY = 116;
const R = 74;
/** 网格环比例（4 圈） */
const RINGS = [0.25, 0.5, 0.75, 1];

function polar(angleDeg: number, radius: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: CX + radius * Math.cos(rad),
    y: CY + radius * Math.sin(rad),
  };
}

/** 某个比例的等边三角形顶点串 */
function ringPoints(ratio: number): string {
  return AXES.map((axis) => {
    const p = polar(axis.angle, R * ratio);
    return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  }).join(' ');
}

/** 轴标签位置（顶轴居中，左右轴分别左/右对齐） */
function labelLayout(angle: number): { x: number; y: number; anchor: 'middle' | 'start' | 'end' } {
  const p = polar(angle, R + 22);
  if (angle === -90) return { x: p.x, y: p.y - 2, anchor: 'middle' };
  return { x: p.x, y: p.y + 2, anchor: angle === 30 ? 'start' : 'end' };
}

/**
 * 纯 SVG 三轴雷达图（零依赖）
 * - 4 圈背景网格 + 3 根轴线
 * - 填充多边形 + 顶点圆点
 * - 轴外侧显示「维度名 / 数值」
 */
export default function RadarChart({ values, size = 240, max = 100, color }: RadarChartProps) {
  const m = max > 0 ? max : 100;
  const clamp = (v: number): number => {
    const n = Number.isFinite(v) ? v : 0;
    return Math.min(1, Math.max(0, n / m));
  };

  const ratios = {
    knowledge: clamp(values.knowledge),
    clinical: clamp(values.clinical),
    research: clamp(values.research),
  };

  const shapePoints = AXES.map((axis) => {
    const p = polar(axis.angle, R * ratios[axis.key]);
    return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  }).join(' ');

  const stroke = color ?? 'var(--color-primary)';

  return (
    <div className={styles.wrap}>
      <svg
        className={styles.svg}
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        style={{ maxWidth: size }}
        role="img"
        aria-label={`知识 ${Math.round(values.knowledge)}，临床 ${Math.round(
          values.clinical,
        )}，科研 ${Math.round(values.research)}（满分 ${m}）`}
      >
        {/* 背景网格 */}
        {RINGS.map((ratio) => (
          <polygon
            key={ratio}
            points={ringPoints(ratio)}
            fill={ratio === 1 ? 'rgba(74, 144, 217, 0.04)' : 'none'}
            stroke="var(--color-border)"
            strokeWidth={ratio === 1 ? 1.2 : 0.8}
          />
        ))}

        {/* 轴线 */}
        {AXES.map((axis) => {
          const p = polar(axis.angle, R);
          return (
            <line
              key={axis.key}
              x1={CX}
              y1={CY}
              x2={p.x}
              y2={p.y}
              stroke="var(--color-border)"
              strokeWidth={0.8}
            />
          );
        })}

        {/* 数据多边形 */}
        <polygon
          points={shapePoints}
          fill={stroke}
          fillOpacity={0.18}
          stroke={stroke}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />

        {/* 顶点圆点 */}
        {AXES.map((axis) => {
          const p = polar(axis.angle, R * ratios[axis.key]);
          return (
            <circle
              key={axis.key}
              cx={p.x}
              cy={p.y}
              r={3.4}
              fill={stroke}
              stroke="#ffffff"
              strokeWidth={1}
            />
          );
        })}

        {/* 轴标签 + 数值 */}
        {AXES.map((axis) => {
          const layout = labelLayout(axis.angle);
          return (
            <g key={axis.key}>
              <text
                className={styles.axisLabel}
                x={layout.x}
                y={layout.y}
                textAnchor={layout.anchor}
              >
                {axis.label}
              </text>
              <text
                className={styles.axisValue}
                x={layout.x}
                y={layout.y + 15}
                textAnchor={layout.anchor}
              >
                {Math.round(values[axis.key])}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
