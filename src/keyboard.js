import { getShapeSize, rotateCells } from "./geometry.js";
import { findPlacementIssue, getPlacedPieceWorldCells } from "./rules.js";

/**
 * 纯键盘收纳交互控制器（零浏览器依赖，可在 Node.js 中完整模拟一关纯键盘通关流程）。
 */

const TRAY_ROW_THRESHOLD_MIN = 12;
const TRAY_CELL_FALLBACK = 32;
const TRAY_ROW_THRESHOLD_RATIO = 0.45;
const TRAY_ROW_SCORE_WEIGHT = 4;

function clampInt(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * 创建初始键盘交互状态。
 *
 * @returns {{
 *   active: boolean,
 *   zone: "tray" | "board",
 *   trayPieceId: string | null,
 *   cursorX: number,
 *   cursorY: number,
 *   carry: null | {
 *     pieceId: string,
 *     fromBoard: boolean,
 *     origX: number,
 *     origY: number,
 *     origRot: number,
 *   },
 * }} 键盘交互状态对象
 */
export function createKeyboardState() {
  return {
    active: false,
    zone: "tray",
    trayPieceId: null,
    cursorX: 0,
    cursorY: 0,
    carry: null,
  };
}

/**
 * 按托盘固定槽位顺序返回所有尚未放入收纳盘的物件。
 *
 * @param {Array<object>} pieces 运行时物件列表
 * @returns {Array<object>} 待收纳物件列表
 */
export function getUnplacedPieces(pieces) {
  return pieces
    .filter((piece) => !piece.placed)
    .sort((a, b) => (a.traySlot ?? 0) - (b.traySlot ?? 0));
}

/**
 * 查找收纳盘指定网格坐标上已放置的物件。
 *
 * @param {Array<object>} pieces 运行时物件列表
 * @param {number} gx 列坐标
 * @param {number} gy 行坐标
 * @returns {object | null} 命中的已放置物件，空格时返回 null
 */
export function getPieceAtBoardCell(pieces, gx, gy) {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const piece = pieces[i];
    const worldCells = getPlacedPieceWorldCells(piece);
    if (worldCells && worldCells.some(([wx, wy]) => wx === gx && wy === gy)) {
      return piece;
    }
  }
  return null;
}

/**
 * 将目标网格锚点钳制在收纳盘内部，使物件旋转后包围盒不越出箱沿。
 *
 * @param {object} level 当前关卡对象
 * @param {object} piece 目标物件对象
 * @param {object} [target] 期望位置与朝向
 * @param {number} [target.x=0] 期望列坐标
 * @param {number} [target.y=0] 期望行坐标
 * @param {number} [target.rot=piece.rot] 期望旋转角
 * @returns {{ x: number, y: number, cells: Array<[number, number]>, size: { w: number, h: number } }}
 *   钳制后的坐标与形状尺寸
 */
export function clampCursorForPiece(level, piece, { x = 0, y = 0, rot = piece.rot } = {}) {
  const cells = rotateCells(piece.cells, rot);
  const size = getShapeSize(cells);
  const maxX = Math.max(0, level.cols - size.w);
  const maxY = Math.max(0, level.rows - size.h);
  return {
    x: clampInt(x, 0, maxX),
    y: clampInt(y, 0, maxY),
    cells,
    size,
  };
}

/**
 * 在关卡装载或重置时同步键盘焦点区与初始待选物件。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {Array<object>} pieces 当前关卡运行时物件列表
 * @returns {object | null} 默认聚焦的待收纳物件（若已全放满则返回 null）
 */
export function resetKeyboardForLevel(kbState, pieces) {
  const unplaced = getUnplacedPieces(pieces);
  kbState.carry = null;
  kbState.cursorX = 0;
  kbState.cursorY = 0;
  if (unplaced.length > 0) {
    kbState.zone = "tray";
    kbState.trayPieceId = unplaced[0].id;
    return unplaced[0];
  }
  kbState.zone = "board";
  kbState.trayPieceId = null;
  return null;
}

/**
 * 在物件放置或撤销后，保持托盘焦点指向仍然未放置的合法物件。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {Array<object>} pieces 当前运行时物件列表
 * @param {number} [preferredAfterSlot=-1] 优先寻找该槽位之后的下一件待收纳物件
 * @returns {object | null} 修正后的托盘焦点物件，无待收纳物件时返回 null
 */
