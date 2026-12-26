# 拾光收纳箱 · Cozy Pack 编码规范

> 本文档结合本项目技术栈（**原生 HTML5 Canvas 2D + Vanilla ES Modules + CSS + Web Audio API + Capacitor Android**）与社区优质实践制定，旨在保持代码清晰、性能稳定、易于扩展。

## 参考来源

- [`airbnb/javascript`](https://github.com/airbnb/javascript) — JS 语法、格式、模块化与注释约定
- [`google/styleguide`](https://github.com/google/styleguide) — `jsguide` / `htmlcssguide` 命名、JSDoc 与 CSS 自定义属性规范
- [`ryanmcdermott/clean-code-javascript`](https://github.com/ryanmcdermott/clean-code-javascript) — 函数单一职责、无副作用、高内聚与低耦合
- [`KilledByAPixel/LittleJS`](https://github.com/KilledByAPixel/LittleJS) & [Phaser](https://phaser.io) — 游戏循环生命周期（`update(dt)` / `render()`）分层约定
- [MDN Canvas 2D 性能优化指南](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas) — rAF、DPR、离屏缓存与渲染状态批处理

---

## 1. 文件与目录命名

| 类型 | 命名规则 | 示例 | 说明 |
| --- | --- | --- | --- |
| JS 模块（工具 / 逻辑 / 渲染） | `kebab-case.js`（单词保持全小写） | `game.js`、`levels.js`、`daily.js`、`vfx.js` | 与现有 `src/` 一致，跨 Windows / Linux / Android 大小写安全 |
| Node 构建脚本 | `kebab-case.mjs` | `build-www.mjs` | 显式声明 ES Module |
| 样式表 | `kebab-case.css` | `styles.css`、`vfx.css` | 全局变量与基础样式集中在 `styles.css` |
| HTML 入口 | 全小写 | `index.html` | 单页入口 |
| 文档 | `UPPER_SNAKE_CASE.md` | `README.md`、`docs/CODING_STANDARDS.md` | 仓库级约定文档统一大写 |
| Android 原生类 | `PascalCase.java` | `MainActivity.java` | 遵循 Java 标准命名 |
| 静态资源（若后续新增） | `kebab-case` | `assets/icons/tray-icon.svg` | 禁止空格与中文文件名 |

### 目录与同步约定

- **所有前端运行时代码放在 `src/` 下**：[build-www.mjs](../build-www.mjs) 当前同步 `index.html`、`styles.css` 与 `src/`；新增根目录资源目录时必须同步更新该脚本。
- **单个文件尽量控制职责与体积**：
  - 核心逻辑模块建议控制在 **400～600 行**内；超过 **800 行**时应评估按职责拆分子模块（如将 `src/art.js` 的插画绘制表或 `src/game.js` 的手册 UI 拆出）。
  - 纯数据配置（如 `LEVELS`、插画描述表）与算法/控制逻辑分文件存放，避免互相混杂。

---

## 2. 函数命名

统一使用 **`lowerCamelCase`**，采用 **动词（或动词短语）+ 名词**，名副其实，禁止无意义缩写。

### 推荐语义前缀

| 语义 | 前缀 | 项目示例 |
| --- | --- | --- |
| 读取 / 计算（尽量纯函数） | `get` / `compute` / `evaluate` / `resolve` | `getShapeSize`、`computeDailyStreak`、`evaluateRuleWithCells`、`resolveSceneFromLevel` |
| 布尔判定（返回 `boolean`） | `is` / `has` / `can` / `are` | `isBlocked`、`canPlace`、`areCellsAdjacent` |
| 转换 / 归一化 | `normalize` / `format` / `rotate` | `normalizeBlock`、`formatShortDate`、`rotateCells` |
| 创建 / 生成 | `create` / `generate` / `build` | `createRng`、`generateCozyLevel` |
| 渲染 / 绘制 | `draw` / `render` / `paint` | `drawStorageBox`、`drawPiece`、`renderRules`、`renderPieceThumbnail` |
| 状态同步 / 界面更新 | `sync` / `update` / `refresh` / `apply` | `syncAudioButtons`、`updateHud`、`applyLevelObject` |
| 交互 / 事件钩子 | `on` / `handle` | `onDragStart`、`onPiecePlaced`、`handleNavigateBack` |
| 清理 / 销毁 | `clear` / `reset` / `stop` | `clearWinTimers`、`stopBgm` |
| 加载 / 持久化 | `load` / `save` | `loadProgress`、`saveProgress` |

### 函数设计原则

- **单一职责**：一个函数只做一件事。若函数同时在做“规则校验 + 音效 + VFX + DOM 更新 + 存档”，应拆分核心判定与副作用协调（参考 `clean-code-javascript`）。
- **控制参数数量**：位置参数建议 **≤ 3 个**；超过时改为 **解构配置对象**，并提供合理默认值：
  ```js
  // Good
  export function generateCozyLevel({ mode = "daily", dateKey = getTodayDateKey(), seed = null } = {}) {}

  // Avoid
  export function generateCozyLevel(mode, dateKey, seed, cols, rows, hasCat) {}
  ```
- **不要用前导下划线 `_` 伪装私有成员**：新代码优先使用 ES Module 未导出函数或类私有字段 `#field` / `#method`（参考 `airbnb/javascript`）。
  - *现状兼容*：[audio.js](../src/audio.js) 已有历史 `_` 前缀方法，仅在重构该模块时一并迁移为 `#` 私有方法，平时避免扩大扩散。

---

## 3. 变量与常量命名

| 类别 | 规则 | 示例 |
| --- | --- | --- |
| 普通变量、参数、属性 | `lowerCamelCase` | `cellSize`、`placedCount`、`lastPlacedCount` |
| 类 / 构造函数 | `PascalCase` | `CozyVfx`、`CozyAudio`、`CozyHaptics` |
| 模块级不可变常量 | `UPPER_SNAKE_CASE` | `STORAGE_KEY`、`MAX_UNDO_STEPS`、`DAILY_THEMES` |
| 布尔变量 | `is` / `has` / `can` / `should` / `done` 开头 | `isPortrait`、`isDaily`、`doneToday`、`levelWon` |
| 集合 / 映射 | 明确复数或后缀 `Map` / `Set` / `Stack` / `List` | `pieces`、`undoStack`、`blockedSet`、`worldMap` |
| DOM 元素引用 | `el*`（容器/展示）或 `btn*`（按钮） | `elStoryStrip`、`elWinOverlay`、`btnRotate`、`btnHint` |
| 单位后缀（存在多坐标系时） | 明确单位 | `angleRad`、`delayMs`、`durationSec`、`cssSize` |
| CSS 自定义属性 | `--kebab-case`（语义化命名） | `--bg-cream`、`--ink-soft`、`--accent-matcha` |
| CSS 类名 | `kebab-case`（状态类用 `is-*` / 明确修饰词） | `.tool-dock`、`.rule-chip.is-ok`（或沿用现有 `.ok`/`.warn`） |
| `window` 全局桥接（仅跨端必需） | 显式命名空间前缀 | `window.__cozyHandleBack` |

### 避免的写法

- 禁止无语义单字母变量（仅循环下标 `i`、`j`、简单数学坐标 `x`、`y`、`dx`、`dy`、`r`、`dt` 可用）。
- 禁止 `const self = this;`，统一使用箭头函数。
- 禁止魔法数字直接散落在逻辑中，如触屏抬高阈值、双击间隔、粒子上限等应提取为命名常量：
  ```js
  // Good
  const DOUBLE_CLICK_MS = 340;
  const MAX_UNDO_STEPS = 40;
  const MAX_PARTICLES = 240;
  ```
- **区分不同 ID 空间**：旋转对称判定、图鉴去重与插画匹配时，统一使用显式字段（例如 `piece.baseId ?? piece.id`），禁止靠正则截断字符串猜测业务含义。

---

## 4. 注释规范

- **语言**：项目业务注释、JSDoc、文案统一使用**简体中文**；专有名词、API 名与 `TODO` / `FIXME` 保持英文。
- **解释“为什么（Why）”，而不是复述“是什么（What）”**：
  ```js
  // Good：解释触屏抬高和阻尼原因
  // 触屏拖拽时按移动距离平滑抬高物件，避免手指遮挡小方块与目标格
  if (drag.isTouch && drag.moved) {
    drag.touchLift = drag.maxTouchLift * Math.min(1, (dist - 6) / 22);
  }

  // Avoid：逐行翻译代码
  // 把 rot 加 1 后对 4 取模
  const newRot = (p.rot + 1) % 4;
  ```
- **单行注释**：使用 `//`，放在目标代码**上一行**，除非是块首行否则前方留一个空行。
- **导出 API 与复杂数据结构使用 JSDoc（`/** ... */`）**：为所有新导出函数及返回对象补充 `@param` / `@returns`（参考 `google/styleguide`），在无 TypeScript 环境下也能提供 IDE 智能提示与类型约束。
  ```js
  /**
   * 判定物件在给定网格位置与朝向下是否可放入收纳箱。
   *
   * @param {string} pieceId 当前待放置物件 ID
   * @param {number} gx 目标网格左上角列坐标
   * @param {number} gy 目标网格左上角行坐标
   * @param {Array<[number, number]>} cells 旋转并归一化后的局部格坐标
   * @returns {boolean} 是否不越界、不与障碍及其他物件重叠
   */
  export function canPlace(pieceId, gx, gy, cells) { ... }
  ```
- **标记注释**：
  - `// TODO:` 待补全功能或规划中的拆分点
  - `// FIXME:` 已知问题、边界缺陷或待修复 bug
  - `// NOTE:` 非显而易见的算法约定或浏览器兼容说明（如 Web Audio 自动播放限制）

---

## 5. 代码格式

仓库根目录配套 [.editorconfig](../.editorconfig)，新文件与修改文件应遵循：

| 规则 | 约定 |
| --- | --- |
| 缩进 | **2 个空格**（Java 文件 4 个空格），禁止 Tab |
| 字符编码 | `UTF-8`（无 BOM） |
| 换行符 | **`LF`**（通过 `.editorconfig` 统一，避免 Windows/Linux CI 产生全文件 diff） |
| 文件末尾 | 保留 1 个空行；禁止行尾空白 |
| 字符串引号 | JS 与 HTML 统一**双引号 `"`**（仅字符串内部含 `"` 如 Canvas `font` 栈时使用单引号 `'`） |
| 分号 | **必须加分号 `;`** |
| 尾逗号 | 多行对象、数组、参数列表**保留尾逗号**，减少 Git diff 噪声 |
| 花括号 | `1TBS` 风格：左花括号与控制语句同行；`if` / `else` / `for` 多行块必须加 `{}` |
| 行宽 | 建议 **≤ 100 字符**（最长不超过 120 字符；长 URL、SVG data URI 除外） |
| `import` 顺序 | 1. Node 内置 / 第三方包 → 2. 项目数据与工具模块 → 3. 渲染/特效/音频模块；禁止 `import *` 通配导入 |
| 导出原则 | 禁止导出可变绑定（`export let`）；模块对外暴露只读常量、函数或实例 |

### CSS 约定

- 属性声明冒号后留 1 个空格，结尾加 `;`，每条声明独占一行。
- 颜色、圆角、阴影优先复用 `styles.css` `:root` 中的 CSS 变量，减少散落的十六进制字面量。
- **避免跨文件重复覆盖同一选择器**（如 `.icon-btn`、`.dock-btn`、`.rule-chip` 同时出现在 `styles.css` 和 `src/vfx.css` 中）；动画样式只声明动画关键帧与 `animation` 相关属性，避免静默覆盖基础 `transition`。

---

## 6. 代码性能

面向 **60fps～120fps 桌面浏览器与中低端 Android WebView** 的核心要求：

### 6.1 渲染与帧循环

- **唯一主循环使用 `requestAnimationFrame`**：所有动画与物理更新基于 `dt`（秒）计算，并做上限钳制（如 `Math.min(0.05, dt)`），防止切后台返回后时间跳变炸飞动画。
- **DPR 上限钳制为 `2`**：`Math.min(window.devicePixelRatio || 1, 2)`，兼顾清晰度与移动端 GPU 填充率。
- **避免在渲染热路径重复创建昂贵资源**：
  - 纸纹等静态纹理使用离屏 Canvas 缓存（如 `getPaperPattern`）。
  - **图鉴缩略图等静态 `<canvas>` 应缓存**（如转存 `dataURL` 或仅在解锁状态变更时更新），避免切换 Tab 时批量销毁/重建上百个 Canvas。
  - 尽量减少帧内重复创建 `createRadialGradient` / `createLinearGradient`；对尺寸不变的背景光晕可预渲染到离屏画布。
- **减少 Canvas 状态切换与高频对象分配**：
  - 相同 `fillStyle` / `strokeStyle` 的图形尽量合并批量绘制。
  - 粒子系统保持上限（如 `MAX_PARTICLES = 240`）；高频粒子效果后续可演进为固定容量对象池（Object Pool），降低 GC 停顿。
- **尊重无障碍动效偏好**：所有持续动画与粒子须支持 `prefers-reduced-motion: reduce` 降级（沿用 `vfx.js` 与 `vfx.css` 现有做法）。

### 6.2 交互、音频与定时器

- **多指触控必须校验 `pointerId`**：拖拽期间仅响应 `e.pointerId === drag.pointerId` 的 `pointermove` / `pointerup` / `pointercancel`。
- **高频反馈必须节流**：如 `haptics.gridTick()` 的 48ms 节流、拖拽尾迹粒子的 `trailTime` 间隔。
- **定时器与状态切换闭环**：所有 `setTimeout` / `setInterval` ID 必须登记并在**重开、切关、返回封面、打开手册**等退出路径中统一清理。
- **Web Audio 节点生命周期**：
  - 页面不可见时 `suspend()` 音频上下文并停止旋律调度循环。
  - 长时间关闭 BGM 时应断开/停止持续运行的 `BufferSourceNode` 与 `OscillatorNode`（LFO），或切换场景滤波参数时做短暂交叉淡化避免爆音。
- **避免不必要的重排与全量重绘**：仅在数值真正变化时触发 `triggerClassAnim` 或重建 `rules-bar` / 手册 DOM。

---

## 7. 高内聚、低耦合

### 7.1 模块单向依赖架构

保持“**数据/纯算法在下，协调层在中，UI/音频/特效作为可替换叶子服务**”，严禁循环依赖：

```mermaid
flowchart TD
  Game["src/game.js (流程协调与输入)"]
  Levels["src/levels.js (关卡数据与纯几何工具)"]
  Daily["src/daily.js (程序化关卡生成)"]
  Art["src/art.js (纯 Canvas 绘制)"]
  Vfx["src/vfx.js (物理与粒子状态)"]
  Audio["src/audio.js (Web Audio 封装)"]
  Haptics["src/haptics.js (震动反馈封装)"]

  Game --> Levels
  Game --> Daily
  Game --> Art
  Game --> Vfx
  Game --> Audio
  Game --> Haptics
  Daily --> Levels
```

### 7.2 边界职责与耦合约束

1. **纯逻辑模块禁止触碰 DOM、`window`、`localStorage`、音频或 Canvas**：
   - `levels.js` 与 `daily.js` 保持纯 JS，可直接被 Node.js 脚本加载做自动化校验与压测（零浏览器依赖）。
2. **渲染模块（`art.js`、`vfx.js`）不持有业务状态、不修改关卡/进度数据**：
   - 仅通过参数接收快照进行绘制；坐标与线宽统一按 `cellSize` 等比例缩放，避免硬编码像素值在小屏（`cellSize = 36px`）错位。
3. **规则判定与形状对称性作为单一事实来源**：
   - 提示判定、规则校验、过关校验共享同一套几何/邻接工具函数（如 `areCellsAdjacent`、规范化形状比较），避免在 `daily.js` 和 `game.js` 各自复制一份导致行为分叉。
4. **存档读写收口**：
   - 仅通过 `loadProgress` / `saveProgress` 读写 `localStorage`，统计进度时始终以 `LEVELS` 集合过滤，不信任裸 `Object.keys()` 数量。
5. **交互反馈通过独立服务调用**：
   - `audio`、`haptics`、`vfx` 对外暴露语义化事件方法（如 `onPiecePlaced`、`playRuleOk`），不在 `game.js` 中拼装底层波形参数或粒子数组。
6. **大文件渐进式拆分方向（不引入打包器，保持原生 ES Modules）**：
   - `src/game.js`：后续可拆出 `src/storage.js`（进度存档与打卡统计）、`src/rules.js`（规则判定与对称比较）、`src/handbook.js`（三合一手册 UI）。
   - `src/art.js`：后续可按类别拆分为 `src/art/box.js` 与 `src/art/items.js`（或插画分派表 `Map`）。
   - `src/levels.js`：几何纯函数（`rotateCells`、`getShapeSize`）可独立到 `src/geometry.js`，让 `levels.js` 保持纯数据。

---

## 8. Android / Capacitor 壳层约定

- `MainActivity.java` 遵循 4 空格缩进与 AndroidX 标准生命周期。
- 调用 `WebView.evaluateJavascript` 的异步回调中必须先检查 `!isFinishing() && !isDestroyed()`，避免退出时竞态或异常；避免在 `onBackPressed` 分发后立刻 `setEnabled(true)`，以兼容 Android 预测性返回手势。
- 前端仅暴露最小必要桥接函数（如 `window.__cozyHandleBack`），并保证返回值稳定、异常捕获兜底。

---

## 9. 提交前自检清单

- [ ] 新增文件位于正确目录，命名符合小写 / `kebab-case`，若新增根目录资源已同步更新 `build-www.mjs`
- [ ] 函数职责单一、参数 ≤ 3 个（多参数用配置对象），布尔函数以 `is`/`has`/`can`/`are` 开头
- [ ] 常量使用 `UPPER_SNAKE_CASE`，无魔法数字，DOM 引用遵循 `el*` / `btn*`
- [ ] 导出函数与非显而易见的算法有清晰的中文注释 / JSDoc
- [ ] 格式符合 `.editorconfig`（2 空格、LF、双引号、分号、无行尾空白）
- [ ] 未在 `requestAnimationFrame` 热路径中重复创建 `<canvas>` 或无上限累积粒子/定时器
- [ ] 触屏拖拽校验 `pointerId`，所有 `setTimeout` 在界面切换时已清理
- [ ] 未破坏模块单向依赖（纯逻辑模块可在 Node.js 中直接 `import` 运行校验）
- [ ] 涉及 `levels.js` / `daily.js` 改动时，已运行 Node 脚本验证无重叠、无越界、无空洞且规则可满足
