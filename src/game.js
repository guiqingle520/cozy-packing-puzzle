import { LEVELS, rotateCells, getShapeSize } from "./levels.js";
import {
  getPaperPattern,
  roundRectPath,
  drawStorageBox,
  drawPiece,
  drawClosingRibbon,
} from "./art.js";
import { audio } from "./audio.js";

const STORAGE_KEY = "cozy_pack_progress_v1";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

// UI 元素
const elSubtitle = document.getElementById("scene-subtitle");
const elPlacedCount = document.getElementById("placed-count");
const elStoryIntro = document.getElementById("story-intro");
const elRulesBar = document.getElementById("rules-bar");
const elTitleOverlay = document.getElementById("title-overlay");
const elWinOverlay = document.getElementById("win-overlay");
const elChaptersOverlay = document.getElementById("chapters-overlay");
const elChaptersGrid = document.getElementById("chapters-grid");
const elChaptersProgress = document.getElementById("chapters-progress");

const btnStart = document.getElementById("btn-start");
const btnOpenChaptersTitle = document.getElementById("btn-open-chapters-from-title");
const btnChapters = document.getElementById("btn-chapters");
const btnCloseChapters = document.getElementById("btn-close-chapters");
const btnSound = document.getElementById("btn-sound");
const btnRotate = document.getElementById("btn-rotate");
const btnUndo = document.getElementById("btn-undo");
const btnHint = document.getElementById("btn-hint");
const btnReset = document.getElementById("btn-reset");
const btnReplay = document.getElementById("btn-replay");
const btnNextLevel = document.getElementById("btn-next-level");

const elWinEmoji = document.getElementById("win-emoji");
const elWinChapter = document.getElementById("win-chapter");
const elWinDate = document.getElementById("win-date");
const elWinTitle = document.getElementById("win-title");
const elWinStory = document.getElementById("win-story");
const elWinStats = document.getElementById("win-stats");

// 游戏状态
let dpr = Math.min(window.devicePixelRatio || 1, 2);
let viewW = 800;
let viewH = 600;
let time = 0;

let levelIndex = 0;
let level = LEVELS[0];
let pieces = []; // 运行时物件状态
let undoStack = [];
let selectedId = null;
let hoveredId = null;
let hintTarget = null; // { pieceId, cells, x, y, until }
let levelWon = false;
let winAnim = 0; // 0..1 盖箱系丝带动画进度
let winTimers = []; // 待清理的过关延时定时器
let decorPulse = {}; // 障碍物点击互动动画进度
let hintsUsed = 0;
let moveCount = 0;

// 拖拽状态
let drag = null;
// { pieceId, startX, startY, offsetX, offsetY, pointerX, pointerY, origPlaced, origX, origY, origRot, moved }
let lastClick = { id: null, time: 0 };

// 布局缓存
let layout = {
  cellSize: 64,
  trayScale: 0.72,
  boardRect: { x: 0, y: 0, w: 0, h: 0 },
  trayRect: { x: 0, y: 0, w: 0, h: 0 },
  isPortrait: false,
};

// 粒子系统（背景花瓣 + 放置闪光）
const ambient = [];
const bursts = [];

// 进度持久化（兼容旧存档结构）
function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      completed: parsed.completed && typeof parsed.completed === "object" ? parsed.completed : {},
      stats: parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {},
      lastLevelId: Number.isInteger(parsed.lastLevelId) ? parsed.lastLevelId : null,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { completed: {}, stats: {}, lastLevelId: null, muted: false };
  }
}

function saveProgress(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

let progress = loadProgress();
audio.muted = progress.muted;
btnSound.textContent = progress.muted ? "🔇" : "🔊";

function initAmbient() {
  ambient.length = 0;
  const colors = ["#f2c6b6", "#f7e2a3", "#c8dec2", "#dce9f2", "#fff5dc"];
  for (let i = 0; i < 22; i++) {
    ambient.push({
      x: Math.random() * 1400,
      y: Math.random() * 900,
      size: 2.5 + Math.random() * 3.8,
      vx: -6 + Math.random() * 12,
      vy: 10 + Math.random() * 16,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.9,
      alpha: 0.25 + Math.random() * 0.3,
      color: colors[i % colors.length],
      isPetal: Math.random() > 0.45,
    });
  }
}

function spawnBurst(x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const spd = 45 + Math.random() * 85;
    bursts.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 20,
      life: 0,
      maxLife: 0.45 + Math.random() * 0.25,
      size: 3 + Math.random() * 4,
      color: i % 2 === 0 ? color : "#fff4cc",
    });
  }
}

function clearWinTimers() {
  for (const id of winTimers) clearTimeout(id);
  winTimers = [];
}

