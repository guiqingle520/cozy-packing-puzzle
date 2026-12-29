import { getShapeSize, rotateCells } from "./geometry.js";
import {
  formatKeyboardStatus,
  formatPlacementIssueReason,
  getKeyboardPreview,
} from "./keyboard.js";
import { drawPiece, roundRectPath } from "./art.js";

/**
 * 键盘工作台 DOM 焦点层与画布视觉反馈模块。
 * 负责无障碍焦点同步、屏幕阅读器播报及纯键盘目标箱格 / 非法落点绘制。
 */

const TRAY_ARROW_DIR_MAP = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

const BOARD_MOVE_MAP = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  a: [-1, 0],
  A: [-1, 0],
  d: [1, 0],
  D: [1, 0],
  w: [0, -1],
  W: [0, -1],
  s: [0, 1],
  S: [0, 1],
};

/**
 * 从运行时物件列表提取托盘二维布局坐标映射，供纯逻辑导航显式消费。
 *
 * @param {Array<object>} pieces 运行时物件列表
 * @returns {Map<string, { x: number, y: number, cellSize: number }>} 物件 ID 到托盘坐标的映射
 */
export function buildTrayLayoutMap(pieces) {
  const layoutMap = new Map();
  for (const piece of pieces) {
    layoutMap.set(piece.id, {
      x: piece.trayX,
      y: piece.trayY,
      cellSize: piece.trayCellSize,
    });
  }
  return layoutMap;
}

/**
 * 创建键盘工作台 DOM 焦点层控制器，管理托盘物件按钮、收纳盘焦点目标与 aria-live 播报。
 *
 * @param {object} options DOM 引用与事件回调
 * @param {HTMLElement | null} options.elKbTrayList 托盘无障碍按钮容器
 * @param {HTMLElement | null} options.elBoardFocus 收纳盘无障碍焦点元素
 * @param {HTMLElement | null} options.elKbLiveStatus aria-live 播报元素
 * @param {Function} options.onTrayFocus 托盘按钮获焦回调 `(piece, btn) => void`
 * @param {Function} options.onTrayActivate 托盘按钮激活回调 `(pieceId) => void`
 * @param {Function} options.onTrayArrow 托盘按钮方向键回调 `(direction) => void`
 * @param {Function} options.onBoardFocus 收纳盘获焦回调 `(el) => void`
 * @param {Function} options.onBoardMove 收纳盘方向键移动回调 `(dx, dy) => void`
 * @param {Function} options.onBoardActivate 收纳盘 Enter/Space 激活回调 `() => void`
 * @param {Function} options.onBoardReturn 收纳盘 Backspace/Delete 退回回调 `() => void`
 * @returns {object} 焦点层控制 API
 */
