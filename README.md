# 拾光收纳箱 · Cozy Pack

一款治愈系手绘收纳拼图游戏，采用纯原生 HTML5 Canvas + ES Modules + Web Audio API 构建，并通过 Capacitor 打包为 Android 应用。

🔗 **在线试玩**：https://guiqingle520.github.io/cozy-packing-puzzle/

## 游戏特色

- **26 个手工剧情关卡 +「每日一箱」&「随心禅模式」**：四季正篇 16 章、「雨天邮局」「夏夜市集」两期月度主题各 4 关和 2 个番外。
  「📅 每日一箱」全球同题，北京时间每日 0 点换题并按北京时间计算打卡。「🎲 随心禅模式」可无限生成新关卡。
  每关都有解，并配有摆放规则。
- **手绘物件与四季动态天气**：零外部图片依赖，纯 Canvas 绘制狐狸面具、手冲滤杯、黑胶唱片、滑雪护目镜、小章鱼香肠等生活小物。
  游戏会随章节切换 6 套季节粒子氛围，并提供旋转回弹与 2.5D 盖箱彩带特效。
- **三合一「拾光手册」收集系统**：包含「🗂️ 章节目录」、「💌 时光明信片」（随时翻阅已通关章节的完整故事与邮戳印章）以及「✨ 小物图鉴」（实时手绘缩略图与治愈物件小语），并支持将收藏进度导出/导入为本地 JSON 备份文件，方便跨浏览器及 Web / Android 之间迁移。
- **月度主题**：每月推出一期手工关卡，每期 4 关。过往主题可在拾光手册回玩，集齐该期明信片会自动拼好整幅插画。
  第一期「雨天邮局」依次包含雨巷寄信匣、邮戳分拣台、雨中投递包和末班邮车。
  第二期「夏夜市集」依次包含支起小摊、冰凉摊位、热气腾腾和收摊数星星。
- **生成式八音盒 BGM & 场景白噪音**：纯 Web Audio API 实时合成温暖稀疏的五声八音盒背景旋律，并随场景自适应切换粉红噪声滤波环境音（窗外细雨、猫咪呼噜、夏夜海风、壁炉暖响、晨间微风），支持音乐与交互音效独立开关及后台自动静音省电。
- **移动端与 Android 原生手感打磨**：触屏拖拽自动平滑抬高防手指遮挡（配虚线牵引锚点）、跨格与落格细腻触觉震动反馈（Haptics）、专属奶油丝带收纳箱自适应桌面图标与启动屏，以及 Android 物理/手势返回键逐级导航适配。

## 项目结构

```text
.
├── index.html             # 页面壳层与弹窗（封面、明信片、三合一拾光手册）
├── styles.css             # 奶油手绘风样式与移动端安全区适配
├── src/
│   ├── game.js            # 主循环、响应式布局、触屏防遮挡拖拽、手册图鉴与存档
│   ├── levels.js          # 四季正篇关卡配置与剧情关卡入口
│   ├── rainy-post-office.js # 第一期月度主题关卡配置
│   ├── summer-night-market.js # 第二期月度主题关卡配置
│   ├── bonus-levels.js    # 番外关卡配置、物件形状、规则与标准解
│   ├── handbook.js        # 手册章节、明信片分组与拼图展示
│   ├── backup.js          # 收藏存档 JSON 备份校验、摘要统计与迁移逻辑
│   ├── backup-io.js       # Web 与 Android 原生 SAF/分享文件读写适配
│   ├── daily.js           # 「每日一箱」与随机禅模式 100% 有解多联骨牌关卡生成器
│   ├── art.js             # 全物件专属 Canvas 手绘插画引擎与缩略图渲染
│   ├── vfx.js             # 阻尼弹簧物理、6 大季节天气粒子、规则金线与 2.5D 彩带特效
│   ├── vfx.css            # 邮戳盖章、便签刷新与按钮弹性微动效
│   ├── audio.js           # Web Audio API 交互音效 + 八音盒 BGM + 场景环境白噪音
│   └── haptics.js         # 拾取/跨格刻度/落格/过关细腻触觉震动封装
├── build-www.mjs          # 将静态资源同步至 www/
├── capacitor.config.json  # Capacitor 配置（com.cozypack.game）
└── android/               # Capacitor Android 原生工程（含专属图标与返回键桥接）
```

## 快速开始

### 1. 本地浏览器运行

由于项目使用原生 ES Modules，直接用任意静态文件服务器打开根目录即可，例如：

```bash
npx serve .
```

### 2. 构建并同步至 Android

```bash
npm install
npm run android:sync
npm run android:open
```

也可以在 `android/` 目录下通过 Gradle 直接构建调试包：

```bash
cd android
./gradlew assembleDebug
```

### 3. 云端打包与发布

Android 打包由 [GitHub Actions](.github/workflows/build-android.yml) 执行，每次构建都先运行 `npm test`。

- 推送到 `main` 或向 `main` 发起 PR 时，Actions 自动同步 Capacitor 资源并构建 Debug APK。Actions Artifact 保留 30 天。
- 在 Actions 页面点击 **Run workflow**，可手动选择 `debug`、`release` 或 `both`。从普通分支手动构建时，缺少签名配置的 Release APK 可作为未签名 Artifact 下载。
- 推送 `v*` 标签时，签名与签名校验都通过的 Release APK 才会上传到 GitHub Releases。缺少 APK 或签名配置也会中止发版。
- 正式发版需要在仓库 **Settings → Secrets and variables → Actions** 中配置以下四项。
  - `ANDROID_KEYSTORE_BASE64`（Keystore 文件的 Base64 编码）
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`

网页版由 GitHub Pages 从 `main` 分支根目录自动发布。合并 PR 后即可由云端更新网页。

### 4. 自动 PR 审核智能体

项目内置了基于 OpenAI 兼容接口的自动 PR 审核工作流（[.github/workflows/pr-review.yml](.github/workflows/pr-review.yml)），会自动结合 `npm test`、静态规范检查与 [编码规范](docs/CODING_STANDARDS.md) 输出行内批注与汇总评审，并支持在 PR 评论中输入 `/review` 重新触发或本地执行 `npm run review:pr`。详细配置见 [docs/PR_REVIEW_AGENT.md](docs/PR_REVIEW_AGENT.md)。