// 加载指定关卡
function loadLevel(idx) {
  clearWinTimers();
  levelIndex = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
  level = LEVELS[levelIndex];
  // 记住上次游玩的关卡
  if (progress.lastLevelId !== level.id) {
    progress.lastLevelId = level.id;
    saveProgress(progress);
  }
  pieces = level.pieces.map((p, i) => ({
    ...p,
    rot: p.initRot || 0,
    placed: false,
    gridX: 0,
    gridY: 0,
    traySlot: i,
    trayX: 0,
    trayY: 0,
    invalidTimer: 0,
  }));
  undoStack = [];
  selectedId = null;
  hoveredId = null;
  hintTarget = null;
  drag = null;
  levelWon = false;
  winAnim = 0;
  decorPulse = {};
  hintsUsed = 0;
  moveCount = 0;

  elSubtitle.textContent = `${level.chapter} · ${level.title}`;
  elStoryIntro.textContent = level.intro;
  elWinOverlay.classList.remove("visible");
  elWinOverlay.setAttribute("aria-hidden", "true");

  computeLayout();
  updateHud();
}

function pushUndo() {
  undoStack.push(
    pieces.map((p) => ({
      id: p.id,
      placed: p.placed,
      gridX: p.gridX,
      gridY: p.gridY,
      rot: p.rot,
    }))
  );
  if (undoStack.length > 40) undoStack.shift();
}

function updateHud() {
  const placed = pieces.filter((p) => p.placed).length;
  elPlacedCount.textContent = `${placed} / ${pieces.length}`;
  btnUndo.disabled = undoStack.length === 0;
  btnRotate.disabled = !selectedId;
  renderRules();
}

// 规则判定：计算两个格子集合是否上下左右紧挨
function areCellsAdjacent(cellsA, cellsB) {
  for (const [ax, ay] of cellsA) {
    for (const [bx, by] of cellsB) {
      if (Math.abs(ax - bx) + Math.abs(ay - by) === 1) return true;
    }
  }
  return false;
}

function getPieceWorldCells(piece) {
  if (!piece || !piece.placed) return null;
  return rotateCells(piece.cells, piece.rot).map(([cx, cy]) => [piece.gridX + cx, piece.gridY + cy]);
}

function evaluateRule(rule) {
  const pA = pieces.find((p) => p.id === rule.a);
  const cA = getPieceWorldCells(pA);
  if (!cA) return "pending";

  if (rule.type === "near_blocked") {
    const blockedCells = level.blocked
      .filter((b) => (rule.target === "cat" ? b.kind === "cat_head" || b.kind === "cat_body" : b.kind === rule.target))
      .map((b) => [b.x, b.y]);
    return areCellsAdjacent(cA, blockedCells) ? "ok" : "warn";
  }

  const pB = pieces.find((p) => p.id === rule.b);
  const cB = getPieceWorldCells(pB);
  if (!cB) return "pending";

  const adj = areCellsAdjacent(cA, cB);
  if (rule.type === "apart") return adj ? "warn" : "ok";
  if (rule.type === "near") return adj ? "ok" : "warn";
  return "pending";
}

function renderRules() {
  if (!elRulesBar) return;
  const rules = level.rules || [];
  if (!rules.length) {
    elRulesBar.innerHTML = "";
    return;
  }
  elRulesBar.innerHTML = "";
  for (const r of rules) {
    const st = evaluateRule(r);
    const chip = document.createElement("span");
    chip.className = `rule-chip${st === "ok" ? " ok" : st === "warn" ? " warn" : ""}`;
    const icon = st === "ok" ? "✓" : st === "warn" ? "!" : "○";
    chip.textContent = `${icon} ${r.text}`;
    elRulesBar.appendChild(chip);
  }
}

