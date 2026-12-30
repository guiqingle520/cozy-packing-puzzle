import { getExperiencePreferences } from "./experience-preferences.js";

export const STORAGE_KEY = "cozy_pack_progress_v1";

/**
 * 读取设备存档并补齐旧存档缺少的字段。
 * @param {Storage} [storage] 本地存储
 * @returns {object} 游戏进度与体验偏好
 */
export function loadProgress(storage) {
  try {
    const raw = (storage ?? globalThis.localStorage).getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      completed: parsed.completed && typeof parsed.completed === "object" ? parsed.completed : {},
      stats: parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {},
      daily: parsed.daily && typeof parsed.daily === "object" ? parsed.daily : {},
      randomCleared: Number.isInteger(parsed.randomCleared) ? parsed.randomCleared : 0,
      lastLevelId: Number.isInteger(parsed.lastLevelId) ? parsed.lastLevelId : null,
      firstBoxGuideDone: parsed.firstBoxGuideDone === true,
      ...getExperiencePreferences(parsed),
    };
  } catch {
    return {
      completed: {},
      stats: {},
      daily: {},
      randomCleared: 0,
      lastLevelId: null,
      firstBoxGuideDone: false,
      ...getExperiencePreferences(),
    };
  }
}

/**
 * 将游戏进度与体验偏好写入设备存储。
 * @param {object} data 游戏进度
 * @param {Storage} [storage] 本地存储
 * @returns {void}
 */
export function saveProgress(data, storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    target.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}