export function resolveNextTrayPiece(kbState, pieces, preferredAfterSlot = -1) {
  const unplaced = getUnplacedPieces(pieces);
  if (unplaced.length === 0) {
    kbState.trayPieceId = null;
    return null;
  }
  if (preferredAfterSlot >= 0) {
    const after = unplaced.find((piece) => (piece.traySlot ?? 0) > preferredAfterSlot);
    const chosen = after || unplaced[0];
    kbState.trayPieceId = chosen.id;
    return chosen;
  }
  const existing = unplaced.find((piece) => piece.id === kbState.trayPieceId);
  const chosen = existing || unplaced[0];
  kbState.trayPieceId = chosen.id;
  return chosen;
}

/**
 * 在待收纳托盘内按方向键或前后顺序切换焦点物件。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {object} options 导航上下文
 * @param {Array<object>} options.pieces 当前运行时物件列表
 * @param {"left" | "right" | "up" | "down" | "next" | "prev"} options.direction 移动方向
 * @param {Map<string, { x: number, y: number, cellSize?: number }> | null} [options.trayLayout=null]
 *   可选的托盘布局坐标映射，提供时支持按真实二维行高就近上下跳转
 * @returns {object | null} 新聚焦的待收纳物件
 */
export function navigateTrayPiece(kbState, { pieces, direction, trayLayout = null }) {
  const unplaced = getUnplacedPieces(pieces);
  if (unplaced.length === 0) {
    kbState.trayPieceId = null;
    return null;
  }

  const currentIdx = Math.max(
    0,
    unplaced.findIndex((piece) => piece.id === kbState.trayPieceId),
  );
  const current = unplaced[currentIdx];
  const currentPos = trayLayout?.get(current.id) || null;

  if (
    (direction === "up" || direction === "down") &&
    unplaced.length > 1 &&
    currentPos &&
    Number.isFinite(currentPos.y)
  ) {
    const isDown = direction === "down";
    const rowThreshold = Math.max(
      TRAY_ROW_THRESHOLD_MIN,
      (currentPos.cellSize || TRAY_CELL_FALLBACK) * TRAY_ROW_THRESHOLD_RATIO,
    );
    const candidates = unplaced.filter((piece) => {
      const pos = trayLayout.get(piece.id);
      if (!pos || !Number.isFinite(pos.y)) return false;
      return isDown
        ? pos.y - currentPos.y > rowThreshold
        : currentPos.y - pos.y > rowThreshold;
    });
    if (candidates.length > 0) {
      let best = candidates[0];
      let bestScore = Infinity;
      for (const candidate of candidates) {
        const pos = trayLayout.get(candidate.id);
        const dy = Math.abs(pos.y - currentPos.y);
        const dx = Math.abs((pos.x || 0) - (currentPos.x || 0));
        const score = dy * TRAY_ROW_SCORE_WEIGHT + dx;
        if (score < bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      kbState.zone = "tray";
      kbState.trayPieceId = best.id;
      return best;
    }
  }

  const step = direction === "left" || direction === "up" || direction === "prev" ? -1 : 1;
  const nextIdx = (currentIdx + step + unplaced.length) % unplaced.length;
  const chosen = unplaced[nextIdx];
  kbState.zone = "tray";
  kbState.trayPieceId = chosen.id;
  return chosen;
}

/**
 * 从托盘拿起一件待收纳物件并切入收纳盘目标格定位模式。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {object} options 上下文参数
 * @param {object} options.level 当前关卡对象
 * @param {Array<object>} options.pieces 当前运行时物件列表
 * @param {string} options.pieceId 待拿起的物件 ID
 * @returns {object | null} 被拿起的物件，若不存在或已放置则返回 null
 */
export function beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId }) {
  const piece = pieces.find((item) => item.id === pieceId);
  if (!piece || piece.placed) {
    return null;
  }
  cancelKeyboardCarry(kbState, pieces);
  const clamped = clampCursorForPiece(level, piece, {
    x: kbState.cursorX,
    y: kbState.cursorY,
    rot: piece.rot,
  });
  kbState.active = true;
  kbState.zone = "board";
  kbState.trayPieceId = piece.id;
  kbState.cursorX = clamped.x;
  kbState.cursorY = clamped.y;
  kbState.carry = {
    pieceId: piece.id,
    fromBoard: false,
    origX: 0,
    origY: 0,
    origRot: piece.rot,
  };
  return piece;
}

/**
 * 从收纳盘拿起一件已放置的物件，以便用方向键重新摆放、旋转或退回托盘。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {Array<object>} pieces 当前运行时物件列表
 * @param {string} pieceId 待从棋盘拿起的物件 ID
 * @returns {object | null} 被拿起的物件，未放置时返回 null
 */
export function beginKeyboardCarryFromBoard(kbState, pieces, pieceId) {
  const piece = pieces.find((item) => item.id === pieceId);
  if (!piece || !piece.placed) {
    return null;
  }
  cancelKeyboardCarry(kbState, pieces);
  kbState.active = true;
  kbState.zone = "board";
  kbState.cursorX = piece.gridX;
  kbState.cursorY = piece.gridY;
  kbState.carry = {
    pieceId: piece.id,
    fromBoard: true,
    origX: piece.gridX,
    origY: piece.gridY,
    origRot: piece.rot,
  };
  return piece;
}

