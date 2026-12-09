import { Capacitor } from '@capacitor/core';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import UpdateToast from './components/UpdateToast/UpdateToast';
import AppUpdateGate from './components/UpdateModal/AppUpdateGate';
import { router } from './router';
import { initStorage } from './lib/storage';
import { startAutoUpdateCheck } from './lib/appUpdate';
import { bindApplyUpdate, markNeedRefresh, markOfflineReady } from './pwa/updateStore';
import './styles/global.css';

// 数据库预热（补齐 profile / settings / schemaVersion 默认行），不阻塞首屏
void initStorage();

/* ============================================================
 * PWA 注册（vite.config.ts 中 registerType: 'prompt'）
 *
 * PWA 更新不会清除 IndexedDB，数据随站点 Origin 保留：
 *   - Service Worker 的变化只影响 Cache Storage 与页面内存；
 *   - 浏览器不会因为 SW 更新、skipWaiting 或页面 reload 而删除 IndexedDB；
 *   - 刷题进度、经验、金币、卡片、错题、装备、成就全部安全；
 *   - 只有用户手动「清除站点数据」，或换 Origin（域名 / 端口 / 协议）才会丢档。
 * 因此这里不做任何备份或迁移动作，也不需要提示「更新会丢数据」。
 * ============================================================ */

/** 每小时主动检查一次新版本；用户长时间挂着页面也能收到提示 */
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * 只在浏览器环境注册 Service Worker。
 *
 * Capacitor 里前端资源由 WebView 直接从 https://localhost 本地加载，
 * 再挂一层 SW 只会读到过期缓存、并且和原生返回键/深链没有协同关系，
 * 所以原生包里直接跳过注册，UpdateToast 也就不会出现。
 * IndexedDB 在两种环境下是同一套代码，数据不受这段逻辑影响。
 */
function setupServiceWorker(): void {
  // 原生 App 与 Windows 桌面版都从本地资源加载，不需要浏览器缓存更新机制
  if (Capacitor.isNativePlatform() || 'medpetDesktop' in window) return;

  const updateSW = registerSW({
    // 立即注册，不等 load 事件，冷启动即可命中缓存
    immediate: true,
    onNeedRefresh() {
      // 有新版本：交给 UpdateToast 提示，绝不自动 reload
      markNeedRefresh();
    },
    onOfflineReady() {
      // 首次缓存完成，可离线使用
      markOfflineReady();
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      window.setInterval(() => {
        void registration.update();
      }, UPDATE_CHECK_INTERVAL_MS);
    },
    onRegisterError(error) {
      console.warn('[PWA] Service Worker 注册失败：', error);
    },
  });

  // 把 updateSW 交给状态模块，供「立即更新」按钮调用（参数 true = 激活后 reload）
  bindApplyUpdate((reloadPage = true) => updateSW(reloadPage));
}

setupServiceWorker();

/*
 * APK 专用：拉线上 version.json 比对包内版本。
 * 内部已判断 Capacitor.isNativePlatform()，网页版/桌面版直接返回；
 * 每天最多一次，静默执行（失败只打 console，不打扰用户）。
 */
startAutoUpdateCheck();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('未找到 #root 节点，请检查 index.html');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <RouterProvider router={router} />
    <UpdateToast />
    <AppUpdateGate />
  </React.StrictMode>,
);