export function createKeyboardFocusLayer({
  elKbTrayList,
  elBoardFocus,
  elKbLiveStatus,
  onTrayFocus,
  onTrayActivate,
  onTrayArrow,
  onBoardFocus,
  onBoardMove,
  onBoardActivate,
  onBoardReturn,
}) {
  const trayButtonMap = new Map();
  let lastAnnouncedStatus = "";

  elBoardFocus?.addEventListener("focus", () => {
    onBoardFocus?.(elBoardFocus);
  });

  elBoardFocus?.addEventListener("keydown", (event) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey && BOARD_MOVE_MAP[event.key]) {
      event.preventDefault();
      event.stopPropagation();
      const [dx, dy] = BOARD_MOVE_MAP[event.key];
      onBoardMove?.(dx, dy);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      onBoardActivate?.();
      return;
    }
    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      event.stopPropagation();
      onBoardReturn?.();
    }
  });

  /**
   * 重置去重播报缓存（切关或重开时调用）。
   */
  function resetAnnouncement() {
    lastAnnouncedStatus = "";
  }

  /**
   * 按关卡物件列表重建持久化的托盘按钮（避免每次布局刷新销毁聚焦节点）。
   *
   * @param {Array<object>} pieces 当前关卡运行时物件列表
   */
  function rebuildTrayButtons(pieces) {
    if (!elKbTrayList) return;
    elKbTrayList.replaceChildren();
    trayButtonMap.clear();

    const sortedPieces = [...pieces].sort((a, b) => a.traySlot - b.traySlot);
    for (const piece of sortedPieces) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "kb-tray-piece";
      btn.dataset.pieceId = piece.id;

      btn.addEventListener("focus", () => {
        onTrayFocus?.(piece, btn);
      });

      btn.addEventListener("click", () => {
        onTrayActivate?.(piece.id);
      });

      btn.addEventListener("keydown", (event) => {
        const dir = TRAY_ARROW_DIR_MAP[event.key];
        if (!dir) return;
        event.preventDefault();
        event.stopPropagation();
        onTrayArrow?.(dir);
      });

      trayButtonMap.set(piece.id, btn);
      elKbTrayList.appendChild(btn);
    }
  }

  /**
   * 获取当前工作台的主聚焦目标（拿起物件时为收纳盘，否则为当前待收纳物件按钮）。
   *
   * @param {object} kbState 键盘状态对象
   * @returns {HTMLElement | null} 目标可聚焦元素
   */
  function getPrimaryTarget(kbState) {
    if (kbState.carry) {
      return elBoardFocus;
    }
    if (kbState.trayPieceId) {
      const preferredBtn = trayButtonMap.get(kbState.trayPieceId);
      if (preferredBtn && !preferredBtn.hidden && !preferredBtn.disabled) {
        return preferredBtn;
      }
    }
    for (const btn of trayButtonMap.values()) {
      if (!btn.hidden && !btn.disabled) {
        return btn;
      }
    }
    return elBoardFocus;
  }

  /**
   * 将布局矩形与物件状态同步至键盘无障碍焦点层。
   *
   * @param {object} snapshot 当前渲染与状态快照
   * @param {object} snapshot.level 当前关卡对象
   * @param {Array<object>} snapshot.pieces 当前运行时物件列表
   * @param {object} snapshot.layout 当前画布布局信息
   * @param {object} snapshot.kbState 键盘状态对象
   * @param {string | null} snapshot.selectedId 当前选中物件 ID
   * @param {boolean} snapshot.levelWon 是否已通关
   */
  function syncDom({ level, pieces, layout, kbState, selectedId, levelWon }) {
    if (!elBoardFocus || !elKbTrayList) return;
    const bp = layout.boxPanel;
    if (bp && bp.w > 0 && bp.h > 0) {
      elBoardFocus.style.left = `${bp.x + 2}px`;
      elBoardFocus.style.top = `${bp.y + 2}px`;
      elBoardFocus.style.width = `${bp.w - 4}px`;
      elBoardFocus.style.height = `${bp.h - 4}px`;
    }
    elBoardFocus.tabIndex = levelWon ? -1 : 0;

    for (const piece of pieces) {
      const btn = trayButtonMap.get(piece.id);
      if (!btn) continue;
      const isAvailable = !piece.placed && !levelWon;
      btn.hidden = !isAvailable;
      btn.disabled = !isAvailable;
      if (isAvailable && piece.trayCellSize > 0) {
        const sz = getShapeSize(rotateCells(piece.cells, piece.rot));
        const pieceBottom = piece.trayY + sz.h * piece.trayCellSize;
        const cardBottom = piece.trayLabel
          ? Math.max(pieceBottom + 6, piece.trayLabel.y + 10)
          : pieceBottom + 6;
        const cardW = Math.max(
          sz.w * piece.trayCellSize + 12,
          piece.trayLabel ? Math.min(piece.trayLabel.width, 84) : 0,
        );
        const centerX = piece.trayX + (sz.w * piece.trayCellSize) / 2;
        btn.style.left = `${Math.round(centerX - cardW / 2)}px`;
        btn.style.top = `${Math.round(piece.trayY - 6)}px`;
        btn.style.width = `${Math.max(28, Math.round(cardW))}px`;
        btn.style.height = `${Math.max(28, Math.round(cardBottom - (piece.trayY - 6)))}px`;
      }
      const selectedSuffix = selectedId === piece.id ? "，已选中" : "";
      btn.setAttribute(
        "aria-label",
        `${piece.name}，占 ${piece.cells.length} 格${selectedSuffix}，按 Enter 拿起放入收纳盘，按 R 旋转`,
      );
    }

    for (const btn of trayButtonMap.values()) {
      btn.removeAttribute("data-screen-focus");
    }
    elBoardFocus.removeAttribute("data-screen-focus");
    getPrimaryTarget(kbState)?.setAttribute("data-screen-focus", "");

    const preview = getKeyboardPreview(kbState, { level, pieces });
    const liveBoardDesc = formatKeyboardStatus({ kbState, pieces, preview });
    elBoardFocus.setAttribute(
      "aria-label",
      liveBoardDesc || `收纳盘 ${level.cols} 乘 ${level.rows} 网格，用方向键移动目标箱格，按 Enter 放置或拿起物件，按 R 旋转`,
    );
  }

  /**
   * 聚焦指定待收纳物件对应的托盘按钮。
   *
   * @param {string} pieceId 物件 ID
   */
  function focusPiece(pieceId) {
    trayButtonMap.get(pieceId)?.focus({ preventScroll: true });
  }

  /**
   * 聚焦收纳盘网格元素。
   */
  function focusBoard() {
    elBoardFocus?.focus({ preventScroll: true });
  }

  /**
   * 判断当前文档焦点是否位于托盘按钮组内。
   *
   * @returns {boolean} 是否聚焦在托盘内
   */
  function hasTrayFocus() {
    return Boolean(elKbTrayList?.contains(document.activeElement));
  }

  /**
   * 判断当前文档焦点是否位于收纳盘网格上。
   *
   * @returns {boolean} 是否聚焦在收纳盘
   */
  function hasBoardFocus() {
    return document.activeElement === elBoardFocus;
  }

  /**
   * 向 aria-live 区域播报最新键盘状态（相同文案自动去重）。
   *
   * @param {object} context 状态上下文
   * @param {object} context.level 当前关卡对象
   * @param {Array<object>} context.pieces 当前运行时物件列表
   * @param {object} context.kbState 键盘状态对象
   * @param {string | null} [context.explicitText=null] 显式指定播报文案
   */
  function announceStatus({ level, pieces, kbState, explicitText = null }) {
    if (!elKbLiveStatus) return;
    const preview = getKeyboardPreview(kbState, { level, pieces });
    const message = explicitText ?? formatKeyboardStatus({ kbState, pieces, preview });
    if (message && message !== lastAnnouncedStatus) {
      lastAnnouncedStatus = message;
      elKbLiveStatus.textContent = message;
    }
  }

  return {
    resetAnnouncement,
    rebuildTrayButtons,
    getPrimaryTarget,
    syncDom,
    focusPiece,
    focusBoard,
    hasTrayFocus,
    hasBoardFocus,
    announceStatus,
  };
}

