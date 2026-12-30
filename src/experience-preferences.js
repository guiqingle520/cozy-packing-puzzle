/**
 * 读取设备体验偏好，兼容缺少字段的旧存档。
 * @param {object} [progress] 本机游戏进度
 * @returns {{muted: boolean, bgmEnabled: boolean, hapticsEnabled: boolean, reduceMotion: boolean}} 体验偏好
 */
export function getExperiencePreferences(progress) {
  return {
    muted: Boolean(progress?.muted),
    bgmEnabled: progress?.bgmEnabled !== undefined ? Boolean(progress.bgmEnabled) : true,
    hapticsEnabled: progress?.hapticsEnabled !== false,
    reduceMotion: progress?.reduceMotion === true,
  };
}
