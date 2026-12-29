import { canonicalizeCells, rotateCells } from "./geometry.js";

export const SNAPSHOT_VERSION = 1;
export const SNAPSHOT_STORAGE_KEY = "cozy_pack_snapshot_v1";

const VALID_MODES = new Set(["story", "daily", "random"]);
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function normalizeRotation(rot) {
  return (((Number.isInteger(rot) ? rot : 0) % 4) + 4) % 4;
}

function getLevelSnapshotTarget(level) {
  const mode = level.isGenerated
    ? (level.genMode === "daily" ? "daily" : "random")
    : "story";
  return {
    mode,
    levelId: mode === "story" ? level.id : null,
    dateKey: mode === "daily" ? level.dateKey : null,
    seed: mode === "random" ? level.seed : null,
  };
}

/**
 * 判断续玩快照是否属于指定关卡。
 *
 * @param {object | null} snapshot 已校验的续玩快照
 * @param {object} level 当前关卡
 * @returns {boolean} 快照是否与当前关卡指向同一个箱子
 */
export function isSnapshotForLevel(snapshot, level) {
  return isSameSnapshotTarget(snapshot, getLevelSnapshotTarget(level));
}

/**
 * 构建当前未完成关卡的可序列化快照对象。
 *
 * @param {object} options 快照构建参数
 * @param {object} options.level 当前关卡对象
 * @param {Array<object>} options.pieces 当前运行时物件数组
 * @param {number} [options.moveCount=0] 当前步数
 * @param {number} [options.hintsUsed=0] 当前提示次数
 * @param {number} [options.savedAt=Date.now()] 保存时间戳（毫秒）
 * @returns {object} 带版本号的关卡快照
 */
export function createLevelSnapshot({
  level,
  pieces,
  moveCount = 0,
  hintsUsed = 0,
  savedAt = Date.now(),
}) {
  const snapshot = {
    version: SNAPSHOT_VERSION,
    ...getLevelSnapshotTarget(level),
    moveCount: Number.isInteger(moveCount) && moveCount >= 0 ? moveCount : 0,
    hintsUsed: Number.isInteger(hintsUsed) && hintsUsed >= 0 ? hintsUsed : 0,
    savedAt: Number.isFinite(savedAt) ? savedAt : Date.now(),
    pieces: pieces.map((piece) => ({
      id: piece.id,
      rot: normalizeRotation(piece.rot),
      baseRot: normalizeRotation(piece.baseRot ?? piece.initRot ?? 0),
      placed: Boolean(piece.placed),
      gridX: piece.placed ? piece.gridX : 0,
      gridY: piece.placed ? piece.gridY : 0,
      cellsSignature: canonicalizeCells(piece.cells),
    })),
  };

  return snapshot;
}

/**
 * 判断快照是否包含实际操作进度（有摆放、步数、提示或相对开局朝向的旋转变化）。
 *
 * @param {object | null} snapshot 快照对象
 * @param {object | null} level 对应关卡对象
 * @param {object} [options] 额外判定选项
 * @param {Function} [options.resolveInitialRot] 缺省 baseRot 时用于计算开局基准朝向的回调
 * @returns {boolean} 是否值得保存为断点续玩快照
 */
export function hasSnapshotProgress(snapshot, level, { resolveInitialRot } = {}) {
  if (!snapshot || !level || !Array.isArray(snapshot.pieces)) {
    return false;
  }
  if (snapshot.moveCount > 0 || snapshot.hintsUsed > 0) {
    return true;
  }
  if (snapshot.pieces.some((piece) => piece.placed)) {
    return true;
  }
  const levelPieceById = new Map((level.pieces || []).map((piece) => [piece.id, piece]));
  return snapshot.pieces.some((piece) => {
    const def = levelPieceById.get(piece.id);
    if (!def) {
      return false;
    }
    const initRot = Number.isInteger(piece.baseRot)
      ? normalizeRotation(piece.baseRot)
      : normalizeRotation(
        typeof resolveInitialRot === "function" ? resolveInitialRot(def) : (def.initRot || 0),
      );
    return normalizeRotation(piece.rot) !== initRot;
  });
}