// 响应式布局计算：宽屏左右分布，竖屏上下分布
function computeLayout() {
  const dockSpace = 76;
  const padX = Math.max(16, viewW * 0.035);
  const padY = 16;
  const availW = viewW - padX * 2;
  const availH = Math.max(260, viewH - dockSpace - padY * 2);

  const isPortrait = viewW < 760 || viewH > viewW * 1.1;
  layout.isPortrait = isPortrait;

  if (!isPortrait) {
    // 桌面端：左侧收纳箱 (~54%)，右侧托盘 (~42%)
    const boxAreaW = availW * 0.52;
    const trayAreaW = availW * 0.43;
    const maxCellW = (boxAreaW - 44) / level.cols;
    const maxCellH = (availH - 56) / level.rows;
    const cellSize = Math.max(42, Math.min(84, Math.floor(Math.min(maxCellW, maxCellH))));

    const bw = cellSize * level.cols;
    const bh = cellSize * level.rows;
    const totalContentW = bw + 48 + trayAreaW;
    const startX = (viewW - totalContentW) / 2 + 20;

    layout.cellSize = cellSize;
    layout.boardRect = {
      x: Math.round(startX),
      y: Math.round(padY + (availH - bh) / 2),
      w: bw,
      h: bh,
    };
    layout.trayRect = {
      x: Math.round(startX + bw + 48),
      y: Math.round(padY + Math.max(8, (availH - Math.min(availH, 460)) / 2)),
      w: Math.round(trayAreaW),
      h: Math.round(Math.min(availH, 460)),
    };
  } else {
    // 移动端 / 窄屏：上方收纳箱，下方托盘
    const boxAreaH = availH * 0.54;
    const trayAreaH = availH * 0.42;
    const maxCellW = (availW - 36) / level.cols;
    const maxCellH = (boxAreaH - 36) / level.rows;
    const cellSize = Math.max(36, Math.min(68, Math.floor(Math.min(maxCellW, maxCellH))));

    const bw = cellSize * level.cols;
    const bh = cellSize * level.rows;
    layout.cellSize = cellSize;
    layout.boardRect = {
      x: Math.round((viewW - bw) / 2),
      y: Math.round(padY + (boxAreaH - bh) / 2 + 4),
      w: bw,
      h: bh,
    };
    layout.trayRect = {
      x: Math.round(padX),
      y: Math.round(padY + boxAreaH + 14),
      w: Math.round(availW),
      h: Math.round(trayAreaH),
    };
  }

  arrangeTrayPieces();
}

// 在托盘内美观地自动排布所有物件（严格按固定 traySlot 索引，绝不因拖拽/旋转/撤销乱跳！）
function arrangeTrayPieces() {
  const { trayRect, cellSize } = layout;
  const cols = pieces.length >= 7 ? 3 : trayRect.w < 340 ? 2 : 3;
  const rows = Math.ceil(pieces.length / cols);
  const innerPadX = 10;
  const innerPadY = 10;
  const slotW = (trayRect.w - innerPadX * 2) / cols;
  const slotH = (trayRect.h - innerPadY * 2) / Math.max(1, rows);

  // 动态选择托盘缩放比例，保证所有形状（含旋转后最大尺寸）都有充足留白不重叠
  let maxShapeDim = 2;
  for (const p of pieces) {
    for (let r = 0; r < 2; r++) {
      const sz = getShapeSize(rotateCells(p.cells, r));
      maxShapeDim = Math.max(maxShapeDim, sz.w, sz.h);
    }
  }
  const idealTrayCell = Math.min(
    cellSize * 0.68,
    (slotW - 14) / Math.max(2, maxShapeDim),
    (slotH - 14) / Math.max(2, maxShapeDim)
  );
  layout.trayCellSize = Math.max(16, Math.floor(idealTrayCell));

  for (const p of pieces) {
    const slot = p.traySlot;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const cx = trayRect.x + innerPadX + slotW * (col + 0.5);
    const cy = trayRect.y + innerPadY + slotH * (row + 0.5);
    const cells = rotateCells(p.cells, p.rot);
    const sz = getShapeSize(cells);
    p.trayX = cx - (sz.w * layout.trayCellSize) / 2;
    p.trayY = cy - (sz.h * layout.trayCellSize) / 2;
  }
}

// 碰撞检测
function isBlocked(gx, gy) {
  return level.blocked.some((b) => b.x === gx && b.y === gy);
}

function canPlace(pieceId, gx, gy, cells) {
  for (const [cx, cy] of cells) {
    const x = gx + cx;
    const y = gy + cy;
    if (x < 0 || y < 0 || x >= level.cols || y >= level.rows) return false;
    if (isBlocked(x, y)) return false;
    for (const other of pieces) {
      if (other.id === pieceId || !other.placed) continue;
      const oCells = rotateCells(other.cells, other.rot);
      for (const [ox, oy] of oCells) {
        if (other.gridX + ox === x && other.gridY + oy === y) return false;
      }
    }
  }
  return true;
}

