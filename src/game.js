import { LEVELS } from "./levels.js";
import {
  areCellsAdjacent,
  areShapesEquivalent,
  getShapeSize,
  rotateCells,
} from "./geometry.js";
import {
  getPaperPattern,
  roundRectPath,
  drawStorageBox,
  drawPiece,
  drawClosingRibbon,
  renderPieceThumbnail,
} from "./art.js";
import { audio } from "./audio.js";
import { haptics } from "./haptics.js";
import { generateCozyLevel, getTodayDateKey } from "./daily.js";
import { vfx } from "./vfx.js";

const STORAGE_KEY = "cozy_pack_progress_v1";
const DOUBLE_CLICK_MS = 340;
const MAX_UNDO_STEPS = 40;
const TOUCH_LIFT_MIN_PX = 46;
const TOUCH_LIFT_MAX_PX = 76;
const THUMBNAIL_CSS_SIZE = 48;

const thumbnailCache = new Map();

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

// UI 元素
const elBrandHome = document.getElementById("brand-home");
const elSubtitle = document.getElementById("scene-subtitle");
const elProgressPill = document.getElementById("progress-pill");
const elPlacedCount = document.getElementById("placed-count");
const elStoryStrip = document.getElementById("story-strip");
const elStoryIntro = document.getElementById("story-intro");
const elRulesBar = document.getElementById("rules-bar");
const elTitleOverlay = document.getElementById("title-overlay");
const elWinOverlay = document.getElementById("win-overlay");
const elChaptersOverlay = document.getElementById("chapters-overlay");

const elChaptersGrid = document.getElementById("chapters-grid");
const elSpecialModesRow = document.getElementById("special-modes-row");
const elPostcardsGrid = document.getElementById("postcards-grid");
const elCompendiumGrid = document.getElementById("compendium-grid");
const elChaptersProgress = document.getElementById("chapters-progress");
const elTabPanels = {
  chapters: document.getElementById("tab-panel-chapters"),
  postcards: document.getElementById("tab-panel-postcards"),
  compendium: document.getElementById("tab-panel-compendium"),
};
const elTabBtns = Array.from(document.querySelectorAll(".handbook-tab"));

const btnStart = document.getElementById("btn-start");
const btnDailyFromTitle = document.getElementById("btn-daily-from-title");
const btnRandomFromTitle = document.getElementById("btn-random-from-title");
const btnOpenChaptersTitle = document.getElementById("btn-open-chapters-from-title");
const btnDaily = document.getElementById("btn-daily");
const btnChapters = document.getElementById("btn-chapters");
const btnCloseChapters = document.getElementById("btn-close-chapters");
const btnBgm = document.getElementById("btn-bgm");
const btnSound = document.getElementById("btn-sound");

const btnRotate = document.getElementById("btn-rotate");
const btnUndo = document.getElementById("btn-undo");
const btnHint = document.getElementById("btn-hint");
const btnReset = document.getElementById("btn-reset");
const btnNewRandom = document.getElementById("btn-new-random");
const btnReplay = document.getElementById("btn-replay");
const btnNextLevel = document.getElementById("btn-next-level");

const elWinStampMark = document.getElementById("win-stamp-mark");
const elWinEmoji = document.getElementById("win-emoji");
const elWinChapter = document.getElementById("win-chapter");
const elWinDate = document.getElementById("win-date");
const elWinTitle = document.getElementById("win-title");
const elWinStory = document.getElementById("win-story");
const elWinStats = document.getElementById("win-stats");

// 游戏运行时状态
let dpr = Math.min(window.devicePixelRatio || 1, 2);
let viewW = 800;
let viewH = 600;
let time = 0;

let levelIndex = 0;
let level = LEVELS[0];
let pieces = [];
let undoStack = [];
let selectedId = null;
let hoveredId = null;
let hintTarget = null;
let levelWon = false;
let winAnim = 0;
let winTimers = [];
let decorPulse = {};
let hintsUsed = 0;
let moveCount = 0;
let lastPlacedCount = 0;
let ruleStates = new Map();
let activeHandbookTab = "chapters";
let postcardReadbackChapterIdx = null; // 非 null 表示从「时光明信片册」点开回看

// 拖拽状态（含触屏防手指遮挡偏移 touchLift）
let drag = null;
let lastClick = { id: null, time: 0 };

// 布局缓存
let layout = {
  cellSize: 64,
  trayCellSize: 40,
  boardRect: { x: 0, y: 0, w: 0, h: 0 },
  trayRect: { x: 0, y: 0, w: 0, h: 0 },
  isPortrait: false,
};

// 物件图鉴温暖小语池（按类别赋予每件小物治愈寄语）
const KIND_NOTES = {
  onigiri: "裹着海苔香气的清晨能量。",
  sandwich: "夹进满满心意的酸甜滋味。",
  tamago: "层层卷起的金黄温柔。",
  sausage: "便当盒里最活泼的小主角。",
  baguette: "麦香扑鼻的酥脆午后。",
  teatin: "掀开盖子就飘出宁静茶香。",
  tart: "一口甜进心底的小确幸。",
  macaron: "少女心满满的酥软裙边。",
  honey: "把阳光酿成了琥珀色甜味。",
  watercolor: "随时把窗外风景装进画纸。",
  notebook: "写满零碎日常与温柔心事。",
  origami: "指尖折出的安静小世界。",
  penbox: "沙沙落笔间，思绪也排好队。",
  washi: "贴在哪里都好看的花纹胶带。",
  ruler: "量出生活里刚刚好的分寸。",
  wand: "轻轻一晃就能召唤小橘猫。",
  catmat: "印着小肉垫的磨爪宝座。",
  yarn: "咕噜咕噜滚过午后地板。",
  fish: "小猫咪梦里都在追的美味。",
  catnip: "抱着就不想撒手的安心味道。",
  blanket: "像云朵一样软绵绵的拥抱。",
  watering: "洒下细密水珠，唤醒一窗绿意。",
  pots: "装着泥土与发芽的小期待。",
  trowel: "翻开松软泥土的园艺好帮手。",
  seeds: "每一粒都藏着未来的花开。",
  shears: "咔嚓修剪出利落清爽的线条。",
  soil: "带着森林气息的温润养分。",
  tags: "替每株小植物记下专属名字。",
  cakeknife: "切开甜蜜时刻的第一刀。",
  cookies: "烤箱叮响后最酥脆的犒赏。",
  jam: "封存了一整季的鲜果甜香。",
  puff: "咬开酥皮就是蓬松奶油云。",
  piping: "挤出螺旋状的幸福甜度。",
  cinnamon: "焦糖与肉桂交织的暖冬香气。",
  roll: "酥脆可口，配茶刚刚好。",
  mat: "铺在草地上就是一片小天地。",
  lantern: "在夜色里撑开一圈暖橘色微光。",
  stool: "走累了随时坐下看云的角落。",
  binoculars: "把远方的星河拉到眼前。",
  flashlight: "照亮夏夜小径的可靠光束。",
  fleece: "挡住晚风与寒意的贴身暖意。",
  sleepingbag: "钻进去就能听着虫鸣安心入梦。",
  thermos: "走了很远依然烫手的一口热饮。",
  starbook: "按图索骥，认出夜空里的星座。",
  sunhat: "帽檐下藏着海风与盛夏阳光。",
  towel: "晒过太阳后蓬松干爽的味道。",
  camera: "咔嚓一声，留住不会褪色的瞬间。",
  shells: "贴在耳边还能听见海浪回响。",
  sunscreen: "放心去拥抱晴朗夏日吧。",
  sandals: "踩过沙滩与浪花的轻快脚步。",
  linen: "微风吹过衣角的清爽质感。",
  journal: "夹着车票与落叶的旅途记忆。",
  postcard: "寄给未来自己的一封手写信。",
  buckle: "拧动发条，让旧时光叮咚作响。",
};

