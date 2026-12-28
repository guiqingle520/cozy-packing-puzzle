import { areCellsAdjacent, rotateCells } from "./geometry.js";

/**
 * 纯关卡放置与软规则判定工具（零浏览器依赖，供指针交互、键盘放置与自动化测试共用）。
 */

/**
 * 计算已放入收纳盘物件的世界网格坐标列表。
 *
 * @param {object | null} piece 运行时物件对象
 * @param {string | null} [excludedPieceId=null] 需暂时视为未落盘的物件 ID（如键盘拿起移动中）
 * @returns {Array<[number, number]> | null} 世界网格坐标列表，未放置时返回 null
 */
export function getPlacedPieceWorldCells(piece, excludedPieceId = null) {
  if (!piece || !piece.placed || piece.id === excludedPieceId) {
    return null;
  }
  return rotateCells(piece.cells, piece.rot).map(([cx, cy]) => [
    piece.gridX + cx,
    piece.gridY + cy,
  ]);
}

/**
 * 获取关卡中某类固定障碍占用的全部网格坐标。
 *
 * @param {object} level 关卡定义对象
 * @param {string} target 规则目标障碍类型（"cat" 会同时匹配猫头与猫身）
 * @returns {Array<[number, number]>} 障碍格坐标列表
 */
export function getBlockedCellsForTarget(level, target) {
  return (level.blocked || [])
    .filter((cell) => (
      target === "cat"
        ? cell.kind === "cat_head" || cell.kind === "cat_body"
        : cell.kind === target
    ))
    .map((cell) => [cell.x, cell.y]);
}

/**
 * 检查物件在目标网格位置与朝向下是否存在越界、障碍碰撞或与其他已放置物件重叠。
 *
 * @param {object} options 放置检查参数
 * @param {object} options.level 当前关卡对象
 * @param {Array<object>} options.pieces 当前运行时物件列表
 * @param {string} options.pieceId 待放置物件 ID
 * @param {number} options.gx 目标网格左上角列坐标
 * @param {number} options.gy 目标网格左上角行坐标
 * @param {Array<[number, number]>} options.cells 旋转并归一化后的局部格坐标
 * @returns {{ kind: "edge" } | { kind: "blocked", cell: object } | { kind: "occupied", piece: object } | null}
 *   若可合法放置返回 null，否则返回具体冲突原因
 */
export function findPlacementIssue({ level, pieces, pieceId, gx, gy, cells }) {
  const world = cells.map(([x, y]) => [gx + x, gy + y]);
  if (world.some(([x, y]) => x < 0 || y < 0 || x >= level.cols || y >= level.rows)) {
    return { kind: "edge" };
  }
  const overlaps = (x, y) => world.some(([wx, wy]) => wx === x && wy === y);
  const blocked = (level.blocked || []).find((cell) => overlaps(cell.x, cell.y));
  if (blocked) {
    return { kind: "blocked", cell: blocked };
  }
  for (const other of pieces) {
    if (other.id === pieceId || !other.placed) {
      continue;
    }
    const otherWorld = getPlacedPieceWorldCells(other);
    if (otherWorld && otherWorld.some(([x, y]) => overlaps(x, y))) {
      return { kind: "occupied", piece: other };
    }
  }
  return null;
}

/**
 * 判定物件在给定网格位置与朝向下是否可合法放入收纳盘。
 *
 * @param {object} options 放置检查参数
 * @returns {boolean} 是否不越界、不碰撞障碍且不与其他物件重叠
 */
export function canPlacePiece(options) {
  return !findPlacementIssue(options);
}

/**
 * 评估单条关卡软规则（支持相邻、远离与紧挨特定障碍，并支持带入候选放置方案预判）。
 *
 * @param {object} rule 关卡软规则对象
 * @param {object} context 关卡运行上下文
 * @param {object} context.level 当前关卡对象
 * @param {Array<object>} context.pieces 当前运行时物件列表
 * @param {{ pieceId: string, worldCells: Array<[number, number]> } | null} [context.proposed=null] 候选放置
 * @param {string | null} [context.excludedPieceId=null] 正在被键盘拿起的已放置物件 ID
 * @returns {{ status: "pending" | "ok" | "warn", cellsA: Array<[number, number]> | null, cellsB: Array<[number, number]> | null }}
 *   规则当前满足状态及涉及的世界格坐标
 */
export function evaluateLevelRule(
  rule,
  { level, pieces, proposed = null, excludedPieceId = null },
) {
  const cellsFor = (id) => {
    if (proposed?.pieceId === id) {
      return proposed.worldCells;
    }
    const targetPiece = pieces.find((item) => item.id === id);
    return getPlacedPieceWorldCells(targetPiece, excludedPieceId);
  };

  const cellsA = cellsFor(rule.a);
  if (!cellsA) {
    return { status: "pending", cellsA: null, cellsB: null };
  }

  if (rule.type === "near_blocked") {
    const blockedCells = getBlockedCellsForTarget(level, rule.target);
    return {
      status: areCellsAdjacent(cellsA, blockedCells) ? "ok" : "warn",
      cellsA,
      cellsB: blockedCells,
    };
  }

  const cellsB = cellsFor(rule.b);
  if (!cellsB) {
    return { status: "pending", cellsA, cellsB: null };
  }

  const isAdjacent = areCellsAdjacent(cellsA, cellsB);
  if (rule.type === "apart") {
    return { status: isAdjacent ? "warn" : "ok", cellsA, cellsB: isAdjacent ? cellsB : null };
  }
  if (rule.type === "near") {
    return { status: isAdjacent ? "ok" : "warn", cellsA, cellsB };
  }
  return { status: "pending", cellsA: null, cellsB: null };
}

/**
 * 判定当前关卡是否已全部摆满且满足所有生活小叮嘱软规则。
 *
 * @param {object} level 当前关卡对象
 * @param {Array<object>} pieces 当前运行时物件列表
 * @param {string | null} [excludedPieceId=null] 正在被键盘拿起的已放置物件 ID（视为未落盘）
 * @returns {{ allPlaced: boolean, allRulesOk: boolean, isWin: boolean }} 过关判定快照
 */
export function evaluateLevelCompletion(level, pieces, excludedPieceId = null) {
  const allPlaced = pieces.length > 0 && pieces.every(
    (piece) => piece.placed && piece.id !== excludedPieceId,
  );
  if (!allPlaced) {
    return { allPlaced: false, allRulesOk: false, isWin: false };
  }
  const rules = level.rules || [];
  const allRulesOk = rules.every(
    (rule) => evaluateLevelRule(rule, { level, pieces, excludedPieceId }).status === "ok",
  );
  return { allPlaced: true, allRulesOk, isWin: allRulesOk };
}
