import type { ReactElement } from 'react';

export type UiIconName =
  | 'quiz'
  | 'home'
  | 'codex'
  | 'shop'
  | 'me'
  | 'bolt'
  | 'flame'
  | 'pin'
  | 'check'
  | 'trophy';

/* 统一 24×24 坐标系，线性图标用 stroke，实心图标（闪电/火苗）单独 fill */
const SHAPES: Record<UiIconName, ReactElement> = {
  quiz: (
    <>
      <path d="M4.6 6.4h8.6M4.6 11h6M4.6 15.4h4.4" />
      <path d="M14.2 15.4l4.2-4.2 2.2 2.2-4.2 4.2h-2.2z" />
    </>
  ),
  home: (
    <>
      <path d="M4 11.2 12 4l8 7.2" />
      <path d="M6.3 10.2v8.8h11.4v-8.8" />
      <path d="M9.9 19v-5h4.2V19" />
    </>
  ),
  codex: (
    <>
      <rect x="8.2" y="4" width="11.4" height="13" rx="2" />
      <rect x="4.2" y="7.2" width="11.4" height="13" rx="2" />
    </>
  ),
  shop: (
    <>
      <path d="M5.4 9.4h13.2l-1 9.6a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z" />
      <path d="M9 9.4V8a3 3 0 0 1 6 0v1.4" />
    </>
  ),
  me: (
    <>
      <circle cx="12" cy="8.2" r="3.5" />
      <path d="M5.6 19.4c0-3.5 2.8-5.6 6.4-5.6s6.4 2.1 6.4 5.6" />
    </>
  ),
  bolt: <path d="M13.6 3 6 13.4h5l-1.6 7.6 7.6-10.6h-5z" fill="currentColor" stroke="none" />,
  flame: (
    <path
      d="M12 3.4c.7 3-2.8 4.6-2.8 7.6a5.2 5.2 0 0 0 10.4 0c0-2.2-1.2-3.6-2.1-4.8-.4 1.2-1.2 1.8-2 1.9.9-2.2-.7-3.9-1.5-4.7z"
      fill="currentColor"
      stroke="none"
    />
  ),
  pin: <path d="M6.6 4.4h10.8v15l-5.4-3.3-5.4 3.3z" />,
  check: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M8.4 12.3l2.6 2.7 5-5.3" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5.2a4 4 0 0 1-8 0z" />
      <path d="M8 5.4H5.6a2.5 2.5 0 0 0 2.5 2.5M16 5.4h2.4a2.5 2.5 0 0 1-2.5 2.5" />
      <path d="M12 13.2v3.2M9 19.2h6" />
    </>
  ),
};

export default function UiIcon({
  name,
  size = 18,
  className,
}: {
  name: UiIconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flex: '0 0 auto' }}
    >
      {SHAPES[name]}
    </svg>
  );
}
