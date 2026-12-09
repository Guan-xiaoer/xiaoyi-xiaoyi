# 小医小医 · 医学刷题 + 桌面宠物

面向医学生的刷题 App，把病理 / 病理生理学的题库做成「刷题养小人」：做题涨经验，经验换装备，
装备给题目经验加成。React 18 + Vite + TypeScript 做界面，Capacitor 6 打包成 Android App。

## 下载

- Android：[medpet-v1.7.0-debug.apk](https://github.com/Guan-xiaoer/xiaoyi-xiaoyi/releases/download/v1.7.0/medpet-v1.7.0-debug.apk)（14.8 MB，Android 7.0+，debug 签名）
- Windows：[MedPet-Windows-0.1.0.exe](https://github.com/Guan-xiaoer/xiaoyi-xiaoyi/releases/download/v1.7.0/MedPet-Windows-0.1.0.exe)（72.5 MB，免安装）

历史版本与更新说明见 [Releases](https://github.com/Guan-xiaoer/xiaoyi-xiaoyi/releases)。

## 功能

- **题库**：病理学、病理生理学等科目按章节组织，支持单选 / 多选 / 判断 / 名词解释等题型筛选；题库走异步加载，首屏不受体积拖累
- **宠物小人**：真实 Q 版立绘 + 纸娃娃换装，呼吸 / 摇晃动效
- **装备系统**：23 件装备分 5 类（诊断器械、基础手术器械、防护用品、身份胸牌、学习工具），
  类内取最高、跨类相加，总加成封顶 +50%，只作用于题次经验
- **知识卡片图鉴**：200+ 张病理 / 病理生理学知识卡，按点亮进度解锁
- **错题 / 复习**：错题自动归档，支持按章节回看
- **数据本地化**：Dexie(IndexedDB) 存做题记录、装备状态、成就，不依赖后端

## 目录结构

```
src/                  React 源码
  components/         PetArt 立绘、PetGearOverlay 装备贴图层、PetFloat 悬浮小人、EquipmentPanel 装备间…
  data/               gear.json 装备表、题库索引
  lib/                gear.ts 加成计算、petGear.ts 槽位、gearVisuals.ts 装备外观配置表…
  pages/              Home 主页、Quiz 刷题、Cards 图鉴…
public/               静态资源（题库 JSON、装备贴图 assets/gear/*.webp、图标）
tools/                build-gear-assets.py —— 装备立绘去背 + 归一化脚本
scripts/              题库抓取与整理脚本
electron/             Windows 桌面外壳
android/              Capacitor 原生工程（构建产物不入库）
releases/             打包好的 APK
```

## 本地开发

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # 类型检查 + 生产构建，产物在 dist/
npm run preview    # 预览 dist/
```

## 打 Android 包

```bash
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug     # macOS / Linux 用 ./gradlew assembleDebug
# 产物：android/app/build/outputs/apk/debug/app-debug.apk
```

需要 JDK 17，`JAVA_HOME` 指向它。工程用的是 Gradle 8.2.1，最高只支持到 JDK 19，换 JDK 21 会直接构建失败。

发版要同时改两个地方：`package.json` 的 `version`、`android/app/build.gradle` 的 `versionName` / `versionCode`。

## 装备贴图怎么来的

`releases` 里的版本用的是真实立绘贴图，不是 SVG 画的挂件。素材处理全流程在 `tools/build-gear-assets.py`：

1. `rembg`（isnet-anime 模型）去背 —— 3D 卡通人物专用，白大褂不会被误抠
2. 头顶锚点定位人物中轴，固定缩放 `1077/1395` 保证换装时小人尺寸不跳
3. 落到 1120×1140 透明画布（人物头顶 y=19、中轴居中），前端统一用
   `left:-37.5% / top:0 / width:175%` 叠在立绘上

单件装备的位置微调只改 `src/lib/gearVisuals.ts` 里的 `GEAR_VISUALS` 表。

## 版本

| 版本 | 内容 |
| --- | --- |
| 1.7.0 | 23 件装备全部换成真实立绘贴图（新增防护服 / N95+护目镜 / 口罩三件），彻底移除 SVG 挂件 |
| 1.6.0 | 装备层改为真实图片贴图，新增 `GEAR_VISUALS` 外观配置表 |
| 1.5.x | 纸娃娃换装、卡片图鉴、题库更新 |

安装包见 `releases/`，Android 7.0 及以上可直接安装（debug 签名）。