function checkWin() {
  if (levelWon) return;
  const allPlaced = pieces.every((p) => p.placed);
  if (!allPlaced) return;

  // 若本关有生活小叮嘱规则，需全部满足才完成（未满足则温柔提醒）
  const rules = level.rules || [];
  const allRulesOk = rules.every((r) => evaluateRule(r) === "ok");
  if (!allRulesOk) {
    audio.playInvalid();
    elStoryIntro.textContent = "满格啦！再看看上方的小叮嘱，稍微调换一下位置就完美了~";
    return;
  }

  levelWon = true;
  winAnim = 0.001;
  audio.playRibbon();

  // 记录完成状态、最佳步数与零提示印章
  progress.completed[level.id] = true;
  const prev = progress.stats[level.id] || {};
  const isNoHint = hintsUsed === 0;
  const bestMoves = prev.bestMoves ? Math.min(prev.bestMoves, moveCount) : moveCount;
  const noHint = Boolean(prev.noHint || isNoHint);
  progress.stats[level.id] = { bestMoves, noHint };
  saveProgress(progress);

  // 庆祝彩花粒子（用可取消定时器，防止切关/重置后旧弹窗残留）
  const { boardRect } = layout;
  winTimers.push(
    setTimeout(() => {
      audio.playWin();
      for (let i = 0; i < 4; i++) {
        winTimers.push(
          setTimeout(() => {
            spawnBurst(
              boardRect.x + boardRect.w * (0.2 + i * 0.2),
              boardRect.y + boardRect.h * (0.3 + (i % 2) * 0.35),
              ["#eb9d7f", "#f2cf6c", "#7fa87f", "#8ebcd4"][i],
              16
            );
          }, i * 110)
        );
      }
    }, 380)
  );

  winTimers.push(
    setTimeout(() => {
      elWinEmoji.textContent = level.emoji;
      elWinChapter.textContent = `${level.chapter} · ${level.title}`;
      elWinDate.textContent = level.date;
      elWinTitle.textContent = level.winTitle;
      elWinStory.textContent = level.winStory;
      const st = progress.stats[level.id];
      const noHintBadge = st && st.noHint ? " · ⭐ 零提示印章" : "";
      const bestText = st && st.bestMoves ? `（最佳 ${st.bestMoves} 步）` : "";
      elWinStats.textContent = `整理步数：${moveCount} 步${bestText} · 使用提示：${hintsUsed} 次${noHintBadge}`;
      btnNextLevel.textContent =
        levelIndex === LEVELS.length - 1 ? "回到第一章 ↺" : "下一段时光 →";
      elWinOverlay.classList.add("visible");
      elWinOverlay.setAttribute("aria-hidden", "false");
    }, 1250)
  );
}

// 命中测试：优先检测已放置物件（从后往前），再检测托盘物件
function getPieceRenderParams(p) {
  if (p.placed) {
    return {
      x: layout.boardRect.x + p.gridX * layout.cellSize,
      y: layout.boardRect.y + p.gridY * layout.cellSize,
      s: layout.cellSize,
    };
  }
  return {
    x: p.trayX,
    y: p.trayY,
    s: layout.trayCellSize,
  };
}

function hitTestPiece(px, py) {
  // 优先检测拖拽中或已放置或托盘物件
  const order = [...pieces].reverse();
  for (const p of order) {
    const { x, y, s } = getPieceRenderParams(p);
    const cells = rotateCells(p.cells, p.rot);
    for (const [cx, cy] of cells) {
      const rx = x + cx * s;
      const ry = y + cy * s;
      if (px >= rx && px <= rx + s && py >= ry && py <= ry + s) {
        return p;
      }
    }
  }
  return null;
}

function getCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top,
  };
}

// 旋转指定物件
function rotatePiece(pieceId) {
  const p = pieces.find((item) => item.id === pieceId);
  if (!p || levelWon) return;

  const newRot = (p.rot + 1) % 4;
  if (drag && drag.pieceId === p.id) {
    // 拖拽中旋转时保持物件中心跟随指针
    const newCells = rotateCells(p.cells, newRot);
    const sz = getShapeSize(newCells);
    p.rot = newRot;
    drag.relX = sz.w / 2;
    drag.relY = sz.h / 2;
    audio.playRotate();
    arrangeTrayPieces();
    return;
  }

  if (p.placed) {
    const newCells = rotateCells(p.cells, newRot);
    // 尝试原地旋转，否则尝试向左上/四周微调吸附
    let placedPos = null;
    const offsets = [[0, 0], [-1, 0], [0, -1], [1, 0], [0, 1], [-1, -1]];
    for (const [dx, dy] of offsets) {
      if (canPlace(p.id, p.gridX + dx, p.gridY + dy, newCells)) {
        placedPos = { x: p.gridX + dx, y: p.gridY + dy };
        break;
      }
    }
    if (placedPos) {
      pushUndo();
      p.rot = newRot;
      p.gridX = placedPos.x;
      p.gridY = placedPos.y;
      moveCount++;
      audio.playRotate();
      elStoryIntro.textContent = level.intro;
      arrangeTrayPieces();
      updateHud();
      checkWin();
    } else {
      // 放不下时轻微抖动提醒
      p.invalidTimer = 0.28;
      audio.playInvalid();
    }
  } else {
    p.rot = newRot;
    audio.playRotate();
    arrangeTrayPieces();
  }
}