function drawCellCornerBrackets(ctx, { x, y, size, color }) {
  const arm = Math.max(7, Math.round(size * 0.22));
  const inset = 2;
  const x0 = x + inset;
  const y0 = y + inset;
  const x1 = x + size - inset;
  const y1 = y + size - inset;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x0, y0 + arm);
  ctx.lineTo(x0, y0);
  ctx.lineTo(x0 + arm, y0);
  ctx.moveTo(x1 - arm, y0);
  ctx.lineTo(x1, y0);
  ctx.lineTo(x1, y0 + arm);
  ctx.moveTo(x0, y1 - arm);
  ctx.lineTo(x0, y1);
  ctx.lineTo(x0 + arm, y1);
  ctx.moveTo(x1 - arm, y1);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1, y1 - arm);
  ctx.stroke();
  ctx.restore();
}

/**
 * 绘制待收纳托盘的槽位虚线框、物件名称以及键盘焦点卡片高亮。
 *
 * @param {CanvasRenderingContext2D} ctx 2D 绘图上下文
 * @param {object} snapshot 绘制快照
 * @param {Array<object>} snapshot.pieces 运行时物件列表
 * @param {object} snapshot.kbState 键盘状态对象
 * @param {object | null} snapshot.drag 当前指针拖拽状态
 * @param {boolean} snapshot.levelWon 是否已通关
 */