/**
 * 判断两份快照是否指向同一关卡实例。
 *
 * @param {object | null} snapshotA 快照 A
 * @param {object | null} snapshotB 快照 B
 * @returns {boolean} 是否属于同一模式与同一关卡标识
 */
export function isSameSnapshotTarget(snapshotA, snapshotB) {
  if (!snapshotA || !snapshotB || snapshotA.mode !== snapshotB.mode) {
    return false;
  }
  if (snapshotA.mode === "story") {
    return snapshotA.levelId === snapshotB.levelId;
  }
  if (snapshotA.mode === "daily") {
    return snapshotA.dateKey === snapshotB.dateKey;
  }
  if (snapshotA.mode === "random") {
    return snapshotA.seed === snapshotB.seed;
  }
  return false;
}

/**
 * 根据快照元数据解析对应的关卡对象。
 *
 * @param {object} snapshot 已初步校验结构的快照对象
 * @param {object} context 解析依赖
 * @param {Array<object>} context.levels 剧情关卡列表
 * @param {Function} context.generateLevel 生成关卡函数
 * @returns {object | null} 对应的关卡对象，无法解析时返回 null
 */
export function resolveSnapshotLevel(snapshot, { levels, generateLevel }) {
  if (!snapshot || typeof snapshot !== "object" || !VALID_MODES.has(snapshot.mode)) {
    return null;
  }

  if (snapshot.mode === "story") {
    if (!Number.isInteger(snapshot.levelId)) {
      return null;
    }
    return levels.find((lvl) => lvl.id === snapshot.levelId) || null;
  }

  if (snapshot.mode === "daily") {
    if (typeof snapshot.dateKey !== "string" || !DATE_KEY_PATTERN.test(snapshot.dateKey)) {
      return null;
    }
    return generateLevel({ mode: "daily", dateKey: snapshot.dateKey });
  }

  if (snapshot.mode === "random") {
    if (!Number.isInteger(snapshot.seed) || snapshot.seed < 0) {
      return null;
    }
    return generateLevel({ mode: "random", seed: snapshot.seed });
  }

  return null;
}

/**
 * 解析并严格校验本地存储中的关卡快照。
 * 任何版本不匹配、JSON 损坏、形状变化、越界、碰撞或重叠都会安全返回 null。
 *
 * @param {string | object | null} raw 原始 JSON 字符串或对象
 * @param {object} context 解析依赖
 * @param {Array<object>} context.levels 剧情关卡列表
 * @param {Function} context.generateLevel 生成关卡函数
 * @returns {{ snapshot: object, level: object } | null} 校验通过的快照与关卡对象
 */
