export const BACKUP_FORMAT = "cozy-pack-collection-backup";
export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_BACKUP_BYTES = 1024 * 1024;

const MIN_CALENDAR_YEAR = 2020;
const MAX_CALENDAR_YEAR = 2100;
const MAX_BEST_MOVES = 99999;
const MAX_RANDOM_CLEARED = 1000000;
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LEVEL_ID_KEY_PATTERN = /^[1-9]\d*$/;
const ISO_TIMESTAMP_PATTERN = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const TOP_LEVEL_KEYS = ["format", "schemaVersion", "exportedAt", "data"];
const DATA_KEYS = ["completed", "stats", "daily", "randomCleared"];
const STAT_KEYS = ["bestMoves", "noHint"];
const DAILY_KEYS = ["done", "bestMoves", "noHint"];
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenKey(obj) {
  return Object.keys(obj).some((key) => FORBIDDEN_KEYS.has(key));
}

function hasExactKeys(obj, expectedKeys) {
  const keys = Object.keys(obj);
  if (keys.length !== expectedKeys.length) {
    return false;
  }
  return expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(obj, key));
}

function hasOnlyAllowedKeys(obj, allowedKeys) {
  const allowed = new Set(allowedKeys);
  return Object.keys(obj).every((key) => allowed.has(key));
}

function getUtf8ByteLength(text) {
  return new TextEncoder().encode(text).byteLength;
}

function isValidBestMoves(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_BEST_MOVES;
}

function isValidRandomCleared(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_RANDOM_CLEARED;
}