export function drawTrayFocusGuides(ctx, { pieces, kbState, drag, levelWon }) {
  const focusedTrayId = (
    kbState.active &&
    !levelWon &&
    kbState.zone === "tray" &&
    !kbState.carry
  )
    ? kbState.trayPieceId
    : null;

  ctx.save();
  ctx.fillStyle = "#6f5341";
  ctx.font = '600 11px "Noto Sans SC", "Microsoft YaHei", sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (const piece of pieces) {
    const cells = rotateCells(piece.cells, piece.rot);
    const { w, h } = getShapeSize(cells);
    const s = piece.trayCellSize;
    const isFocusedSlot = focusedTrayId === piece.id && !piece.placed;
    if (isFocusedSlot) {
      const pieceBottom = piece.trayY + h * s;
      const cardBottom = piece.trayLabel
        ? Math.max(pieceBottom + 6, piece.trayLabel.y + 10)
        : pieceBottom + 6;
      const cardW = Math.max(
        w * s + 12,
        piece.trayLabel ? Math.min(piece.trayLabel.width, 84) : 0,
      );
      const cardX = piece.trayX + (w * s - cardW) / 2;
      ctx.save();
      roundRectPath(ctx, cardX, piece.trayY - 6, cardW, cardBottom - (piece.trayY - 6), 13);
      ctx.fillStyle = "rgba(138, 175, 101, 0.2)";
      ctx.fill();
      ctx.restore();
    } else {
      roundRectPath(ctx, piece.trayX - 4, piece.trayY - 4, w * s + 8, h * s + 8, 11);
      ctx.strokeStyle = "rgba(151, 107, 67, 0.38)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.stroke();
    }
    if (piece.trayLabel && !piece.placed && drag?.pieceId !== piece.id) {
      const { x, y, width } = piece.trayLabel;
      ctx.fillStyle = isFocusedSlot ? "#354d2d" : "#6f5341";
      ctx.fillText(piece.name, x, y, width);
    }
  }
  ctx.restore();
}

/**
 * 绘制键盘在收纳盘上的目标箱格高亮（包含浏览光标与携带预览的合法/非法落点状态）。
 *
 * @param {CanvasRenderingContext2D} ctx 2D 绘图上下文
 * @param {object} snapshot 绘制快照
 * @param {object | null} snapshot.kbPreview 当前键盘预览快照
 * @param {object} snapshot.boardRect 收纳盘矩形
 * @param {number} snapshot.cellSize 单格边长（CSS 像素）
 * @param {number} snapshot.invalidFlashSec 非法落点闪烁剩余秒数
 * @param {boolean} snapshot.levelWon 是否已通关
 */