export function parseAndValidateSnapshot(raw, { levels, generateLevel }) {
  if (!raw) {
    return null;
  }

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }

  if (!parsed || typeof parsed !== "object") {
    return null;
  }
  if (parsed.version !== SNAPSHOT_VERSION || !VALID_MODES.has(parsed.mode)) {
    return null;
  }
  if (!Number.isInteger(parsed.moveCount) || parsed.moveCount < 0) {
    return null;
  }
  if (!Number.isInteger(parsed.hintsUsed) || parsed.hintsUsed < 0) {
    return null;
  }
  if (!Array.isArray(parsed.pieces)) {
    return null;
  }

  let level = null;
  try {
    level = resolveSnapshotLevel(parsed, { levels, generateLevel });
  } catch {
    return null;
  }
  if (!level || !Array.isArray(level.pieces) || parsed.pieces.length !== level.pieces.length) {
    return null;
  }

  const levelPieceMap = new Map(level.pieces.map((piece) => [piece.id, piece]));
  const blocked = new Set((level.blocked || []).map((cell) => `${cell.x},${cell.y}`));
  const occupied = new Set();
  const seenIds = new Set();

  for (const item of parsed.pieces) {
    if (!item || typeof item !== "object" || typeof item.id !== "string") {
      return null;
    }
    if (seenIds.has(item.id)) {
      return null;
    }
    const def = levelPieceMap.get(item.id);
    if (!def) {
      return null;
    }
    seenIds.add(item.id);

    if (item.cellsSignature !== canonicalizeCells(def.cells)) {
      return null;
    }
    if (!Number.isInteger(item.rot) || item.rot < 0 || item.rot > 3) {
      return null;
    }
    if (
      item.baseRot !== undefined &&
      (!Number.isInteger(item.baseRot) || item.baseRot < 0 || item.baseRot > 3)
    ) {
      return null;
    }
    if (typeof item.placed !== "boolean") {
      return null;
    }
    if (!Number.isInteger(item.gridX) || !Number.isInteger(item.gridY)) {
      return null;
    }

    if (item.placed) {
      const rotated = rotateCells(def.cells, item.rot);
      for (const [cx, cy] of rotated) {
        const wx = item.gridX + cx;
        const wy = item.gridY + cy;
        if (wx < 0 || wy < 0 || wx >= level.cols || wy >= level.rows) {
          return null;
        }
        const key = `${wx},${wy}`;
        if (blocked.has(key) || occupied.has(key)) {
          return null;
        }
        occupied.add(key);
      }
    }
  }

  if (seenIds.size !== level.pieces.length) {
    return null;
  }

  return { snapshot: parsed, level };
}

/**
 * 将已校验的快照状态恢复到当前关卡的运行时物件数组中。
 *
 * @param {Array<object>} pieces 运行时物件数组（原地更新位置/旋转/放置标志）
 * @param {object} snapshot 已校验的快照对象
 */
export function applySnapshotToPieces(pieces, snapshot) {
  const byId = new Map(snapshot.pieces.map((item) => [item.id, item]));
  for (const piece of pieces) {
    const saved = byId.get(piece.id);
    if (!saved) {
      continue;
    }
    piece.rot = saved.rot;
    if (Number.isInteger(saved.baseRot)) {
      piece.baseRot = saved.baseRot;
    }
    piece.placed = saved.placed;
    piece.gridX = saved.placed ? saved.gridX : 0;
    piece.gridY = saved.placed ? saved.gridY : 0;
  }
}

/**
 * 判断给定快照是否对应指定日期的每日一箱。
 *
 * @param {object | null} snapshot 快照对象
 * @param {string} dateKey 目标日期键（YYYY-MM-DD）
 * @returns {boolean} 是否为同日每日一箱快照
 */
export function isSnapshotForDaily(snapshot, dateKey) {
  return Boolean(
    snapshot &&
    snapshot.mode === "daily" &&
    typeof dateKey === "string" &&
    snapshot.dateKey === dateKey,
  );
}

/**
 * 判断当前内存中的棋盘运行状态是否已与指定快照一致。
 * 按物件 ID 比较状态，避免拖拽拾取调整绘制顺序时误判为不一致。
 *
 * @param {object | null} snapshot 已校验的快照对象
 * @param {object} [runtime] 当前运行状态
 * @param {object | null} [runtime.level] 当前关卡对象
 * @param {Array<object>} [runtime.pieces] 当前运行时物件数组
 * @param {number} [runtime.moveCount=0] 当前步数
 * @param {number} [runtime.hintsUsed=0] 当前提示次数
 * @returns {boolean} 当前棋盘状态是否与快照完全一致
 */