// 轻柔提示：找出第一个尚未按标准解摆放的物件并高亮它的目标轮廓
function showHint() {
  if (levelWon) return;
  let target = pieces.find(
    (p) =>
      !p.placed ||
      p.gridX !== p.solution.x ||
      p.gridY !== p.solution.y ||
      (p.rot % 4) !== (p.solution.rot % 4)
  );
  if (!target) target = pieces[0];
  const sol = target.solution;
  const cells = rotateCells(target.cells, sol.rot);
  hintTarget = {
    pieceId: target.id,
    cells,
    x: sol.x,
    y: sol.y,
    until: time + 4.5,
  };
  selectedId = target.id;
  hintsUsed++;
  audio.playHint();
  updateHud();
}

// 指针事件
canvas.addEventListener("pointerdown", (e) => {
  if (e.button === 2) return; // 右键留给 contextmenu 旋转
  if (levelWon) return;
  const pt = getCanvasPoint(e);
  const hit = hitTestPiece(pt.x, pt.y);
  if (!hit) {
    // 小惊喜彩蛋：点击小橘猫 / 台灯 / 盆栽 / 蝴蝶结触发可爱互动！
    const br = layout.boardRect;
    if (pt.x >= br.x && pt.x <= br.x + br.w && pt.y >= br.y && pt.y <= br.y + br.h) {
      const gx = Math.floor((pt.x - br.x) / layout.cellSize);
      const gy = Math.floor((pt.y - br.y) / layout.cellSize);
      const decor = level.blocked.find((b) => b.x === gx && b.y === gy);
      if (decor) {
        audio.ensure();
        const key = decor.kind === "cat_head" || decor.kind === "cat_body" ? "cat" : decor.kind;
        decorPulse[key] = 1;
        if (key === "cat") {
          audio.playMeow();
          spawnBurst(br.x + (gx + 0.5) * layout.cellSize, br.y + (gy + 0.3) * layout.cellSize, "#eb9d7f", 7);
        } else {
          audio.playPop();
          spawnBurst(br.x + (gx + 0.5) * layout.cellSize, br.y + (gy + 0.5) * layout.cellSize, "#f2cf6c", 6);
        }
      }
    }
    selectedId = null;
    updateHud();
    return;
  }

  audio.ensure();
  canvas.setPointerCapture(e.pointerId);
  const { x, y, s } = getPieceRenderParams(hit);

  // 计算鼠标在物件内的相对比例（拖拽时缩放到 board 的 cellSize 依然紧跟手指）
  const relX = (pt.x - x) / s;
  const relY = (pt.y - y) / s;

  selectedId = hit.id;
  drag = {
    pieceId: hit.id,
    pointerId: e.pointerId,
    startX: pt.x,
    startY: pt.y,
    pointerX: pt.x,
    pointerY: pt.y,
    relX,
    relY,
    origPlaced: hit.placed,
    origX: hit.gridX,
    origY: hit.gridY,
    origRot: hit.rot,
    moved: false,
  };

  // 将该物件置顶渲染
  pieces = [...pieces.filter((p) => p.id !== hit.id), hit];
  canvas.classList.add("dragging");
  audio.playPickup();
  updateHud();
});

canvas.addEventListener("pointermove", (e) => {
  const pt = getCanvasPoint(e);
  if (drag) {
    drag.pointerX = pt.x;
    drag.pointerY = pt.y;
    if (Math.hypot(pt.x - drag.startX, pt.y - drag.startY) > 6) {
      drag.moved = true;
    }
    return;
  }
  const hit = hitTestPiece(pt.x, pt.y);
  hoveredId = hit ? hit.id : null;
  canvas.style.cursor = hit ? "grab" : "default";
});