export function drawKeyboardTargetCells(
  ctx,
  { kbPreview, boardRect, cellSize, invalidFlashSec, levelWon },
) {
  if (!kbPreview || levelWon) return;

  if (kbPreview.mode === "inspect") {
    const cx = boardRect.x + kbPreview.gx * cellSize;
    const cy = boardRect.y + kbPreview.gy * cellSize;
    ctx.save();
    ctx.fillStyle = "rgba(138, 175, 101, 0.2)";
    ctx.strokeStyle = "#45633b";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    roundRectPath(ctx, cx + 4, cy + 4, cellSize - 8, cellSize - 8, 9);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawCellCornerBrackets(ctx, { x: cx, y: cy, size: cellSize, color: "#45633b" });
    return;
  }

  if (kbPreview.mode === "carry") {
    const ok = !kbPreview.issue;
    const isFlashing = invalidFlashSec > 0;
    ctx.save();
    ctx.fillStyle = ok
      ? "rgba(107, 146, 94, 0.44)"
      : (isFlashing ? "rgba(214, 86, 66, 0.48)" : "rgba(206, 108, 86, 0.3)");
    ctx.strokeStyle = ok ? "#45633b" : "#a53e2e";
    ctx.lineWidth = 2.2;
    if (!ok) ctx.setLineDash([4, 4]);
    for (const [wx, wy] of kbPreview.worldCells) {
      const rx = boardRect.x + wx * cellSize + 3;
      const ry = boardRect.y + wy * cellSize + 3;
      roundRectPath(ctx, rx, ry, cellSize - 6, cellSize - 6, 9);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    const [leadX, leadY] = kbPreview.worldCells[0];
    drawCellCornerBrackets(ctx, {
      x: boardRect.x + leadX * cellSize,
      y: boardRect.y + leadY * cellSize,
      size: cellSize,
      color: ok ? "#35522c" : "#9c3323",
    });
  }
}

/**
 * 绘制键盘拿在手里悬浮于收纳盘上方的预览物件及合法/非法角标。
 *
 * @param {CanvasRenderingContext2D} ctx 2D 绘图上下文
 * @param {object} snapshot 绘制快照
 * @param {object | null} snapshot.kbPreview 当前键盘预览快照
 * @param {object} snapshot.boardRect 收纳盘矩形
 * @param {number} snapshot.cellSize 单格边长（CSS 像素）
 * @param {number} snapshot.invalidFlashSec 非法落点闪烁剩余秒数
 * @param {object} snapshot.pieceTransform VFX 弹性变换参数
 * @param {boolean} snapshot.reducedMotion 是否启用减少动态效果
 * @param {boolean} snapshot.levelWon 是否已通关
 */
export function drawKeyboardCarriedPiece(
  ctx,
  { kbPreview, boardRect, cellSize, invalidFlashSec, pieceTransform, reducedMotion, levelWon },
) {
  if (!kbPreview || kbPreview.mode !== "carry" || levelWon) return;
  const { piece, gx, gy, cells, worldCells, issue } = kbPreview;
  const ok = !issue;
  const isFlashing = invalidFlashSec > 0;
  const shakeX = (!reducedMotion && isFlashing)
    ? Math.sin(invalidFlashSec * Math.PI * 14) * 4.5
    : 0;

  drawPiece(
    ctx,
    piece,
    cells,
    boardRect.x + gx * cellSize,
    boardRect.y + gy * cellSize,
    cellSize,
    {
      ...pieceTransform,
      offsetX: (pieceTransform.offsetX || 0) + shakeX,
      offsetY: (pieceTransform.offsetY || 0) - 4,
      lifted: true,
      selected: true,
      invalid: isFlashing || piece.invalidTimer > 0,
      alpha: ok ? 0.9 : 0.72,
      scale: 1.03,
    },
  );

  const [leadX, leadY] = worldCells[0];
  const badgeX = boardRect.x + leadX * cellSize + 13;
  const badgeY = boardRect.y + leadY * cellSize + 13;
  ctx.save();
  ctx.fillStyle = ok ? "#45633b" : "#a53e2e";
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fffaf0";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = "#fffaf0";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ok ? "✓" : "×", badgeX, badgeY + 0.5);
  ctx.restore();
}

/**
 * 计算收纳盘与待收纳面板右上角动态状态文案。
 *
 * @param {object} context 面板状态上下文
 * @param {object} context.level 当前关卡对象
 * @param {Array<object>} context.pieces 运行时物件列表
 * @param {number} context.placedCount 已放置物件数
 * @param {object} context.kbState 键盘状态对象
 * @param {object | null} context.kbPreview 当前键盘预览快照
 * @param {object | null} context.activePiece 当前活跃物件
 * @param {boolean} context.levelWon 是否已通关
 * @returns {{ boxDetail: string, trayDetail: string }} 两个面板的副标题文案
 */
export function getWorkbenchHeaderDetails({
  level,
  pieces,
  placedCount,
  kbState,
  kbPreview,
  activePiece,
  levelWon,
}) {
  let boxDetail = `${level.cols} × ${level.rows}`;
  let trayDetail = activePiece?.name || `剩余 ${pieces.length - placedCount} 件`;
  if (!kbState.active || levelWon) {
    return { boxDetail, trayDetail };
  }

  if (kbPreview?.mode === "carry") {
    boxDetail = kbPreview.issue
      ? `不可放 · ${formatPlacementIssueReason(kbPreview.issue)}`
      : `第 ${kbPreview.gy + 1} 行 ${kbPreview.gx + 1} 列 · Enter 放入`;
    trayDetail = `已选：${kbPreview.piece.name}`;
  } else if (kbPreview?.mode === "inspect") {
    if (kbPreview.hitPiece) {
      boxDetail = `${kbPreview.hitPiece.name} · Enter 拿起`;
    } else if (kbPreview.blockedCell) {
      boxDetail = `${kbPreview.blockedCell.label || "装饰"} · Enter 互动`;
    } else {
      boxDetail = `第 ${kbPreview.gy + 1} 行 ${kbPreview.gx + 1} 列 · 空格`;
    }
  } else if (kbState.zone === "tray" && kbState.trayPieceId) {
    const focusedPiece = pieces.find((item) => item.id === kbState.trayPieceId && !item.placed);
    if (focusedPiece) {
      trayDetail = `${focusedPiece.name} · Enter 拿起`;
    }
  }
  return { boxDetail, trayDetail };
}
