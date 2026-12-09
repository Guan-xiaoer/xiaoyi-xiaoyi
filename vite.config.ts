import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// vite-plugin-pwa 的 workbox-build 走的是 CJS require；
// 在 ESM 配置进程里把 require 挂到全局，避免 “Dynamic require is not supported”。
(globalThis as unknown as { require: NodeRequire }).require = createRequire(import.meta.url);

/**
 * 应用版本号唯一来源 = package.json 的 version。
 * 构建时注入成全局常量 __APP_VERSION__（见 src/vite-env.d.ts 的声明），
 * 版本检查时用它和 version.json 里的线上版本做比较。
 * 发版务必同时改 package.json.version 与 android/app/build.gradle 的 versionName/versionCode。
 */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: false,
      includeAssets: ['favicon.svg', 'icons/*.png', 'manifest.webmanifest'],
      workbox: {
        // 题库 4MB 走运行时 fetch，不打进 precache，避免安装包膨胀与首装卡顿
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/data\//],
      },
    }),
  ],
  build: {
    target: 'es2020',
    // 207 张卡片图必须各自落成独立文件，不能被压成 data URI 塞进主 JS：
    // 1) 只有点亮卡才按需加载，首屏更轻；2) Capacitor WebView 直接读本地资源更稳。
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
});
