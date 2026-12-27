const REPOSITORY = "guiqingle520/cozy-packing-puzzle";
const RELEASE_API = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const RELEASE_PAGE = `https://github.com/${REPOSITORY}/releases/tag/`;
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const CHECK_TIMEOUT_MS = 5000;

/**
 * 判断正式发布是否提供比已安装版本更新的 APK。
 * @param {string} installedVersion 已安装的三段式版本号
 * @param {object} release GitHub Release 数据，包含标签、发布状态和附件列表
 * @returns {{version: string, url: string}|null} 可用更新及其页面，无更新时返回 null
 */
export function getAndroidUpdate(installedVersion, release) {
  const match = /^v(\d+\.\d+\.\d+)$/.exec(release?.tag_name);
  if (!VERSION_PATTERN.test(installedVersion) || !match || release.draft || release.prerelease) return null;

  const [, version] = match;
  const installedParts = installedVersion.split(".").map(Number);
  const latestParts = version.split(".").map(Number);
  const firstDifference = latestParts.findIndex((part, index) => part !== installedParts[index]);
  if (firstDifference === -1 || latestParts[firstDifference] < installedParts[firstDifference]) return null;

  const tag = `v${version}`;
  const hasReleaseApk = Array.isArray(release.assets) && release.assets.some((asset) =>
    asset?.name === `cozy-pack-${tag}-release.apk` && asset.state === "uploaded" && asset.size > 0,
  );
  return hasReleaseApk ? { version, url: `${RELEASE_PAGE}${tag}` } : null;
}

/**
 * 在签名兼容的正式 Android 安装中检查并显示可用更新。
 * @returns {Promise<void>} 检查完成后结束，失败时保持封面正常显示
 */
export async function showAndroidUpdate() {
  if (window.Capacitor?.getPlatform?.() !== "android") return;
  try {
    const result = await window.Capacitor.Plugins?.CozyUpdate?.isOfficialRelease();
    if (result?.eligible !== true) return;
  } catch {
    return;
  }
  const installedVersion = document.querySelector('meta[name="cozy-android-version"]')?.content;
  if (!VERSION_PATTERN.test(installedVersion)) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const response = await fetch(RELEASE_API, { signal: controller.signal });
    if (!response.ok) return;
    const update = getAndroidUpdate(installedVersion, await response.json());
    if (!update) return;

    document.getElementById("android-update-version").textContent = `发现新版 v${update.version}`;
    document.getElementById("android-update-link").href = update.url;
    document.getElementById("android-update").classList.remove("hidden");
  } catch {
    // 离线或 GitHub 暂时不可用时，封面照常使用。
  } finally {
    clearTimeout(timeout);
  }
}
