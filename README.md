# 拾光收纳箱 · Cozy Pack

一款治愈系手绘收纳拼图游戏，采用纯原生 HTML5 Canvas + ES Modules + Web Audio API 构建，并通过 Capacitor 打包为 Android 应用。

🔗 **在线试玩**：https://guiqingle520.github.io/cozy-packing-puzzle/

## 游戏特色

- **16 个四季剧情关卡**：从春日的「早安便当盒」到冬日终章「搬家新家第一箱」，每关都有独立主题配色、收纳箱材质与过关剧情明信片。
- **手绘风格 Canvas 渲染**：零外部图片依赖，纯代码绘制水彩纸纹、木质/织物收纳盒、多联骨牌生活物件、呼吸动画小橘猫及过关“盖箱系丝带”庆祝动效。
- **生活小叮嘱规则**：除严丝合缝填满格子外，还包含 `apart`（远离）、`near`（紧挨）、`near_blocked`（贴近障碍物）三类生活化软约束。
- **零依赖合成音效**：使用 Web Audio API 实时合成拾取、旋转、五声音阶落格、提示、猫叫、彩蛋互动及八音盒过关琶音。
- **便捷交互与进度存档**：支持拖拽磁吸、按钮/`R`/右键/双击旋转、最多 40 步撤销、轮廓提示，以及 `localStorage` 本地通关与“零提示印章”记录。

## 项目结构

```text
.
├── index.html             # 页面壳层与弹窗（封面、明信片、章节手册）
├── styles.css             # 奶油手绘风样式与移动端安全区适配
├── src/
│   ├── game.js            # 主循环、响应式布局、拖拽/旋转/撤销/规则校验与存档
│   ├── levels.js          # 16 关剧情配置、物件形状、规则与标准解
│   ├── art.js             # Canvas 手绘渲染引擎与过关动画
│   └── audio.js           # Web Audio API 治愈系合成音效
├── build-www.mjs          # 将静态资源同步至 www/
├── capacitor.config.json  # Capacitor 配置（com.cozypack.game）
└── android/               # Capacitor Android 原生工程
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

### 3. GitHub Actions 自动打包

仓库已配置 [`.github/workflows/build-android.yml`](.github/workflows/build-android.yml)：

- **日常构建**：推送到 `main` 或发起 PR 时自动同步 Capacitor 资源并构建 Debug APK，产物保存为 Actions Artifact（保留 30 天）。
- **手动触发**：在 GitHub Actions 页面点击 **Run workflow**，可按需选择 `debug` / `release` / `both`。
- **发版构建**：推送 `v*` 标签（如 `git tag v1.0.0 && git push origin v1.0.0`）时自动打包并发布 GitHub Release。
- **可选 Release 签名**：在仓库 **Settings → Secrets and variables → Actions** 中配置以下 4 个 Secrets 后，Release APK 将自动签名：
  - `ANDROID_KEYSTORE_BASE64`（Keystore 文件的 Base64 编码）
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`