export function isRuntimeMatchingSnapshot(
  snapshot,
  { level = null, pieces = [], moveCount = 0, hintsUsed = 0 } = {},
) {
  if (!snapshot || !level || !Array.isArray(pieces) || !Array.isArray(snapshot.pieces)) {
    return false;
  }

  const current = createLevelSnapshot({
    level,
    pieces,
    moveCount,
    hintsUsed,
    savedAt: snapshot.savedAt,
  });

  if (
    current.mode !== snapshot.mode ||
    current.levelId !== snapshot.levelId ||
    current.dateKey !== snapshot.dateKey ||
    current.seed !== snapshot.seed ||
    current.moveCount !== snapshot.moveCount ||
    current.hintsUsed !== snapshot.hintsUsed ||
    current.pieces.length !== snapshot.pieces.length
  ) {
    return false;
  }

  const currentById = new Map(current.pieces.map((piece) => [piece.id, piece]));
  for (const savedPiece of snapshot.pieces) {
    const currentPiece = currentById.get(savedPiece.id);
    if (!currentPiece) {
      return false;
    }
    const savedPlaced = Boolean(savedPiece.placed);
    if (
      currentPiece.placed !== savedPlaced ||
      currentPiece.rot !== savedPiece.rot ||
      currentPiece.cellsSignature !== savedPiece.cellsSignature
    ) {
      return false;
    }
    if (
      savedPlaced &&
      (currentPiece.gridX !== savedPiece.gridX || currentPiece.gridY !== savedPiece.gridY)
    ) {
      return false;
    }
  }

  return true;
}

/**
 * 解析进入「每日一箱」时应沿用现有棋盘、恢复同日快照还是开启新棋盘。
 *
 * @param {object} options 入口解析参数
 * @param {string} options.todayKey 当天日期键（YYYY-MM-DD）
 * @param {{ snapshot: object, level: object } | null} [options.saved=null] 已校验的本地快照
 * @param {object | null} [options.currentLevel=null] 当前内存中的关卡对象
 * @param {Array<object>} [options.currentPieces=[]] 当前内存中的物件数组
 * @param {number} [options.moveCount=0] 当前内存步数
 * @param {number} [options.hintsUsed=0] 当前内存提示次数
 * @param {boolean} [options.levelWon=false] 当前关卡是否已通关
 * @param {Function} options.generateLevel 关卡生成函数
 * @returns {{ action: "keep" | "restore" | "fresh", level: object, snapshot: object | null }} 入口决策结果
 */
export function resolveDailyEntry({
  todayKey,
  saved = null,
  currentLevel = null,
  currentPieces = [],
  moveCount = 0,
  hintsUsed = 0,
  levelWon = false,
  generateLevel,
}) {
  const isActiveTodayDaily = Boolean(
    !levelWon &&
    currentLevel &&
    currentLevel.isGenerated &&
    currentLevel.genMode === "daily" &&
    currentLevel.dateKey === todayKey,
  );

  if (saved && isSnapshotForDaily(saved.snapshot, todayKey)) {
    if (
      isActiveTodayDaily &&
      isRuntimeMatchingSnapshot(saved.snapshot, {
        level: currentLevel,
        pieces: currentPieces,
        moveCount,
        hintsUsed,
      })
    ) {
      return { action: "keep", level: currentLevel, snapshot: saved.snapshot };
    }
    return { action: "restore", level: saved.level, snapshot: saved.snapshot };
  }

  // 存储受限时兜底保留内存中已操作的同日每日箱，避免入口把进行中的棋盘清零
  if (isActiveTodayDaily) {
    const currentSnapshot = createLevelSnapshot({
      level: currentLevel,
      pieces: currentPieces,
      moveCount,
      hintsUsed,
    });
    if (hasSnapshotProgress(currentSnapshot, currentLevel)) {
      return { action: "keep", level: currentLevel, snapshot: currentSnapshot };
    }
  }

  return {
    action: "fresh",
    level: generateLevel({ mode: "daily", dateKey: todayKey }),
    snapshot: null,
  };
}

/**
 * 生成封面「继续整理」按钮的文案。
 *
 * @param {object} snapshot 已校验的快照对象
 * @param {object} level 对应关卡对象
 * @returns {string} 按钮展示文案
 */
export function formatSnapshotLabel(snapshot, level) {
  if (!snapshot || !level) {
    return "打开第一只箱子";
  }
  if (snapshot.mode === "daily") {
    return `继续整理 · 每日 ${snapshot.dateKey}`;
  }
  if (snapshot.mode === "random") {
    return `继续整理 · ${level.title}`;
  }
  return `继续整理 · ${level.chapter} ${level.title}`;
}
