/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/**
 * 构建时由 vite.config.ts 的 define 注入（值来自 package.json 的 version）。
 * 类型声明放在这里，src 下任何文件都能直接读到，不必 import。
 */
declare const __APP_VERSION__: string;