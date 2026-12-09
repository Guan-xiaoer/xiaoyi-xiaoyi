const { contextBridge } = require('electron');

// 只暴露环境标识，不向页面开放文件系统或 Node 能力
contextBridge.exposeInMainWorld('medpetDesktop', {
  isDesktop: true,
  platform: process.platform,
});