/**
 * 取消当前手里尚未落盘的键盘拾取状态；若物件原本在棋盘上则还原回原位置与原朝向。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {Array<object>} pieces 当前运行时物件列表
 * @returns {{ piece: object | null, fromBoard: boolean } | null} 被取消的拾取信息
 */
export function cancelKeyboardCarry(kbState, pieces) {
  if (!kbState.carry) {
    return null;
  }
  const { pieceId, fromBoard, origX, origY, origRot } = kbState.carry;
  const piece = pieces.find((item) => item.id === pieceId) || null;
  kbState.carry = null;
  if (piece && fromBoard) {
    piece.placed = true;
    piece.gridX = origX;
    piece.gridY = origY;
    piece.rot = origRot;
    kbState.zone = "board";
    kbState.cursorX = origX;
    kbState.cursorY = origY;
  } else {
    kbState.zone = "tray";
    if (piece) {
      kbState.trayPieceId = piece.id;
    }
  }
  return { piece, fromBoard };
}

/**
 * 在收纳盘中按网格步进移动目标箱格光标。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {object} options 移动上下文
 * @param {object} options.level 当前关卡对象
 * @param {Array<object>} options.pieces 当前运行时物件列表
 * @param {number} options.dx 列偏移（-1 / 0 / 1）
 * @param {number} options.dy 行偏移（-1 / 0 / 1）
 * @returns {{ moved: boolean, x: number, y: number }} 移动结果
 */
export function moveKeyboardBoardCursor(kbState, { level, pieces, dx, dy }) {
  kbState.active = true;
  kbState.zone = "board";
  const carriedPiece = kbState.carry
    ? pieces.find((item) => item.id === kbState.carry.pieceId)
    : null;

  let nextX = kbState.cursorX + dx;
  let nextY = kbState.cursorY + dy;

  if (carriedPiece) {
    const clamped = clampCursorForPiece(level, carriedPiece, {
      x: nextX,
      y: nextY,
      rot: carriedPiece.rot,
    });
    nextX = clamped.x;
    nextY = clamped.y;
  } else {
    nextX = clampInt(nextX, 0, Math.max(0, level.cols - 1));
    nextY = clampInt(nextY, 0, Math.max(0, level.rows - 1));
  }

  const moved = nextX !== kbState.cursorX || nextY !== kbState.cursorY;
  kbState.cursorX = nextX;
  kbState.cursorY = nextY;
  return { moved, x: nextX, y: nextY };
}

/**
 * 当手里正拿着的物件发生旋转时，重新钳制目标箱格坐标，防止旋转后超出右/下箱沿。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {object} level 当前关卡对象
 * @param {object | null} piece 刚完成旋转的物件
 */
export function syncCursorAfterRotation(kbState, level, piece) {
  if (!piece || kbState.carry?.pieceId !== piece.id) {
    return;
  }
  const clamped = clampCursorForPiece(level, piece, {
    x: kbState.cursorX,
    y: kbState.cursorY,
    rot: piece.rot,
  });
  kbState.cursorX = clamped.x;
  kbState.cursorY = clamped.y;
}

/**
 * 通过快捷键在待收纳物件之间循环切换（若当前已在收纳盘定位则直接切换手里的待放物件）。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {object} options 切换上下文
 * @param {object} options.level 当前关卡对象
 * @param {Array<object>} options.pieces 当前运行时物件列表
 * @param {number} [options.step=1] 步进方向（1 为下一件，-1 为上一件）
 * @returns {object | null} 切换后选中的待收纳物件
 */
export function cycleKeyboardPiece(kbState, { level, pieces, step = 1 }) {
  const unplaced = getUnplacedPieces(pieces);
  if (unplaced.length === 0) {
    return null;
  }
  const wasOnBoard = kbState.zone === "board" || Boolean(kbState.carry);
  const currentId = kbState.carry?.pieceId || kbState.trayPieceId;
  if (kbState.carry?.fromBoard) {
    cancelKeyboardCarry(kbState, pieces);
  }
  const idx = unplaced.findIndex((piece) => piece.id === currentId);
  const nextIdx = idx < 0
    ? (step < 0 ? unplaced.length - 1 : 0)
    : (idx + step + unplaced.length) % unplaced.length;
  const target = unplaced[nextIdx];
  kbState.active = true;
  if (wasOnBoard) {
    beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId: target.id });
  } else {
    kbState.zone = "tray";
    kbState.trayPieceId = target.id;
  }
  return target;
}