function finishDrag(e) {
  if (!drag) return;
  const p = pieces.find((item) => item.id === drag.pieceId);
  const wasMoved = drag.moved;
  const pointerX = drag.pointerX;
  const pointerY = drag.pointerY;
  const relX = drag.relX;
  const relY = drag.relY;
  const origPlaced = drag.origPlaced;
  const origX = drag.origX;
  const origY = drag.origY;
  const origRot = drag.origRot;

  drag = null;
  canvas.classList.remove("dragging");

  if (!p) return;

  if (!wasMoved) {
    // 单击 / 双击检测（双击快速旋转）
    const now = performance.now();
    if (lastClick.id === p.id && now - lastClick.time < 340) {
      rotatePiece(p.id);
      lastClick = { id: null, time: 0 };
    } else {
      lastClick = { id: p.id, time: now };
    }
    return;
  }

  // 计算落在棋盘上的目标网格坐标
  const drawX = pointerX - relX * layout.cellSize;
  const drawY = pointerY - relY * layout.cellSize;
  const gx = Math.round((drawX - layout.boardRect.x) / layout.cellSize);
  const gy = Math.round((drawY - layout.boardRect.y) / layout.cellSize);
  const cells = rotateCells(p.cells, p.rot);

  // 判断是否靠近棋盘区域（放宽到 0.85 格，边缘拖拽吸附更顺滑）
  const br = layout.boardRect;
  const nearBoard =
    pointerX >= br.x - layout.cellSize * 0.85 &&
    pointerX <= br.x + br.w + layout.cellSize * 0.85 &&
    pointerY >= br.y - layout.cellSize * 0.85 &&
    pointerY <= br.y + br.h + layout.cellSize * 0.85;

  if (nearBoard && canPlace(p.id, gx, gy, cells)) {
    pushUndo();
    p.placed = true;
    p.gridX = gx;
    p.gridY = gy;
    moveCount++;
    elStoryIntro.textContent = level.intro;
    hoveredId = null;
    selectedId = null;
    const ratio = pieces.filter((item) => item.placed).length / pieces.length;
    audio.playPlace(ratio);
    spawnBurst(
      br.x + (gx + 0.5) * layout.cellSize,
      br.y + (gy + 0.5) * layout.cellSize,
      p.accent,
      9
    );
    if (hintTarget && hintTarget.pieceId === p.id && gx === hintTarget.x && gy === hintTarget.y) {
      hintTarget = null;
    }
    updateHud();
    checkWin();
  } else if (!nearBoard) {
    // 拖回托盘
    if (origPlaced) {
      pushUndo();
      p.placed = false;
      moveCount++;
      elStoryIntro.textContent = level.intro;
      audio.playUndo();
      arrangeTrayPieces();
      updateHud();
    }
  } else {
    // 在棋盘上但位置冲突：回弹原位并轻晃
    p.placed = origPlaced;
    p.gridX = origX;
    p.gridY = origY;
    p.rot = origRot;
    p.invalidTimer = 0.25;
    audio.playInvalid();
    arrangeTrayPieces();
    updateHud();
  }
}

canvas.addEventListener("pointerup", finishDrag);
canvas.addEventListener("pointercancel", finishDrag);

// 右键快速旋转
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (levelWon) return;
  const pt = getCanvasPoint(e);
  const hit = hitTestPiece(pt.x, pt.y);
  if (hit) {
    selectedId = hit.id;
    rotatePiece(hit.id);
    updateHud();
  } else if (selectedId) {
    rotatePiece(selectedId);
  }
});

// 键盘快捷键
window.addEventListener("keydown", (e) => {
  if (elTitleOverlay.classList.contains("visible")) return;
  if (e.key === "r" || e.key === "R") {
    if (selectedId) rotatePiece(selectedId);
  } else if (e.key === "z" || e.key === "Z") {
    doUndo();
  } else if (e.key === "h" || e.key === "H") {
    showHint();
  }
});

function doUndo() {
  if (undoStack.length === 0 || levelWon) return;
  const snap = undoStack.pop();
  for (const s of snap) {
    const p = pieces.find((item) => item.id === s.id);
    if (p) {
      p.placed = s.placed;
      p.gridX = s.gridX;
      p.gridY = s.gridY;
      p.rot = s.rot;
    }
  }
  audio.playUndo();
  elStoryIntro.textContent = level.intro;
  arrangeTrayPieces();
  updateHud();
}