// 进度持久化（向后兼容旧存档，新增 bgmEnabled 与 daily 打卡统计）
function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      completed: parsed.completed && typeof parsed.completed === "object" ? parsed.completed : {},
      stats: parsed.stats && typeof parsed.stats === "object" ? parsed.stats : {},
      daily: parsed.daily && typeof parsed.daily === "object" ? parsed.daily : {},
      randomCleared: Number.isInteger(parsed.randomCleared) ? parsed.randomCleared : 0,
      lastLevelId: Number.isInteger(parsed.lastLevelId) ? parsed.lastLevelId : null,
      muted: Boolean(parsed.muted),
      bgmEnabled: parsed.bgmEnabled !== undefined ? Boolean(parsed.bgmEnabled) : true,
    };
  } catch {
    return {
      completed: {},
      stats: {},
      daily: {},
      randomCleared: 0,
      lastLevelId: null,
      muted: false,
      bgmEnabled: true,
    };
  }
}

function saveProgress(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

// 计算每日一箱连续打卡天数（今日已打卡或昨日已打卡起算）
function computeDailyStreak(dailyMap = {}) {
  const cursor = new Date();
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  if (!dailyMap[fmt(cursor)]) {
    cursor.setDate(cursor.getDate() - 1);
    if (!dailyMap[fmt(cursor)]) return 0;
  }
  let streak = 0;
  while (dailyMap[fmt(cursor)]) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

let progress = loadProgress();
audio.muted = progress.muted;
audio.bgmEnabled = progress.bgmEnabled;

function syncAudioButtons() {
  btnSound.textContent = audio.muted ? "🔇" : "🔊";
  btnSound.classList.toggle("is-off", audio.muted);
  btnBgm.textContent = "🎵";
  btnBgm.classList.toggle("is-off", !audio.bgmEnabled);
  btnBgm.title = audio.bgmEnabled ? "八音盒与场景白噪音：已开启" : "八音盒与场景白噪音：已关闭";
}

function syncDailyBadges() {
  const todayKey = getTodayDateKey();
  const doneToday = Boolean(progress.daily[todayKey]);
  const streak = computeDailyStreak(progress.daily);
  btnDaily.classList.toggle("has-dot", !doneToday);
  if (btnDailyFromTitle) {
    btnDailyFromTitle.classList.toggle("done-today", doneToday);
    btnDailyFromTitle.textContent = doneToday
      ? `✓ 今日已收纳${streak > 1 ? ` · ${streak}天` : ""}`
      : "📅 今日一箱";
  }
}

syncAudioButtons();
syncDailyBadges();

function triggerClassAnim(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function setStoryText(text, animate = false) {
  if (elStoryIntro.textContent !== text) {
    elStoryIntro.textContent = text;
    if (animate) triggerClassAnim(elStoryStrip, "vfx-flash");
  }
}

function clearWinTimers() {
  for (const id of winTimers) clearTimeout(id);
  winTimers = [];
}

// 通用关卡装载（支持 16 章剧情关、每日一箱、随心随机箱）
function applyLevelObject(lvlObj, { animateTransition = true, rememberStoryProgress = true } = {}) {
  clearWinTimers();
  level = lvlObj;
  postcardReadbackChapterIdx = null;

  if (!level.isGenerated && rememberStoryProgress && progress.lastLevelId !== level.id) {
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
  lastPlacedCount = 0;
  ruleStates = new Map();

  elSubtitle.textContent = `${level.chapter} · ${level.title}`;
  setStoryText(level.intro, animateTransition);
  elWinOverlay.classList.remove("visible");
  elWinOverlay.setAttribute("aria-hidden", "true");

  // 随心禅模式下在底部工具栏显示「🎲 换一箱」快捷按钮
  if (btnNewRandom) {
    btnNewRandom.classList.toggle("hidden", !(level.isGenerated && level.genMode === "random"));
  }

  computeLayout();
  vfx.setLevel(level, { animateTransition });
  audio.setSceneAmbient(level);
  updateHud({ silentRules: true });
}

function loadLevel(idx, opts = {}) {
  levelIndex = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
  applyLevelObject(LEVELS[levelIndex], opts);
}

function startDailyMode() {
  const todayKey = getTodayDateKey();
  const dailyLvl = generateCozyLevel({ mode: "daily", dateKey: todayKey });
  elTitleOverlay.classList.remove("visible");
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
  applyLevelObject(dailyLvl, { animateTransition: true, rememberStoryProgress: false });
}

function startRandomMode() {
  const randSeed = Math.floor(Math.random() * 1e9);
  const randLvl = generateCozyLevel({ mode: "random", seed: randSeed });
  elTitleOverlay.classList.remove("visible");
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
  applyLevelObject(randLvl, { animateTransition: true, rememberStoryProgress: false });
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
  if (undoStack.length > MAX_UNDO_STEPS) undoStack.shift();
}

function getCompletedStoryCount() {
  return LEVELS.filter((lvl) => Boolean(progress.completed[lvl.id])).length;
}

function updateHud({ silentRules = false } = {}) {
  const placed = pieces.filter((p) => p.placed).length;
  elPlacedCount.textContent = `${placed} / ${pieces.length}`;
  if (placed > lastPlacedCount) {
    triggerClassAnim(elProgressPill, "vfx-pop");
  }
  lastPlacedCount = placed;
  btnUndo.disabled = undoStack.length === 0;
  btnRotate.disabled = !selectedId;
  renderRules(silentRules);
}

// 规则判定
function getPieceWorldCells(piece) {
  if (!piece || !piece.placed) return null;
  return rotateCells(piece.cells, piece.rot).map(([cx, cy]) => [piece.gridX + cx, piece.gridY + cy]);
}

function getBlockedCellsForTarget(target) {
  return level.blocked
    .filter((b) => (target === "cat" ? b.kind === "cat_head" || b.kind === "cat_body" : b.kind === target))
    .map((b) => [b.x, b.y]);
}

function evaluateRuleWithCells(rule) {
  const pA = pieces.find((p) => p.id === rule.a);
  const cA = getPieceWorldCells(pA);
  if (!cA) return { status: "pending", cellsA: null, cellsB: null };

  if (rule.type === "near_blocked") {
    const blockedCells = getBlockedCellsForTarget(rule.target);
    return {
      status: areCellsAdjacent(cA, blockedCells) ? "ok" : "warn",
      cellsA: cA,
      cellsB: blockedCells,
    };
  }

  const pB = pieces.find((p) => p.id === rule.b);
  const cB = getPieceWorldCells(pB);
  if (!cB) return { status: "pending", cellsA: cA, cellsB: null };

  const adj = areCellsAdjacent(cA, cB);
  if (rule.type === "apart") {
    return { status: adj ? "warn" : "ok", cellsA: cA, cellsB: adj ? cB : null };
  }
  if (rule.type === "near") {
    return { status: adj ? "ok" : "warn", cellsA: cA, cellsB: cB };
  }
  return { status: "pending", cellsA: null, cellsB: null };
}

function renderRules(silent = false) {
  if (!elRulesBar) return;
  const rules = level.rules || [];
  elRulesBar.innerHTML = "";
  if (!rules.length) return;

  rules.forEach((r, idx) => {
    const key = `${level.id}:rule:${idx}`;
    const prev = ruleStates.get(key) || "pending";
    const { status: st, cellsA, cellsB } = evaluateRuleWithCells(r);
    ruleStates.set(key, st);

    if (!silent && prev !== st) {
      vfx.onRuleStateChange(key, prev, st, cellsA, cellsB, layout.boardRect, layout.cellSize);
      if (st === "ok" && prev !== "ok") {
        audio.playRuleOk();
      }
    }

    const chip = document.createElement("span");
    chip.className = `rule-chip${st === "ok" ? " ok" : st === "warn" ? " warn" : ""}`;
    const icon = st === "ok" ? "✓" : st === "warn" ? "!" : "○";
    chip.textContent = `${icon} ${r.text}`;
    elRulesBar.appendChild(chip);
  });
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

// 托盘物件按固定 traySlot 美观排布
function arrangeTrayPieces() {
  const { trayRect, cellSize } = layout;
  const cols = pieces.length >= 7 ? 3 : trayRect.w < 340 ? 2 : 3;
  const rows = Math.ceil(pieces.length / cols);
  const innerPadX = 10;
  const innerPadY = 10;
  const slotW = (trayRect.w - innerPadX * 2) / cols;
  const slotH = (trayRect.h - innerPadY * 2) / Math.max(1, rows);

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

// 填充并展示过关或回看明信片弹窗
function populatePostcardModal(lvlObj, { statsText = "", stampText = "收纳完成", primaryText = "下一段时光 →", ghostText = "再整理一次" } = {}) {
  elWinStampMark.textContent = stampText;
  elWinEmoji.textContent = lvlObj.emoji;
  elWinChapter.textContent = `${lvlObj.chapter} · ${lvlObj.title}`;
  elWinDate.textContent = lvlObj.date;
  elWinTitle.textContent = lvlObj.winTitle;
  elWinStory.textContent = lvlObj.winStory;
  elWinStats.textContent = statsText;
  btnReplay.textContent = ghostText;
  btnNextLevel.textContent = primaryText;
  elWinOverlay.classList.add("visible");
  elWinOverlay.setAttribute("aria-hidden", "false");
}

function checkWin() {
  if (levelWon) return;
  const allPlaced = pieces.every((p) => p.placed);
  if (!allPlaced) return;

  const rules = level.rules || [];
  const allRulesOk = rules.every((r) => evaluateRuleWithCells(r).status === "ok");
  if (!allRulesOk) {
    audio.playInvalid();
    haptics.invalid();
    setStoryText("满格啦！再看看上方的小叮嘱，稍微调换一下位置就完美了~", true);
    return;
  }

  levelWon = true;
  winAnim = 0.001;
  audio.playRibbon();
  haptics.win();
  vfx.onLevelWin(layout.boardRect, level.theme);

  const isNoHint = hintsUsed === 0;
  let statsLine = "";

  if (level.isGenerated && level.genMode === "daily") {
    const prev = progress.daily[level.dateKey] || {};
    const bestMoves = prev.bestMoves ? Math.min(prev.bestMoves, moveCount) : moveCount;
    const noHint = Boolean(prev.noHint || isNoHint);
    progress.daily[level.dateKey] = { done: true, bestMoves, noHint };
    saveProgress(progress);
    syncDailyBadges();
    const streak = computeDailyStreak(progress.daily);
    const badge = noHint ? " · ⭐ 零提示" : "";
    statsLine = `今日步数：${moveCount} 步（最佳 ${bestMoves} 步）· ✿ 连续打卡 ${streak} 天${badge}`;
  } else if (level.isGenerated && level.genMode === "random") {
    progress.randomCleared = (progress.randomCleared || 0) + 1;
    saveProgress(progress);
    const badge = isNoHint ? " · ⭐ 零提示" : "";
    statsLine = `整理步数：${moveCount} 步 · 累计完成随心箱 ${progress.randomCleared} 只${badge}`;
  } else {
    progress.completed[level.id] = true;
    const prev = progress.stats[level.id] || {};
    const bestMoves = prev.bestMoves ? Math.min(prev.bestMoves, moveCount) : moveCount;
    const noHint = Boolean(prev.noHint || isNoHint);
    progress.stats[level.id] = { bestMoves, noHint };
    saveProgress(progress);
    const noHintBadge = noHint ? " · ⭐ 零提示印章" : "";
    statsLine = `整理步数：${moveCount} 步（最佳 ${bestMoves} 步）· 使用提示：${hintsUsed} 次${noHintBadge}`;
  }

  winTimers.push(
    setTimeout(() => {
      if (!levelWon) return;
      audio.playWin();
    }, 360)
  );

  winTimers.push(
    setTimeout(() => {
      if (
        !levelWon ||
        elTitleOverlay.classList.contains("visible") ||
        elChaptersOverlay.classList.contains("visible")
      ) {
        return;
      }
      let primaryText = "下一段时光 →";
      let stampText = "收纳完成";
      if (level.isGenerated && level.genMode === "daily") {
        primaryText = "🎲 来一箱随心禅模式";
        stampText = "今日打卡";
      } else if (level.isGenerated && level.genMode === "random") {
        primaryText = "🎲 下一只随机箱 →";
        stampText = "随心整理";
      } else if (levelIndex === LEVELS.length - 1) {
        primaryText = "📅 挑战今日一箱 →";
      }
      populatePostcardModal(level, {
        statsText: statsLine,
        stampText,
        primaryText,
        ghostText: "再整理一次",
      });
    }, 1250)
  );
}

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

function getPieceVisualCenter(p) {
  const { x, y, s } = getPieceRenderParams(p);
  const cells = rotateCells(p.cells, p.rot);
  const sz = getShapeSize(cells);
  return {
    cx: x + (sz.w * s) / 2,
    cy: y + (sz.h * s) / 2,
  };
}

function hitTestPiece(px, py) {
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

// 计算拖拽中物件经过触屏防遮挡抬高后的有效指针坐标
function getEffectiveDragPointer(d) {
  return {
    x: d.pointerX,
    y: d.pointerY - (d.touchLift || 0),
  };
}

// 旋转指定物件
function rotatePiece(pieceId) {
  const p = pieces.find((item) => item.id === pieceId);
  if (!p || levelWon) return;

  const newRot = (p.rot + 1) % 4;
  if (drag && drag.pieceId === p.id) {
    const newCells = rotateCells(p.cells, newRot);
    const sz = getShapeSize(newCells);
    p.rot = newRot;
    drag.relX = sz.w / 2;
    drag.relY = sz.h / 2;
    audio.playRotate();
    haptics.rotate();
    vfx.onPieceRotated(p.id, 1);
    arrangeTrayPieces();
    return;
  }

  if (p.placed) {
    const newCells = rotateCells(p.cells, newRot);
    let placedPos = null;
    const offsets = [
      [0, 0],
      [-1, 0],
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, -1],
    ];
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
      haptics.rotate();
      vfx.onPieceRotated(p.id, 1);
      setStoryText(level.intro);
      arrangeTrayPieces();
      updateHud();
      checkWin();
    } else {
      p.invalidTimer = 0.28;
      const { cx, cy } = getPieceVisualCenter(p);
      vfx.onPieceInvalid(p.id, cx, cy);
      audio.playInvalid();
      haptics.invalid();
    }
  } else {
    p.rot = newRot;
    audio.playRotate();
    haptics.rotate();
    arrangeTrayPieces();
    vfx.onPieceRotated(p.id, 1);
  }
}

// 轻柔提示
function showHint() {
  if (levelWon) return;
  let target = pieces.find(
    (p) =>
      !p.placed ||
      p.gridX !== p.solution.x ||
      p.gridY !== p.solution.y ||
      !areShapesEquivalent(p.cells, p.rot, p.solution.rot)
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
  haptics.pickup();
  const worldHintCells = cells.map(([cx, cy]) => [sol.x + cx, sol.y + cy]);
  vfx.onHint(worldHintCells, layout.boardRect, layout.cellSize, target.accent);
  updateHud();
}

// 指针与触屏交互
canvas.addEventListener("pointerdown", (e) => {
  if (e.button === 2) return;
  if (levelWon || drag) return;
  const pt = getCanvasPoint(e);
  const hit = hitTestPiece(pt.x, pt.y);
  if (!hit) {
    const br = layout.boardRect;
    if (pt.x >= br.x && pt.x <= br.x + br.w && pt.y >= br.y && pt.y <= br.y + br.h) {
      const gx = Math.floor((pt.x - br.x) / layout.cellSize);
      const gy = Math.floor((pt.y - br.y) / layout.cellSize);
      const decor = level.blocked.find((b) => b.x === gx && b.y === gy);
      if (decor) {
        audio.ensure();
        const key = decor.kind === "cat_head" || decor.kind === "cat_body" ? "cat" : decor.kind;
        decorPulse[key] = 1;
        const px = br.x + (gx + 0.5) * layout.cellSize;
        const py = br.y + (gy + (key === "cat" ? 0.35 : 0.5)) * layout.cellSize;
        if (key === "cat") {
          audio.playMeow();
          haptics.decor(true);
          vfx.onDecorInteract("cat", px, py, layout.cellSize, "#eb9d7f");
        } else {
          audio.playPop();
          haptics.decor(false);
          vfx.onDecorInteract(key, px, py, layout.cellSize, "#f2cf6c");
        }
      }
    }
    selectedId = null;
    updateHud();
    return;
  }

  audio.ensure();
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {}
  const { x, y, s } = getPieceRenderParams(hit);
  const relX = (pt.x - x) / s;
  const relY = (pt.y - y) / s;
  const isTouch = e.pointerType === "touch";

  selectedId = hit.id;
  drag = {
    pieceId: hit.id,
    pointerId: e.pointerId,
    isTouch,
    touchLift: 0,
    maxTouchLift: isTouch
      ? Math.min(TOUCH_LIFT_MAX_PX, Math.max(TOUCH_LIFT_MIN_PX, layout.cellSize * 1.15))
      : 0,
    startX: pt.x,
    startY: pt.y,
    pointerX: pt.x,
    pointerY: pt.y,
    lastMoveTs: performance.now(),
    lastSnapKey: null,
    relX,
    relY,
    origPlaced: hit.placed,
    origX: hit.gridX,
    origY: hit.gridY,
    origRot: hit.rot,
    moved: false,
  };

  pieces = [...pieces.filter((p) => p.id !== hit.id), hit];
  canvas.classList.add("dragging");
  audio.playPickup();
  haptics.pickup();
  vfx.onDragStart(hit.id, pt.x, pt.y);
  updateHud();
});

canvas.addEventListener("pointermove", (e) => {
  const pt = getCanvasPoint(e);
  if (drag) {
    if (e.pointerId !== drag.pointerId) return;
    const now = performance.now();
    const dt = Math.max(0.004, (now - drag.lastMoveTs) / 1000);
    drag.lastMoveTs = now;
    drag.pointerX = pt.x;
    drag.pointerY = pt.y;
    const dist = Math.hypot(pt.x - drag.startX, pt.y - drag.startY);
    if (dist > 6) {
      drag.moved = true;
    }
    if (drag.isTouch && drag.moved) {
      // 平滑抬高物件，避免手指遮挡小物件与目标格
      const ramp = Math.min(1, (dist - 6) / 22);
      drag.touchLift = drag.maxTouchLift * ramp;
    }

    const eff = getEffectiveDragPointer(drag);
    vfx.onDragMove(drag.pieceId, eff.x, eff.y, dt);

    // 拖拽跨格轻微触觉刻度反馈
    if (drag.moved) {
      const br = layout.boardRect;
      const nearBoard =
        eff.x >= br.x - layout.cellSize * 0.85 &&
        eff.x <= br.x + br.w + layout.cellSize * 0.85 &&
        eff.y >= br.y - layout.cellSize * 0.85 &&
        eff.y <= br.y + br.h + layout.cellSize * 0.85;
      if (nearBoard) {
        const drawX = eff.x - drag.relX * layout.cellSize;
        const drawY = eff.y - drag.relY * layout.cellSize;
        const gx = Math.round((drawX - br.x) / layout.cellSize);
        const gy = Math.round((drawY - br.y) / layout.cellSize);
        const snapKey = `${gx},${gy}`;
        if (drag.lastSnapKey !== null && drag.lastSnapKey !== snapKey) {
          haptics.gridTick();
        }
        drag.lastSnapKey = snapKey;
      } else {
        drag.lastSnapKey = null;
      }
    }
    return;
  }
  const hit = hitTestPiece(pt.x, pt.y);
  hoveredId = hit ? hit.id : null;
  canvas.style.cursor = hit ? "grab" : "default";
});

function finishDrag(e) {
  if (!drag) return;
  if (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
  const p = pieces.find((item) => item.id === drag.pieceId);
  const wasMoved = drag.moved;
  const eff = getEffectiveDragPointer(drag);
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
    vfx.onDragEnd(p.id);
    const now = performance.now();
    if (lastClick.id === p.id && now - lastClick.time < DOUBLE_CLICK_MS) {
      rotatePiece(p.id);
      lastClick = { id: null, time: 0 };
    } else {
      lastClick = { id: p.id, time: now };
    }
    return;
  }

  const drawX = eff.x - relX * layout.cellSize;
  const drawY = eff.y - relY * layout.cellSize;
  const gx = Math.round((drawX - layout.boardRect.x) / layout.cellSize);
  const gy = Math.round((drawY - layout.boardRect.y) / layout.cellSize);
  const cells = rotateCells(p.cells, p.rot);

  const br = layout.boardRect;
  const nearBoard =
    eff.x >= br.x - layout.cellSize * 0.85 &&
    eff.x <= br.x + br.w + layout.cellSize * 0.85 &&
    eff.y >= br.y - layout.cellSize * 0.85 &&
    eff.y <= br.y + br.h + layout.cellSize * 0.85;

  if (nearBoard && canPlace(p.id, gx, gy, cells)) {
    pushUndo();
    p.placed = true;
    p.gridX = gx;
    p.gridY = gy;
    moveCount++;
    setStoryText(level.intro);
    hoveredId = null;
    selectedId = null;
    const ratio = pieces.filter((item) => item.placed).length / pieces.length;
    audio.playPlace(ratio);
    haptics.place();
    const worldCells = cells.map(([cx, cy]) => [gx + cx, gy + cy]);
    vfx.onPiecePlaced(p.id, worldCells, br, layout.cellSize, p.accent, ratio);
    if (hintTarget && hintTarget.pieceId === p.id && gx === hintTarget.x && gy === hintTarget.y) {
      hintTarget = null;
    }
    updateHud();
    checkWin();
  } else if (!nearBoard) {
    if (origPlaced) {
      pushUndo();
      p.placed = false;
      moveCount++;
      setStoryText(level.intro);
      audio.playUndo();
      haptics.pickup();
      arrangeTrayPieces();
      const { cx, cy } = getPieceVisualCenter(p);
      vfx.onPieceReturned(p.id, cx, cy);
      updateHud();
    } else {
      arrangeTrayPieces();
      const { cx, cy } = getPieceVisualCenter(p);
      vfx.onPieceReturned(p.id, cx, cy);
    }
  } else {
    p.placed = origPlaced;
    p.gridX = origX;
    p.gridY = origY;
    // 仅已放置于棋盘的物件回滚朝向（防止重叠），托盘物件保留玩家拖拽期间的旋转
    if (origPlaced) p.rot = origRot;
    p.invalidTimer = 0.25;
    audio.playInvalid();
    haptics.invalid();
    arrangeTrayPieces();
    vfx.onDragEnd(p.id);
    vfx.onPieceInvalid(p.id, eff.x, eff.y);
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

// 统一返回键逻辑（供 Android 物理/手势返回键与桌面 Escape 调用）
function handleNavigateBack() {
  // 1. 若正在从明信片册回看某章明信片，关闭明信片并回到拾光手册
  if (elWinOverlay.classList.contains("visible") && postcardReadbackChapterIdx !== null) {
    postcardReadbackChapterIdx = null;
    elWinOverlay.classList.remove("visible");
    elWinOverlay.setAttribute("aria-hidden", "true");
    openChapters("postcards");
    return true;
  }
  // 2. 若拾光手册打开中，关闭手册
  if (elChaptersOverlay.classList.contains("visible")) {
    elChaptersOverlay.classList.remove("visible");
    elChaptersOverlay.setAttribute("aria-hidden", "true");
    return true;
  }
  // 3. 若过关明信片打开中，关闭弹窗查看收纳成品
  if (elWinOverlay.classList.contains("visible")) {
    elWinOverlay.classList.remove("visible");
    elWinOverlay.setAttribute("aria-hidden", "true");
    return true;
  }
  // 4. 若在游戏画面中，退回开屏封面（清理未触发过关定时器并刷新封面按钮进度）
  if (!elTitleOverlay.classList.contains("visible")) {
    clearWinTimers();
    refreshTitleScreenButton();
    syncDailyBadges();
    elTitleOverlay.classList.add("visible");
    return true;
  }
  // 已在开屏封面：交给 Android 系统默认退出
  return false;
}

window.__cozyHandleBack = handleNavigateBack;

// 键盘快捷键
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (handleNavigateBack()) e.preventDefault();
    return;
  }
  if (elTitleOverlay.classList.contains("visible") || elChaptersOverlay.classList.contains("visible")) return;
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
  haptics.pickup();
  setStoryText(level.intro);
  arrangeTrayPieces();
  updateHud();
}

// ================= 拾光手册（章节目录 / 时光明信片册 / 拾光小物图鉴） =================

function switchHandbookTab(tabName) {
  activeHandbookTab = tabName;
  for (const btn of elTabBtns) {
    const isAct = btn.dataset.tab === tabName;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-selected", isAct ? "true" : "false");
  }
  for (const [k, panel] of Object.entries(elTabPanels)) {
    if (panel) panel.classList.toggle("hidden", k !== tabName);
  }

  if (tabName === "chapters") {
    renderChaptersTab();
  } else if (tabName === "postcards") {
    renderPostcardsTab();
  } else if (tabName === "compendium") {
    renderCompendiumTab();
  }
}

function renderChaptersTab() {
  const doneCount = getCompletedStoryCount();
  const noHintCount = LEVELS.filter((lvl) => progress.stats[lvl.id]?.noHint).length;
  const streak = computeDailyStreak(progress.daily);
  const streakText = streak > 0 ? ` · ✿ 每日打卡连续 ${streak} 天` : "";
  elChaptersProgress.textContent = `已收集 ${doneCount} / ${LEVELS.length} 枚章节印章 · ⭐ 零提示 ${noHintCount} 枚${streakText}`;

  // 顶部每日一箱 & 随心禅模式入口卡
  if (elSpecialModesRow) {
    const todayKey = getTodayDateKey();
    const todayEntry = progress.daily[todayKey];
    elSpecialModesRow.innerHTML = "";

    const dailyCard = document.createElement("button");
    dailyCard.className = "special-mode-card";
    dailyCard.innerHTML = `
      <div class="chapter-ico">📅</div>
      <div class="chapter-meta">
        <strong>每日一箱 · ${todayKey}</strong>
        <span>${todayEntry ? `今日已完成（最佳 ${todayEntry.bestMoves} 步）` : "全球同题 · 每天一箱新时光"}</span>
      </div>
      <span class="chapter-badge visible${todayEntry && todayEntry.noHint ? " gold" : ""}">${
        todayEntry ? (todayEntry.noHint ? "⭐ 已打卡" : "✓ 已打卡") : "今日挑战"
      }</span>
    `;
    dailyCard.addEventListener("click", () => {
      audio.ensure();
      audio.playPickup();
      haptics.pickup();
      startDailyMode();
    });

    const randCard = document.createElement("button");
    randCard.className = "special-mode-card";
    randCard.innerHTML = `
      <div class="chapter-ico">🎲</div>
      <div class="chapter-meta">
        <strong>随心禅模式 · 无限随机箱</strong>
        <span>已累计整理 ${progress.randomCleared || 0} 只随心收纳箱</span>
      </div>
      <span class="chapter-badge visible">无限畅玩</span>
    `;
    randCard.addEventListener("click", () => {
      audio.ensure();
      audio.playPickup();
      haptics.pickup();
      startRandomMode();
    });

    elSpecialModesRow.appendChild(dailyCard);
    elSpecialModesRow.appendChild(randCard);
  }

  elChaptersGrid.innerHTML = "";
  LEVELS.forEach((lvl, idx) => {
    const isDone = Boolean(progress.completed[lvl.id]);
    const st = progress.stats[lvl.id];
    const statText = st && st.bestMoves ? ` · 最佳 ${st.bestMoves} 步` : "";
    const isCurrent = !level.isGenerated && idx === levelIndex;
    const badgeHtml = isDone
      ? `<span class="chapter-badge${st && st.noHint ? " gold" : ""}">${
          st && st.noHint ? "⭐ 零提示" : "✓ 完成"
        }</span>`
      : `<span class="chapter-badge">✓ 完成</span>`;

    const item = document.createElement("button");
    item.className = `chapter-item${isDone ? " done" : ""}${isCurrent ? " active" : ""}`;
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
      haptics.pickup();
      elTitleOverlay.classList.remove("visible");
      elChaptersOverlay.classList.remove("visible");
      elChaptersOverlay.setAttribute("aria-hidden", "true");
      loadLevel(idx);
    });
    elChaptersGrid.appendChild(item);
  });
}

function renderPostcardsTab() {
  const doneCount = getCompletedStoryCount();
  elChaptersProgress.textContent = `已珍藏 ${doneCount} / ${LEVELS.length} 张四季时光明信片（点击已解锁卡片可随时重温故事）`;
  elPostcardsGrid.innerHTML = "";

  LEVELS.forEach((lvl, idx) => {
    const isDone = Boolean(progress.completed[lvl.id]);
    const st = progress.stats[lvl.id];
    const card = document.createElement("button");
    card.className = `mini-postcard${isDone ? "" : " locked"}`;

    if (isDone) {
      const badge = st && st.noHint ? "⭐ 零提示印章" : "✓ 已盖章";
      const best = st && st.bestMoves ? `最佳 ${st.bestMoves} 步` : "";
      card.innerHTML = `
        <div class="mini-postcard-top">
          <span class="mini-postcard-title"><span>${lvl.emoji}</span><span>${lvl.winTitle}</span></span>
          <span class="mini-postcard-stamp">${lvl.date}</span>
        </div>
        <p class="mini-postcard-excerpt">${lvl.winStory}</p>
        <div class="mini-postcard-foot">
          <span>${lvl.chapter} · ${lvl.title} ${best ? `(${best})` : ""}</span>
          <span class="mini-postcard-link">${badge} · 翻阅 →</span>
        </div>
      `;
      card.addEventListener("click", () => {
        audio.ensure();
        audio.playPickup();
        haptics.pickup();
        postcardReadbackChapterIdx = idx;
        elChaptersOverlay.classList.remove("visible");
        elChaptersOverlay.setAttribute("aria-hidden", "true");
        const stInfo = progress.stats[lvl.id] || {};
        const badgeText = stInfo.noHint ? " · ⭐ 零提示印章" : "";
        const bestText = stInfo.bestMoves ? `最佳记录：${stInfo.bestMoves} 步` : "已完成收纳";
        populatePostcardModal(lvl, {
          statsText: `${lvl.chapter}纪念 · ${bestText}${badgeText}`,
          stampText: "时光珍藏",
          ghostText: "← 返回明信片册",
          primaryText: "重温这一章 →",
        });
      });
    } else {
      card.disabled = true;
      card.innerHTML = `
        <div class="mini-postcard-top">
          <span class="mini-postcard-title"><span>✉️</span><span>${lvl.chapter} · 待寄出的明信片</span></span>
          <span class="mini-postcard-stamp">${lvl.date}</span>
        </div>
        <p class="mini-postcard-excerpt">整理完「${lvl.title}」后，就能拆开这段温暖的小日子故事啦。</p>
        <div class="mini-postcard-foot">
          <span>尚未解锁</span>
          <span>🔒</span>
        </div>
      `;
    }

    elPostcardsGrid.appendChild(card);
  });
}

function renderCompendiumTab() {
  let totalItems = 0;
  let unlockedItems = 0;
  elCompendiumGrid.innerHTML = "";

  for (const lvl of LEVELS) {
    const isUnlocked = Boolean(progress.completed[lvl.id]);
    for (const p of lvl.pieces) {
      totalItems++;
      if (isUnlocked) unlockedItems++;

      const card = document.createElement("div");
      card.className = `compendium-item${isUnlocked ? "" : " locked"}`;

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "compendium-thumb";

      if (isUnlocked) {
        const cacheKey = `${lvl.id}:${p.id}`;
        let dataUrl = thumbnailCache.get(cacheKey);
        if (!dataUrl) {
          const miniCanvas = document.createElement("canvas");
          renderPieceThumbnail(miniCanvas, p, THUMBNAIL_CSS_SIZE);
          dataUrl = miniCanvas.toDataURL("image/png");
          thumbnailCache.set(cacheKey, dataUrl);
        }
        const img = document.createElement("img");
        img.src = dataUrl;
        img.alt = p.name;
        img.width = THUMBNAIL_CSS_SIZE;
        img.height = THUMBNAIL_CSS_SIZE;
        img.decoding = "async";
        thumbWrap.appendChild(img);
      } else {
        thumbWrap.textContent = "？";
      }

      const info = document.createElement("div");
      info.className = "compendium-info";
      const note = KIND_NOTES[p.kind] || "妥帖安放于时光里的小小心爱之物。";
      info.innerHTML = isUnlocked
        ? `
          <strong>${p.name}</strong>
          <span class="compendium-src">${lvl.emoji} ${lvl.chapter} · 占 ${p.cells.length} 格</span>
          <span class="compendium-note">${note}</span>
        `
        : `
          <strong>未揭晓小物</strong>
          <span class="compendium-src">${lvl.chapter} · ${lvl.title}</span>
          <span class="compendium-note">通关该章节后收入图鉴</span>
        `;

      card.appendChild(thumbWrap);
      card.appendChild(info);
      elCompendiumGrid.appendChild(card);
    }
  }

  elChaptersProgress.textContent = `已收集 ${unlockedItems} / ${totalItems} 件手绘拾光小物（通关对应章节自动点亮图鉴）`;
}

function openChapters(initialTab = activeHandbookTab) {
  syncDailyBadges();
  switchHandbookTab(initialTab || "chapters");
  elChaptersOverlay.classList.add("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "false");
}

for (const tabBtn of elTabBtns) {
  tabBtn.addEventListener("click", () => {
    audio.ensure();
    audio.playPickup();
    haptics.pickup();
    switchHandbookTab(tabBtn.dataset.tab);
  });
}

function refreshTitleScreenButton() {
  const savedIdx = progress.lastLevelId
    ? Math.max(0, LEVELS.findIndex((l) => l.id === progress.lastLevelId))
    : 0;
  if (savedIdx > 0) {
    btnStart.textContent = `继续 ${LEVELS[savedIdx].chapter} · ${LEVELS[savedIdx].title}`;
  } else {
    btnStart.textContent = "打开第一只箱子";
  }
}

// 按钮事件绑定
elBrandHome.addEventListener("click", () => {
  clearWinTimers();
  audio.ensure();
  audio.playPickup();
  refreshTitleScreenButton();
  syncDailyBadges();
  elTitleOverlay.classList.add("visible");
});

btnStart.addEventListener("click", () => {
  audio.ensure();
  audio.playWin();
  haptics.pickup();
  if (level.isGenerated) {
    const savedIdx = progress.lastLevelId
      ? Math.max(0, LEVELS.findIndex((l) => l.id === progress.lastLevelId))
      : 0;
    loadLevel(savedIdx);
  }
  elTitleOverlay.classList.remove("visible");
});

btnDailyFromTitle.addEventListener("click", () => {
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  startDailyMode();
});

btnRandomFromTitle.addEventListener("click", () => {
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  startRandomMode();
});

btnDaily.addEventListener("click", () => {
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  startDailyMode();
});

btnOpenChaptersTitle.addEventListener("click", () => {
  audio.ensure();
  openChapters("chapters");
});

btnChapters.addEventListener("click", () => {
  clearWinTimers();
  audio.ensure();
  openChapters(activeHandbookTab);
});

btnCloseChapters.addEventListener("click", () => {
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
});

btnBgm.addEventListener("click", () => {
  const on = audio.toggleBgm();
  progress.bgmEnabled = on;
  saveProgress(progress);
  syncAudioButtons();
  haptics.pickup();
});

btnSound.addEventListener("click", () => {
  const muted = audio.toggleMute();
  progress.muted = muted;
  saveProgress(progress);
  syncAudioButtons();
});

btnRotate.addEventListener("click", () => {
  if (selectedId) rotatePiece(selectedId);
});
btnUndo.addEventListener("click", doUndo);
btnHint.addEventListener("click", showHint);
btnReset.addEventListener("click", () => {
  audio.playUndo();
  haptics.pickup();
  applyLevelObject(level, { animateTransition: false, rememberStoryProgress: false });
});
btnNewRandom.addEventListener("click", () => {
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  startRandomMode();
});

btnReplay.addEventListener("click", () => {
  audio.playPickup();
  haptics.pickup();
  if (postcardReadbackChapterIdx !== null) {
    // 从明信片册回看时，左侧虚线按钮为「← 返回明信片册」
    postcardReadbackChapterIdx = null;
    elWinOverlay.classList.remove("visible");
    elWinOverlay.setAttribute("aria-hidden", "true");
    openChapters("postcards");
    return;
  }
  applyLevelObject(level, { animateTransition: true, rememberStoryProgress: false });
});

btnNextLevel.addEventListener("click", () => {
  audio.playPickup();
  haptics.pickup();
  if (postcardReadbackChapterIdx !== null) {
    const idxToPlay = postcardReadbackChapterIdx;
    postcardReadbackChapterIdx = null;
    elTitleOverlay.classList.remove("visible");
    loadLevel(idxToPlay);
    return;
  }
  if (level.isGenerated && level.genMode === "daily") {
    startRandomMode();
    return;
  }
  if (level.isGenerated && level.genMode === "random") {
    startRandomMode();
    return;
  }
  if (levelIndex === LEVELS.length - 1) {
    startDailyMode();
    return;
  }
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
  vfx.resize(viewW, viewH, dpr);
}
window.addEventListener("resize", resizeCanvas);

// 主渲染循环
let lastTs = performance.now();
function render(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  time += dt;

  vfx.update(dt, time);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewW, viewH);

  // 1. 水彩纸纹底衬
  const pat = getPaperPattern(ctx);
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // 2. 季节主题氛围光与天气粒子层（樱花/细雨/萤火虫/秋叶热气/初雪/猫窝微尘）
  vfx.drawBackground(ctx, viewW, viewH, time);

  // 3. 待收纳托盘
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

  // 更新障碍互动弹跳与过关盖箱进度
  for (const k of Object.keys(decorPulse)) {
    if (decorPulse[k] > 0) {
      decorPulse[k] = Math.max(0, decorPulse[k] - dt * 1.8);
    }
  }
  if (levelWon && winAnim < 1) {
    winAnim = Math.min(1, winAnim + dt * 1.25);
  }

  // 4. 收纳箱底光晕与手绘箱体
  vfx.drawBoardUnderlay(ctx, layout.boardRect, layout.cellSize, time);
  drawStorageBox(ctx, level, layout.boardRect, layout.cellSize, time, decorPulse);

  // 5. 提示轮廓高亮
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

  // 6. 拖拽中的磁吸预览影（基于防遮挡抬高后的有效坐标）
  if (drag && drag.moved) {
    const p = pieces.find((item) => item.id === drag.pieceId);
    if (p) {
      const eff = getEffectiveDragPointer(drag);
      const drawX = eff.x - drag.relX * layout.cellSize;
      const drawY = eff.y - drag.relY * layout.cellSize;
      const gx = Math.round((drawX - layout.boardRect.x) / layout.cellSize);
      const gy = Math.round((drawY - layout.boardRect.y) / layout.cellSize);
      const cells = rotateCells(p.cells, p.rot);
      const br = layout.boardRect;
      const nearBoard =
        eff.x >= br.x - layout.cellSize * 0.85 &&
        eff.x <= br.x + br.w + layout.cellSize * 0.85 &&
        eff.y >= br.y - layout.cellSize * 0.85 &&
        eff.y <= br.y + br.h + layout.cellSize * 0.85;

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

  // 7. 绘制所有非拖拽中物件（叠加 VFX 弹性缩放与旋转插值变换）
  for (const p of pieces) {
    if (drag && drag.pieceId === p.id && drag.moved) continue;
    if (p.invalidTimer > 0) p.invalidTimer = Math.max(0, p.invalidTimer - dt);
    const { x, y, s } = getPieceRenderParams(p);
    const cells = rotateCells(p.cells, p.rot);
    const tf = vfx.getPieceTransform(p.id);
    drawPiece(ctx, p, cells, x, y, s, {
      ...tf,
      selected: selectedId === p.id,
      hintGlow: hintTarget && hintTarget.pieceId === p.id && time < hintTarget.until,
      invalid: p.invalidTimer > 0,
      scale: 1,
      lifted: hoveredId === p.id && !drag,
      time,
    });
  }

  // 8. 过关盖箱系丝带动画（置于顶层特效之前，让箱盖金光扫过盖面！）
  if (levelWon && winAnim > 0) {
    drawClosingRibbon(ctx, level, layout.boardRect, layout.cellSize, winAnim);
  }

  // 9. 棋盘顶层特效（落格波纹、规则金线、2.5D 彩带雨、盖箱流光与关卡切换转场）
  vfx.drawBoardOverlay(ctx, layout.boardRect, layout.cellSize, time);

  // 10. 当前拖拽中的置顶物件 + 触屏防遮挡虚线牵引锚点
  if (drag && drag.moved) {
    const p = pieces.find((item) => item.id === drag.pieceId);
    if (p) {
      const eff = getEffectiveDragPointer(drag);
      const cells = rotateCells(p.cells, p.rot);
      const drawX = eff.x - drag.relX * layout.cellSize;
      const drawY = eff.y - drag.relY * layout.cellSize;
      const tf = vfx.getPieceTransform(p.id);

      if (drag.isTouch && drag.touchLift > 8) {
        ctx.save();
        ctx.strokeStyle = "rgba(74, 59, 50, 0.28)";
        ctx.fillStyle = "rgba(235, 157, 127, 0.48)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(drag.pointerX, drag.pointerY);
        ctx.lineTo(eff.x, eff.y + 8);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(drag.pointerX, drag.pointerY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      drawPiece(ctx, p, cells, drawX, drawY, layout.cellSize, {
        ...tf,
        lifted: true,
        selected: true,
        scale: 1.04,
        time,
      });
    }
  }

  // 11. 悬停/选中物件名称标签
  const labelTargetId = drag ? drag.pieceId : hoveredId || selectedId;
  if (labelTargetId && !levelWon) {
    const lp = pieces.find((item) => item.id === labelTargetId);
    if (lp) {
      const tagText = lp.name;
      ctx.save();
      ctx.font = '700 11.5px "Noto Sans SC", sans-serif';
      const tw = ctx.measureText(tagText).width + 18;
      const maxTx = Math.max(8, viewW - tw - 8);
      const preferredTx = layout.trayRect.x + layout.trayRect.w - tw - 12;
      const tx = Math.min(maxTx, Math.max(layout.trayRect.x + 8, preferredTx));
      const ty = Math.max(6, layout.trayRect.y - 12);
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

  requestAnimationFrame(render);
}

// 启动并恢复上次游玩章节
const startIdx = progress.lastLevelId
  ? Math.max(0, LEVELS.findIndex((l) => l.id === progress.lastLevelId))
  : 0;
refreshTitleScreenButton();
resizeCanvas();
loadLevel(startIdx, { animateTransition: false });
requestAnimationFrame(render);
