/* ============================================================
 * router.tsx —— 路由结构（react-router-dom v6）
 *
 * 结构：
 *   /                       → 重定向 /home
 *   /home /codex /shop /me  → 顶层五页
 *   /quiz                   → 章节列表
 *   /quiz/:chapterId        → 答题页（chapterId 编码后传入）
 *
 * 说明：/ 与通配路径统一跳 /home，避免刷新后落到空页。
 * ============================================================ */

import { createBrowserRouter, Navigate } from 'react-router-dom';
import App from './App';
import ChapterList from './pages/Quiz/ChapterList';
import QuizPage from './pages/Quiz/QuizPage';
import Home from './pages/Home/Home';
import Codex from './pages/Codex/Codex';
import Shop from './pages/Shop/Shop';
import Me from './pages/Me/Me';

export { quizPath, decodeChapterParam, encodeChapterParam } from './lib/route';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Navigate to="/home" replace /> },
      { path: 'home', element: <Home /> },
      { path: 'codex', element: <Codex /> },
      { path: 'shop', element: <Shop /> },
      { path: 'me', element: <Me /> },
      {
        path: 'quiz',
        children: [
          { index: true, element: <ChapterList /> },
          { path: ':chapterId', element: <QuizPage /> },
          // __review__ 也走同一路由：/quiz/__review__
        ],
      },
      // 未知路径回收，不做 404 页
      { path: '*', element: <Navigate to="/home" replace /> },
    ],
  },
]);