/**
 * 计算收纳盘当前键盘预览快照（包含手里物件的目标箱格、合法性冲突或浏览态光标命中信息）。
 *
 * @param {object} kbState 键盘交互状态对象
 * @param {object} context 关卡运行上下文
 * @param {object} context.level 当前关卡对象
 * @param {Array<object>} context.pieces 当前运行时物件列表
 * @returns {null | {
 *   mode: "carry",
 *   piece: object,
 *   gx: number,
 *   gy: number,
 *   cells: Array<[number, number]>,
 *   worldCells: Array<[number, number]>,
 *   issue: object | null,
 * } | {
 *   mode: "inspect",
 *   gx: number,
 *   gy: number,
 *   hitPiece: object | null,
 *   blockedCell: object | null,
 * }} 预览快照
 */
export function getKeyboardPreview(kbState, { level, pieces }) {
  if (!kbState.active) {
    return null;
  }
  if (kbState.carry) {
    const piece = pieces.find((item) => item.id === kbState.carry.pieceId);
    if (!piece) {
      return null;
    }
    const clamped = clampCursorForPiece(level, piece, {
      x: kbState.cursorX,
      y: kbState.cursorY,
      rot: piece.rot,
    });
    const gx = clamped.x;
    const gy = clamped.y;
    const worldCells = clamped.cells.map(([cx, cy]) => [gx + cx, gy + cy]);
    const issue = findPlacementIssue({
      level,
      pieces,
      pieceId: piece.id,
      gx,
      gy,
      cells: clamped.cells,
    });
    return {
      mode: "carry",
      piece,
      gx,
      gy,
      cells: clamped.cells,
      worldCells,
      issue,
    };
  }
  if (kbState.zone === "board") {
    const gx = clampInt(kbState.cursorX, 0, Math.max(0, level.cols - 1));
    const gy = clampInt(kbState.cursorY, 0, Math.max(0, level.rows - 1));
    const hitPiece = getPieceAtBoardCell(pieces, gx, gy);
    const blockedCell = (level.blocked || []).find((cell) => cell.x === gx && cell.y === gy) || null;
    return {
      mode: "inspect",
      gx,
      gy,
      hitPiece,
      blockedCell,
    };
  }
  return null;
}

/**
 * 将放置冲突原因格式化为简明中文提示。
 *
 * @param {object | null} issue 放置冲突对象
 * @returns {string} 面向玩家的简短原因文案
 */
export function formatPlacementIssueReason(issue) {
  if (!issue) {
    return "";
  }
  if (issue.kind === "occupied") {
    return `已有「${issue.piece.name}」`;
  }
  if (issue.kind === "blocked") {
    return `有${issue.cell.label || "固定装饰"}`;
  }
  return "超出箱沿";
}

/**
 * 生成供无障碍读屏与状态提示使用的中文状态播报文案。
 *
 * @param {object} context 状态上下文
 * @param {object} context.kbState 键盘交互状态对象
 * @param {Array<object>} context.pieces 当前运行时物件列表
 * @param {object | null} context.preview 当前收纳盘键盘预览快照
 * @returns {string} 状态播报文本
 */
export function formatKeyboardStatus({ kbState, pieces, preview }) {
  if (!kbState.active) {
    return "";
  }
  if (preview?.mode === "carry") {
    const posText = `第 ${preview.gy + 1} 行第 ${preview.gx + 1} 列`;
    if (!preview.issue) {
      return `已选「${preview.piece.name}」，目标${posText}，可放置，按 Enter 放入，按 R 旋转。`;
    }
    const reason = formatPlacementIssueReason(preview.issue);
    return `已选「${preview.piece.name}」，目标${posText}，不可放置（${reason}），请用方向键换个空位。`;
  }
  if (preview?.mode === "inspect") {
    const posText = `收纳盘第 ${preview.gy + 1} 行第 ${preview.gx + 1} 列`;
    if (preview.hitPiece) {
      return `${posText}，已放「${preview.hitPiece.name}」，按 Enter 拿起移动，按 R 旋转，按 Backspace 放回待收纳区。`;
    }
    if (preview.blockedCell) {
      return `${posText}，固定物件「${preview.blockedCell.label || "装饰"}」，按 Enter 互动。`;
    }
    return `${posText}，空格。`;
  }
  if (kbState.zone === "tray" && kbState.trayPieceId) {
    const trayPiece = pieces.find((item) => item.id === kbState.trayPieceId && !item.placed);
    if (trayPiece) {
      return `待收纳：「${trayPiece.name}」，占 ${trayPiece.cells.length} 格，按 Enter 拿起放入收纳盘，按 R 旋转。`;
    }
  }
  return "";
}