// 章节手册渲染
function openChapters() {
  const doneCount = Object.keys(progress.completed).length;
  const noHintCount = Object.values(progress.stats).filter((s) => s && s.noHint).length;
  elChaptersProgress.textContent = `已收集 ${doneCount} / ${LEVELS.length} 枚完成印章 · ⭐ 零提示 ${noHintCount} 枚`;
  elChaptersGrid.innerHTML = "";
  LEVELS.forEach((lvl, idx) => {
    const isDone = Boolean(progress.completed[lvl.id]);
    const st = progress.stats[lvl.id];
    const statText = st && st.bestMoves ? ` · 最佳 ${st.bestMoves} 步` : "";
    const badgeHtml = isDone
      ? `<span class="chapter-badge${st && st.noHint ? " gold" : ""}">${st && st.noHint ? "⭐ 零提示" : "✓ 完成"}</span>`
      : `<span class="chapter-badge">✓ 完成</span>`;
    const item = document.createElement("button");
    item.className = `chapter-item${isDone ? " done" : ""}${idx === levelIndex ? " active" : ""}`;
    item.innerHTML = `
      <div class="chapter-ico">${lvl.emoji}</div>
      <div class="chapter-meta">
        <strong>${lvl.chapter} · ${lvl.title}</strong>
        <span>${lvl.cols}×${lvl.rows} 格 · ${lvl.pieces.length} 件物件${statText}</span>
      </div>
      ${badgeHtml}
    `;
    item.addEventListener("click", () => {
      audio.ensure();
      audio.playPickup();
      elTitleOverlay.classList.remove("visible");
      elChaptersOverlay.classList.remove("visible");
      elChaptersOverlay.setAttribute("aria-hidden", "true");
      loadLevel(idx);
    });
    elChaptersGrid.appendChild(item);
  });
  elChaptersOverlay.classList.add("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "false");
}

// 按钮绑定
btnStart.addEventListener("click", () => {
  audio.ensure();
  audio.playWin();
  elTitleOverlay.classList.remove("visible");
});
btnOpenChaptersTitle.addEventListener("click", () => {
  audio.ensure();
  openChapters();
});
btnChapters.addEventListener("click", openChapters);
btnCloseChapters.addEventListener("click", () => {
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
});
btnSound.addEventListener("click", () => {
  const muted = audio.toggleMute();
  btnSound.textContent = muted ? "🔇" : "🔊";
  progress.muted = muted;
  saveProgress(progress);
});
btnRotate.addEventListener("click", () => {
  if (selectedId) rotatePiece(selectedId);
});
btnUndo.addEventListener("click", doUndo);
btnHint.addEventListener("click", showHint);
btnReset.addEventListener("click", () => {
  audio.playUndo();
  loadLevel(levelIndex);
});
btnReplay.addEventListener("click", () => {
  audio.playPickup();
  loadLevel(levelIndex);
});
btnNextLevel.addEventListener("click", () => {
  audio.playPickup();
  loadLevel(levelIndex + 1);
});

// 画布尺寸适配
function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  viewW = Math.max(320, Math.floor(rect.width));
  viewH = Math.max(300, Math.floor(rect.height));
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = viewW * dpr;
  canvas.height = viewH * dpr;
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  computeLayout();
}
window.addEventListener("resize", resizeCanvas);

