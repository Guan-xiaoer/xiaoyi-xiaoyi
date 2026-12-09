import { NavLink } from 'react-router-dom';
import UiIcon, { type UiIconName } from '../UiIcon/UiIcon';
import styles from './TabBar.module.css';

interface TabItem {
  to: string;
  label: string;
  icon: UiIconName;
  /** true = 精确匹配（顶层页）；false = 前缀匹配（/quiz/:chapterId 也算刷题） */
  exact: boolean;
}

const TABS: TabItem[] = [
  { to: '/quiz', label: '刷题', icon: 'quiz', exact: false },
  { to: '/home', label: '主页', icon: 'home', exact: true },
  { to: '/codex', label: '图鉴', icon: 'codex', exact: true },
  { to: '/shop', label: '商店', icon: 'shop', exact: true },
  { to: '/me', label: '我的', icon: 'me', exact: true },
];

/**
 * 底部固定 TabBar
 * - 固定定位 + left:50% / translateX(-50%)，保证宽屏时与 720px 内容区对齐
 * - padding-bottom 叠加 --safe-bottom，适配 iPhone 底部小黑条
 * - 当前 Tab 用 NavLink 的 isActive 高亮
 */
export default function TabBar() {
  return (
    <nav className={styles.bar} aria-label="主导航">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.exact}
          className={({ isActive }) =>
            [styles.item, isActive ? styles.itemActive : ''].filter(Boolean).join(' ')
          }
        >
          <span className={styles.icon} aria-hidden="true">
            <UiIcon name={tab.icon} size={21} />
          </span>
          <span className={styles.label}>{tab.label}</span>
          <span className={styles.dot} aria-hidden="true" />
        </NavLink>
      ))}
    </nav>
  );
}