function isValidIsoTimestamp(value) {
  if (typeof value !== "string") {
    return false;
  }
  const match = ISO_TIMESTAMP_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const [, datePart, hourStr, minuteStr, secondStr] = match;
  if (!isValidCalendarDateKey(datePart)) {
    return false;
  }
  const hour = Number(hourStr);
  const minute = Number(minuteStr);
  const second = Number(secondStr);
  if (hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

function buildError(code, error) {
  return { ok: false, code, error };
}

/**
 * 校验日期键是否为 2020～2100 年间的真实公历日期（YYYY-MM-DD，含闰年检查）。
 *
 * @param {string} dateKey 待校验日期键
 * @returns {boolean} 是否为合法公历日期键
 */
export function isValidCalendarDateKey(dateKey) {
  if (typeof dateKey !== "string") {
    return false;
  }
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_CALENDAR_YEAR || year > MAX_CALENDAR_YEAR || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * 生成跨端统一的收藏备份文件名。
 *
 * @param {string} dateKey 北京时间日期键（YYYY-MM-DD）
 * @returns {string} 备份文件名
 */
export function formatBackupFileName(dateKey) {
  const safeKey = isValidCalendarDateKey(dateKey) ? dateKey : "collection";
  return `cozy-pack-backup-${safeKey}.json`;
}

/**
 * 将 ISO-8601 导出时间按北京时间（UTC+8）格式化为展示文本。
 *
 * @param {string} isoString ISO-8601 时间字符串
 * @returns {string} 格式化后的日期时间（YYYY-MM-DD HH:mm），无效时返回空字符串
 */
export function formatExportedAtLabel(isoString) {
  if (typeof isoString !== "string") {
    return "";
  }
  const timestamp = Date.parse(isoString);
  if (!Number.isFinite(timestamp)) {
    return "";
  }
  return new Date(timestamp + BEIJING_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
}

/**
 * 按当前版本关卡集合过滤并统计收藏进度摘要。
 *
 * @param {object} progressLike 进度对象或备份 data 对象
 * @param {object} [context] 关卡目录上下文
 * @param {ReadonlyArray<object>} [context.levels=[]] 当前版本全部剧情关卡
 * @param {ReadonlyArray<object>} [context.levelGroups=[]] 当前版本关卡分组
 * @returns {object} 统计摘要
 */
export function summarizeCollectionProgress(progressLike, { levels = [], levelGroups = [] } = {}) {
  const completedMap = isPlainObject(progressLike?.completed) ? progressLike.completed : {};
  const statsMap = isPlainObject(progressLike?.stats) ? progressLike.stats : {};
  const dailyMap = isPlainObject(progressLike?.daily) ? progressLike.daily : {};

  let completedCount = 0;
  let noHintCount = 0;
  let unlockedItemsCount = 0;

  for (const level of levels) {
    const key = String(level.id);
    if (!Object.prototype.hasOwnProperty.call(completedMap, key) || completedMap[key] !== true) {
      continue;
    }
    completedCount += 1;
    unlockedItemsCount += Array.isArray(level.pieces) ? level.pieces.length : 0;
    const statEntry = Object.prototype.hasOwnProperty.call(statsMap, key) ? statsMap[key] : null;
    if (isPlainObject(statEntry) && statEntry.noHint === true) {
      noHintCount += 1;
    }
  }

  let completedThemePuzzles = 0;
  for (const group of levelGroups) {
    if (!group?.artwork || !Array.isArray(group.levels) || group.levels.length === 0) {
      continue;
    }
    const allDone = group.levels.every((level) => {
      const key = String(level.id);
      return Object.prototype.hasOwnProperty.call(completedMap, key) && completedMap[key] === true;
    });
    if (allDone) {
      completedThemePuzzles += 1;
    }
  }

  let dailyCount = 0;
  let dailyNoHintCount = 0;
  for (const [dateKey, entry] of Object.entries(dailyMap)) {
    if (!isValidCalendarDateKey(dateKey) || !isPlainObject(entry) || entry.done === false) {
      continue;
    }
    dailyCount += 1;
    if (entry.noHint === true) {
      dailyNoHintCount += 1;
    }
  }

  const randomCleared = isValidRandomCleared(progressLike?.randomCleared) ? progressLike.randomCleared : 0;

  return {
    completedCount,
    totalLevels: levels.length,
    postcardCount: completedCount,
    noHintCount,
    completedThemePuzzles,
    unlockedItemsCount,
    dailyCount,
    dailyNoHintCount,
    randomCleared,
    hasAnyProgress: completedCount > 0 || dailyCount > 0 || randomCleared > 0,
  };
}

/**
 * 构建仅含受限收藏字段的可导出备份对象（不含音频偏好与未完成棋盘快照）。
 *
 * @param {object} progress 当前游戏收藏存档
 * @param {object} [options] 构建选项
 * @param {ReadonlyArray<object>} [options.levels=[]] 当前版本全部剧情关卡
 * @param {string} [options.exportedAt] 导出时间戳（ISO-8601）
 * @returns {object} 标准化收藏备份对象
 */
export function createCollectionBackup(progress, { levels = [], exportedAt = new Date().toISOString() } = {}) {
  const safeExportedAt = isValidIsoTimestamp(exportedAt) ? exportedAt : new Date().toISOString();
  const rawCompleted = isPlainObject(progress?.completed) ? progress.completed : {};
  const rawStats = isPlainObject(progress?.stats) ? progress.stats : {};
  const rawDaily = isPlainObject(progress?.daily) ? progress.daily : {};

  const completed = {};
  const stats = {};

  for (const level of levels) {
    const key = String(level.id);
    if (!Object.prototype.hasOwnProperty.call(rawCompleted, key) || !rawCompleted[key]) {
      continue;
    }
    completed[key] = true;

    const statEntry = Object.prototype.hasOwnProperty.call(rawStats, key) ? rawStats[key] : null;
    if (isPlainObject(statEntry)) {
      const normalizedStat = { noHint: Boolean(statEntry.noHint) };
      if (isValidBestMoves(statEntry.bestMoves)) {
        normalizedStat.bestMoves = statEntry.bestMoves;
      }
      stats[key] = normalizedStat;
    }
  }

  const daily = {};
  for (const [dateKey, entry] of Object.entries(rawDaily)) {
    if (!isValidCalendarDateKey(dateKey) || !isPlainObject(entry) || entry.done === false) {
      continue;
    }
    const normalizedDaily = {
      done: true,
      noHint: Boolean(entry.noHint),
    };
    if (isValidBestMoves(entry.bestMoves)) {
      normalizedDaily.bestMoves = entry.bestMoves;
    }
    daily[dateKey] = normalizedDaily;
  }

  const randomCleared = isValidRandomCleared(progress?.randomCleared)
    ? progress.randomCleared
    : 0;

  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: safeExportedAt,
    data: {
      completed,
      stats,
      daily,
      randomCleared,
    },
  };
}

/**
 * 将当前收藏存档序列化为带缩进的 UTF-8 JSON 文本。
 *
 * @param {object} progress 当前游戏收藏存档
 * @param {object} [options] 序列化选项
 * @returns {string} 格式化 JSON 文本
 */
export function serializeCollectionBackup(progress, options = {}) {
  return JSON.stringify(createCollectionBackup(progress, options), null, 2);
}

/**
 * 解析并严格校验收藏备份 JSON 文本，拒绝损坏数据、未知版本、越界值与额外字段。
 *
 * @param {string} raw 备份文件原始 UTF-8 文本（兼容前导 BOM）
 * @param {object} [context] 关卡目录上下文
 * @param {ReadonlyArray<object>} [context.levels=[]] 当前版本全部剧情关卡
 * @param {ReadonlyArray<object>} [context.levelGroups=[]] 当前版本关卡分组
 * @returns {object} 校验通过返回 { ok: true, backup, restoredData, summary }，否则返回 { ok: false, code, error }
 */
export function parseAndValidateBackup(raw, { levels = [], levelGroups = [] } = {}) {
  if (typeof raw !== "string") {
    return buildError("invalid_type", "备份文件内容无效，请选择正确的 JSON 备份文件。");
  }
  if (getUtf8ByteLength(raw) > MAX_BACKUP_BYTES) {
    return buildError("too_large", "文件体积超出备份上限（最大 1 MB），请确认选择了正确的备份文件。");
  }

  const cleanText = raw.startsWith("\uFEFF") ? raw.slice(1) : raw;
  let parsed = null;
  try {
    parsed = JSON.parse(cleanText);
  } catch {
    return buildError("invalid_json", "文件不是有效的 JSON 格式，未改动现有收藏。");
  }

  if (!isPlainObject(parsed) || hasForbiddenKey(parsed)) {
    return buildError("invalid_structure", "备份文件结构不受支持，未改动现有收藏。");
  }
  if (!hasExactKeys(parsed, TOP_LEVEL_KEYS)) {
    return buildError("invalid_fields", "备份文件包含缺失或未知字段，未改动现有收藏。");
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return buildError("invalid_format", "这不是《拾光收纳箱》的收藏备份文件。");
  }
  if (!Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return buildError("unsupported_version", `不支持的备份版本（v${String(parsed.schemaVersion)}），请升级游戏后重试。`);
  }
  if (!isValidIsoTimestamp(parsed.exportedAt)) {
    return buildError("invalid_timestamp", "备份文件的导出时间格式无效，未改动现有收藏。");
  }

  const data = parsed.data;
  if (!isPlainObject(data) || hasForbiddenKey(data) || !hasExactKeys(data, DATA_KEYS)) {
    return buildError("invalid_data", "备份文件中的收藏字段不完整或包含未知字段。");
  }
  if (!isPlainObject(data.completed) || hasForbiddenKey(data.completed)) {
    return buildError("invalid_completed", "已完成章节记录格式无效，未改动现有收藏。");
  }
  if (!isPlainObject(data.stats) || hasForbiddenKey(data.stats)) {
    return buildError("invalid_stats", "最佳成绩记录格式无效，未改动现有收藏。");
  }
  if (!isPlainObject(data.daily) || hasForbiddenKey(data.daily)) {
    return buildError("invalid_daily", "每日打卡记录格式无效，未改动现有收藏。");
  }
  if (!isValidRandomCleared(data.randomCleared)) {
    return buildError("invalid_random_cleared", "随心箱完成数量超出有效范围，未改动现有收藏。");
  }

  const knownLevelIds = new Set(levels.map((level) => String(level.id)));
  const unknownLevelIds = new Set();
  const restoredCompleted = {};
  const restoredStats = {};
  const restoredDaily = {};

  for (const [levelKey, value] of Object.entries(data.completed)) {
    if (!LEVEL_ID_KEY_PATTERN.test(levelKey) || typeof value !== "boolean") {
      return buildError("invalid_completed_entry", "已完成章节记录包含无效条目，未改动现有收藏。");
    }
    if (!knownLevelIds.has(levelKey)) {
      if (value) {
        unknownLevelIds.add(levelKey);
      }
      continue;
    }
    if (value) {
      restoredCompleted[levelKey] = true;
    }
  }

  for (const [levelKey, entry] of Object.entries(data.stats)) {
    if (
      !LEVEL_ID_KEY_PATTERN.test(levelKey) ||
      !isPlainObject(entry) ||
      hasForbiddenKey(entry) ||
      !hasOnlyAllowedKeys(entry, STAT_KEYS)
    ) {
      return buildError("invalid_stats_entry", "最佳成绩记录包含无效条目，未改动现有收藏。");
    }
    if (Object.prototype.hasOwnProperty.call(entry, "bestMoves") && !isValidBestMoves(entry.bestMoves)) {
      return buildError("invalid_best_moves", "章节最佳步数超出有效范围，未改动现有收藏。");
    }
    if (Object.prototype.hasOwnProperty.call(entry, "noHint") && typeof entry.noHint !== "boolean") {
      return buildError("invalid_no_hint", "章节零提示记录格式无效，未改动现有收藏。");
    }
    if (!knownLevelIds.has(levelKey)) {
      unknownLevelIds.add(levelKey);
      continue;
    }
    if (!restoredCompleted[levelKey]) {
      continue;
    }
    const normalizedStat = { noHint: Boolean(entry.noHint) };
    if (Object.prototype.hasOwnProperty.call(entry, "bestMoves")) {
      normalizedStat.bestMoves = entry.bestMoves;
    }
    restoredStats[levelKey] = normalizedStat;
  }

  for (const [dateKey, entry] of Object.entries(data.daily)) {
    if (
      !isValidCalendarDateKey(dateKey) ||
      !isPlainObject(entry) ||
      hasForbiddenKey(entry) ||
      !hasOnlyAllowedKeys(entry, DAILY_KEYS) ||
      entry.done !== true
    ) {
      return buildError("invalid_daily_entry", "每日打卡记录包含无效日期或条目，未改动现有收藏。");
    }
    if (Object.prototype.hasOwnProperty.call(entry, "bestMoves") && !isValidBestMoves(entry.bestMoves)) {
      return buildError("invalid_daily_moves", "每日打卡最佳步数超出有效范围，未改动现有收藏。");
    }
    if (Object.prototype.hasOwnProperty.call(entry, "noHint") && typeof entry.noHint !== "boolean") {
      return buildError("invalid_daily_no_hint", "每日打卡零提示记录格式无效，未改动现有收藏。");
    }
    const normalizedDaily = {
      done: true,
      noHint: Boolean(entry.noHint),
    };
    if (Object.prototype.hasOwnProperty.call(entry, "bestMoves")) {
      normalizedDaily.bestMoves = entry.bestMoves;
    }
    restoredDaily[dateKey] = normalizedDaily;
  }

  const restoredData = {
    completed: restoredCompleted,
    stats: restoredStats,
    daily: restoredDaily,
    randomCleared: data.randomCleared,
  };

  const baseSummary = summarizeCollectionProgress(restoredData, { levels, levelGroups });
  const summary = {
    ...baseSummary,
    exportedAt: parsed.exportedAt,
    exportedAtLabel: formatExportedAtLabel(parsed.exportedAt),
    unknownLevelCount: unknownLevelIds.size,
  };

  return {
    ok: true,
    backup: parsed,
    restoredData,
    summary,
  };
}

/**
 * 将已校验的备份收藏数据以替换模式写入新的进度对象，同时保留设备本地音频偏好。
 *
 * @param {object} currentProgress 当前设备进度对象
 * @param {object} restoredData 经 parseAndValidateBackup 校验后的 restoredData
 * @param {object} [context] 关卡目录上下文
 * @param {ReadonlyArray<object>} [context.levels=[]] 当前版本全部剧情关卡
 * @returns {object} 替换后的新进度对象（不原地修改输入对象）
 */
export function applyBackupToProgress(currentProgress, restoredData, { levels = [] } = {}) {
  const completed = {};
  const stats = {};
  const daily = {};

  for (const [levelKey, value] of Object.entries(restoredData?.completed || {})) {
    if (value === true) {
      completed[levelKey] = true;
    }
  }

  for (const [levelKey, entry] of Object.entries(restoredData?.stats || {})) {
    if (completed[levelKey] && isPlainObject(entry)) {
      stats[levelKey] = { ...entry };
    }
  }

  for (const [dateKey, entry] of Object.entries(restoredData?.daily || {})) {
    if (isPlainObject(entry) && entry.done === true) {
      daily[dateKey] = { ...entry };
    }
  }

  const hasCompletedAny = Object.keys(completed).length > 0;
  let lastLevelId = null;
  if (hasCompletedAny && levels.length > 0) {
    const nextUnfinished = levels.find((level) => !completed[String(level.id)]);
    lastLevelId = nextUnfinished ? nextUnfinished.id : levels[levels.length - 1].id;
  }

  return {
    completed,
    stats,
    daily,
    randomCleared: isValidRandomCleared(restoredData?.randomCleared) ? restoredData.randomCleared : 0,
    lastLevelId,
    firstBoxGuideDone: Boolean(currentProgress?.firstBoxGuideDone || hasCompletedAny),
    muted: Boolean(currentProgress?.muted),
    bgmEnabled: currentProgress?.bgmEnabled !== undefined ? Boolean(currentProgress.bgmEnabled) : true,
  };
}