// 主渲染循环
let lastTs = performance.now();
function render(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  time += dt;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewW, viewH);

  // 纸纹叠加层
  const pat = getPaperPattern(ctx);
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // 更新与绘制背景微尘/花瓣
  ctx.save();
  for (const a of ambient) {
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.rot += a.vrot * dt;
    if (a.y > viewH + 20) {
      a.y = -20;
      a.x = Math.random() * viewW;
    }
    if (a.x < -20) a.x = viewW + 20;
    if (a.x > viewW + 20) a.x = -20;
    ctx.save();
    ctx.globalAlpha = a.alpha;
    ctx.fillStyle = a.color;
    ctx.translate(a.x, a.y);
    ctx.rotate(a.rot);
    if (a.isPetal) {
      ctx.beginPath();
      ctx.ellipse(0, 0, a.size * 1.4, a.size * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, a.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  // 绘制右侧/下方待收纳托盘
  const tr = layout.trayRect;
  ctx.save();
  ctx.fillStyle = "rgba(255, 250, 240, 0.72)";
  roundRectPath(ctx, tr.x, tr.y, tr.w, tr.h, 22);
  ctx.fill();
  ctx.strokeStyle = "#cbb597";
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  roundRectPath(ctx, tr.x, tr.y, tr.w, tr.h, 22);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#8a725e";
  ctx.font = '700 11.5px "Noto Sans SC", sans-serif';
  ctx.textAlign = "left";
  ctx.fillText("待收纳小物件", tr.x + 16, tr.y - 8);
  ctx.restore();

  // 更新障碍互动弹跳衰减
  for (const k of Object.keys(decorPulse)) {
    if (decorPulse[k] > 0) {
      decorPulse[k] = Math.max(0, decorPulse[k] - dt * 1.8);
    }
  }
  // 更新过关盖箱系丝带进度
  if (levelWon && winAnim < 1) {
    winAnim = Math.min(1, winAnim + dt * 1.25);
  }

  // 绘制收纳箱底盒
  drawStorageBox(ctx, level, layout.boardRect, layout.cellSize, time, decorPulse);

  // 提示轮廓高亮（温和的金色呼吸虚线）
  if (hintTarget && time < hintTarget.until) {
    const pulse = 0.4 + Math.sin(time * 6) * 0.25;
    const br = layout.boardRect;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = "#f9d66b";
    ctx.strokeStyle = "#c98b1e";
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    for (const [cx, cy] of hintTarget.cells) {
      const rx = br.x + (hintTarget.x + cx) * layout.cellSize + 5;
      const ry = br.y + (hintTarget.y + cy) * layout.cellSize + 5;
      roundRectPath(ctx, rx, ry, layout.cellSize - 10, layout.cellSize - 10, 9);
      ctx.fill();
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 拖拽中的磁吸预览影
  if (drag && drag.moved) {
    const p = pieces.find((item) => item.id === drag.pieceId);
    if (p) {
      const drawX = drag.pointerX - drag.relX * layout.cellSize;
      const drawY = drag.pointerY - drag.relY * layout.cellSize;
      const gx = Math.round((drawX - layout.boardRect.x) / layout.cellSize);
      const gy = Math.round((drawY - layout.boardRect.y) / layout.cellSize);
      const cells = rotateCells(p.cells, p.rot);
      const br = layout.boardRect;
      const nearBoard =
        drag.pointerX >= br.x - layout.cellSize * 0.85 &&
        drag.pointerX <= br.x + br.w + layout.cellSize * 0.85 &&
        drag.pointerY >= br.y - layout.cellSize * 0.85 &&
        drag.pointerY <= br.y + br.h + layout.cellSize * 0.85;

      if (nearBoard) {
        const ok = canPlace(p.id, gx, gy, cells);
        ctx.save();
        ctx.fillStyle = ok ? "rgba(127, 168, 127, 0.34)" : "rgba(224, 109, 112, 0.34)";
        ctx.strokeStyle = ok ? "#5f8660" : "#c75154";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        for (const [cx, cy] of cells) {
          const rx = br.x + (gx + cx) * layout.cellSize + 3;
          const ry = br.y + (gy + cy) * layout.cellSize + 3;
          roundRectPath(ctx, rx, ry, layout.cellSize - 6, layout.cellSize - 6, 9);
          ctx.fill();
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }

  // 绘制所有非拖拽物件
  for (const p of pieces) {
    if (drag && drag.pieceId === p.id && drag.moved) continue;
    if (p.invalidTimer > 0) p.invalidTimer = Math.max(0, p.invalidTimer - dt);
    const { x, y, s } = getPieceRenderParams(p);
    const cells = rotateCells(p.cells, p.rot);
    drawPiece(ctx, p, cells, x, y, s, {
      selected: selectedId === p.id,
      hintGlow: hintTarget && hintTarget.pieceId === p.id && time < hintTarget.until,
      invalid: p.invalidTimer > 0,
      scale: 1,
      lifted: hoveredId === p.id && !drag,
      time,
    });
  }

  // 绘制当前拖拽中的物件（置顶且轻微放大抬起）
  if (drag && drag.moved) {
    const p = pieces.find((item) => item.id === drag.pieceId);
    if (p) {
      const cells = rotateCells(p.cells, p.rot);
      const drawX = drag.pointerX - drag.relX * layout.cellSize;
      const drawY = drag.pointerY - drag.relY * layout.cellSize;
      drawPiece(ctx, p, cells, drawX, drawY, layout.cellSize, {
        lifted: true,
        selected: true,
        scale: 1.04,
        time,
      });
    }
  }

  // 悬停/选中物件的小名字标签（放在托盘顶部右侧边框线上，绝不遮挡托盘底部物件！）
  const labelTargetId = drag ? drag.pieceId : hoveredId || selectedId;
  if (labelTargetId && !levelWon) {
    const lp = pieces.find((item) => item.id === labelTargetId);
    if (lp) {
      const tagText = lp.name;
      ctx.save();
      ctx.font = '700 11.5px "Noto Sans SC", sans-serif';
      const tw = ctx.measureText(tagText).width + 18;
      const tx = Math.max(layout.trayRect.x + 110, layout.trayRect.x + layout.trayRect.w - tw - 12);
      const ty = layout.trayRect.y - 12;
      ctx.fillStyle = "rgba(255, 250, 240, 0.96)";
      roundRectPath(ctx, tx, ty, tw, 22, 11);
      ctx.fill();
      ctx.strokeStyle = "#4a3b32";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = "#4a3b32";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tagText, tx + tw / 2, ty + 11.5);
      ctx.restore();
    }
  }

  // 绘制爆发闪光粒子
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.life += dt;
    if (b.life >= b.maxLife) {
      bursts.splice(i, 1);
      continue;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 120 * dt;
    const t = 1 - b.life / b.maxLife;
    ctx.save();
    ctx.globalAlpha = t;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.size * t, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 过关时在收纳箱上绘出“盖箱系丝带”庆祝动画
  if (levelWon && winAnim > 0) {
    drawClosingRibbon(ctx, level, layout.boardRect, layout.cellSize, winAnim);
  }

  requestAnimationFrame(render);
}

// 启动！（自动恢复上次游玩的关卡）
initAmbient();
const startIdx = progress.lastLevelId
  ? Math.max(0, LEVELS.findIndex((l) => l.id === progress.lastLevelId))
  : 0;
if (startIdx > 0) {
  btnStart.textContent = `继续 ${LEVELS[startIdx].chapter} · ${LEVELS[startIdx].title}`;
}
loadLevel(startIdx);
resizeCanvas();
requestAnimationFrame(render);
