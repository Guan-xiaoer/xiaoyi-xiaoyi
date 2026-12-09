import { Outlet, useLocation } from 'react-router-dom';
import PetFloat from './components/PetFloat/PetFloat';
import TabBar from './components/TabBar/TabBar';
import styles from './App.module.css';

/**
 * 应用外壳：
 *   1. 内容区限制 max-width: 720px 并居中（宽屏两侧留白）
 *   2. 主内容底部预留 TabBar 高度 + 安全区，滚动到底不被遮挡
 *   3. 子页面由 <Outlet /> 渲染
 */
export default function App() {
  const location = useLocation();
  // 刷题相关路由（/quiz 与 /quiz/:chapterId）不显示悬浮小人，避免遮挡题目和选项。
  const isQuizRoute =
    location.pathname === '/quiz' || location.pathname.startsWith('/quiz/');

  return (
    <div className={styles.shell}>
      <main className={styles.main}>
        <Outlet />
      </main>
      {!isQuizRoute && <PetFloat />}
      <TabBar />
    </div>
  );
}
