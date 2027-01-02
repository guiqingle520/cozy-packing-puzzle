import {
  getInitialPieceRotation,
  getThemePostcardProgress,
  LEVEL_GROUPS,
  LEVELS,
} from "./levels.js";
import {
  areShapesEquivalent,
  getShapeSize,
  rotateCells,
} from "./geometry.js";
import {
  canPlacePiece,
  evaluateLevelCompletion,
  evaluateLevelRule,
  findPlacementIssue,
  getPlacedPieceWorldCells,
} from "./rules.js";
import {
  beginKeyboardCarryFromBoard,
  beginKeyboardCarryFromTray,
  cancelKeyboardCarry,
  createKeyboardState,
  cycleKeyboardPiece,
  formatPlacementIssueReason,
  getKeyboardPreview,
  getPieceAtBoardCell,
  moveKeyboardBoardCursor,
  navigateTrayPiece,
  resetKeyboardForLevel,
  resolveNextTrayPiece,
  syncCursorAfterRotation,
} from "./keyboard.js";
import {
  buildTrayLayoutMap,
  createKeyboardFocusLayer,
  drawKeyboardCarriedPiece,
  drawKeyboardTargetCells,
  drawTrayFocusGuides,
  getWorkbenchHeaderDetails,
} from "./keyboard-ui.js";
import {
  computeDailyStreak,
  generateCozyLevel,
  getTodayDateKey,
  millisecondsUntilDailyReset,
} from "./daily.js";
import {
  applyBackupToProgress,
  formatBackupFileName,
  parseAndValidateBackup,
  serializeCollectionBackup,
  summarizeCollectionProgress,
} from "./backup.js";
import {
  exportBackupFile,
  isNativeAndroidBackupAvailable,
  pickNativeBackupFile,
  readWebBackupFile,
} from "./backup-io.js";
import {
  applySnapshotToPieces,
  createLevelSnapshot,
  formatSnapshotLabel,
  hasSnapshotProgress,
  isRuntimeMatchingSnapshot,
  isSameSnapshotTarget,
  isSnapshotForLevel,
  parseAndValidateSnapshot,
  resolveDailyEntry,
  SNAPSHOT_STORAGE_KEY,
} from "./snapshot.js";
import {
  getPaperPattern,
  roundRectPath,
  drawStorageBox,
  drawPiece,
  drawClosingRibbon,
  renderPieceThumbnail,
} from "./art.js";
import { loadProgress, saveProgress } from "./progress.js";
import { audio } from "./audio.js";
import { showAndroidUpdate } from "./android-update.js";
import { renderGroupedChapters, renderGroupedPostcards } from "./handbook.js";
import { haptics } from "./haptics.js";
import { vfx } from "./vfx.js";

const DOUBLE_CLICK_MS = 340;
const MAX_UNDO_STEPS = 40;
const TOUCH_LIFT_MIN_PX = 46;
const TOUCH_LIFT_MAX_PX = 76;
const THUMBNAIL_CSS_SIZE = 48;
const TRAY_LABEL_SPACE_PX = 18;
// 槽位高度达到该值时，名称和物件都有宽裕空间。
const TRAY_COMFORT_SLOT_H_PX = 80;
// 手机上物件名称是规则提示的依据，槽位偏小时也保留名称，只让物件缩小一些。
const PHONE_TRAY_MIN_LABEL_SLOT_W_PX = 52;
const PHONE_TRAY_MIN_LABEL_SLOT_H_PX = 52;
const PHONE_TRAY_COMPACT_LABEL_SPACE_PX = 14;

const thumbnailCache = new Map();

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const elApp = document.getElementById("app");

// UI 元素
const elBrandHome = document.getElementById("brand-home");
const elSubtitle = document.getElementById("scene-subtitle");
const elSceneChapter = document.getElementById("scene-chapter");
const elProgressPill = document.getElementById("progress-pill");
const elProgressTrack = document.getElementById("progress-track");
const elPlacedCount = document.getElementById("placed-count");
const elStoryStrip = document.getElementById("story-strip");
const elStoryIntro = document.getElementById("story-intro");
const elRulesBar = document.getElementById("rules-bar");
const elCoach = document.getElementById("game-coach");
const elCoachLabel = document.getElementById("coach-label");
const elCoachText = document.getElementById("coach-text");
const elTitleOverlay = document.getElementById("title-overlay");
const elWinOverlay = document.getElementById("win-overlay");
const elChaptersOverlay = document.getElementById("chapters-overlay");

const elChaptersGrid = document.getElementById("chapters-grid");
const elSpecialModesRow = document.getElementById("special-modes-row");
const elPostcardsGrid = document.getElementById("postcards-grid");
const elCompendiumGrid = document.getElementById("compendium-grid");
const elChaptersProgress = document.getElementById("chapters-progress");
const elCollectionProgress = document.getElementById("collection-progress");
const elEmptyPostcards = document.getElementById("empty-postcards");
const elEmptyCompendium = document.getElementById("empty-compendium");
const elCompendiumPending = document.getElementById("compendium-pending");
const elCompendiumPendingTitle = document.getElementById("compendium-pending-title");
const elBackupConfirm = document.getElementById("backup-confirm");
const elBackupConfirmTitle = document.getElementById("backup-confirm-title");
const elBackupConfirmTime = document.getElementById("backup-confirm-time");
const elBackupConfirmSummary = document.getElementById("backup-confirm-summary");
const elBackupConfirmNote = document.getElementById("backup-confirm-note");
const elBackupStatus = document.getElementById("backup-status");
const btnBackupCurrentFirst = document.getElementById("btn-backup-current-first");
const btnBackupCancel = document.getElementById("btn-backup-cancel");
const btnBackupApply = document.getElementById("btn-backup-apply");
const btnBackupExport = document.getElementById("btn-backup-export");
const btnBackupImport = document.getElementById("btn-backup-import");
const inputBackupFile = document.getElementById("input-backup-file");
const elTabPanels = {
  chapters: document.getElementById("tab-panel-chapters"),
  postcards: document.getElementById("tab-panel-postcards"),
  compendium: document.getElementById("tab-panel-compendium"),
};
const elTabBtns = Array.from(document.querySelectorAll(".handbook-tab"));

const btnStart = document.getElementById("btn-start");
const btnRestartSnapshot = document.getElementById("btn-restart-snapshot");
const elStartLabel = document.getElementById("start-label");
const elDailyTitleLabel = document.getElementById("daily-title-label");
const btnDailyFromTitle = document.getElementById("btn-daily-from-title");
const btnRandomFromTitle = document.getElementById("btn-random-from-title");
const btnOpenChaptersTitle = document.getElementById("btn-open-chapters-from-title");
const btnDaily = document.getElementById("btn-daily");
const btnChapters = document.getElementById("btn-chapters");
const btnCloseChapters = document.getElementById("btn-close-chapters");
const btnBgm = document.getElementById("btn-bgm");
const btnSound = document.getElementById("btn-sound");
const btnHaptics = document.getElementById("btn-haptics");
const btnReduceMotion = document.getElementById("btn-reduce-motion");
const elSystemMotion = document.getElementById("system-motion");
const elExperienceMenu = document.getElementById("experience-menu");

const btnRotate = document.getElementById("btn-rotate");
const btnUndo = document.getElementById("btn-undo");
const btnHint = document.getElementById("btn-hint");
const elHintButtonLabel = document.getElementById("hint-button-label");
const btnCoachDismiss = document.getElementById("btn-coach-dismiss");
const btnReset = document.getElementById("btn-reset");
const btnNewRandom = document.getElementById("btn-new-random");
const btnReplay = document.getElementById("btn-replay");
const btnNextLevel = document.getElementById("btn-next-level");
const btnWinCollection = document.getElementById("btn-win-collection");

const elKbTrayList = document.getElementById("kb-tray-list");
const elBoardFocus = document.getElementById("board-focus-target");
const elKbLiveStatus = document.getElementById("kb-live-status");

const elWinStampMark = document.getElementById("win-stamp-mark");
const elWinEmoji = document.getElementById("win-emoji");
const elWinChapter = document.getElementById("win-chapter");
const elWinDate = document.getElementById("win-date");
const elWinTitle = document.getElementById("win-title");
const elWinStory = document.getElementById("win-story");
const elWinStats = document.getElementById("win-stats");

const screenLayers = [elChaptersOverlay, elWinOverlay, elTitleOverlay, elApp];
const screenFocus = new WeakMap();
let activeScreen;

function syncActiveScreen() {
  const next = screenLayers.find((layer) => layer.classList.contains("visible")) || elApp;
  if (next === activeScreen) return;
  const prior = activeScreen;
  if (prior?.contains(document.activeElement)) screenFocus.set(prior, document.activeElement);
  for (const layer of screenLayers) layer.inert = layer !== next;
  activeScreen = next;
  const remembered = screenFocus.get(next);
  if (remembered?.isConnected && !remembered.disabled) {
    remembered.focus({ preventScroll: true });
  } else if (prior) {
    next.querySelector("[data-screen-focus]")?.focus({ preventScroll: true });
  }
}

const screenObserver = new MutationObserver(syncActiveScreen);
for (const layer of screenLayers.slice(0, -1)) {
  screenObserver.observe(layer, { attributes: true, attributeFilter: ["class"] });
}
syncActiveScreen();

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
let tutorial = null;
let coachHelp = null;
let coachDisplay = null;
let rejectedDrop = null;
let levelWon = false;
let hasOwnedSnapshot = false;
let winAnim = 0;
let winTimers = [];
let decorPulse = {};
let hintsUsed = 0;
let moveCount = 0;
let lastPlacedCount = 0;
let ruleStates = new Map();
let activeHandbookTab = "chapters";
let dailyChallengeCard = null;
let displayedDailyKey;
let dailyResetTimer;
let postcardReadbackChapterIdx = null; // 非 null 表示从「时光明信片册」点开回看
let pendingBackupRestore = null;
let backupBusy = false;

// 拖拽状态（含触屏防手指遮挡偏移 touchLift）
let drag = null;
let lastClick = { id: null, time: 0 };

// 键盘操控状态与无障碍焦点层映射
const kbState = createKeyboardState();
let lastInputWasKeyboard = false;
let kbInvalidFlashSec = 0;

// 布局缓存
let layout = {
  cellSize: 64,
  phone: false,
  singleRow: false,
  boardRect: { x: 0, y: 0, w: 0, h: 0 },
  trayRect: { x: 0, y: 0, w: 0, h: 0 },
  boxPanel: null,
  trayPanel: null,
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
  pricesign: "一笔一画写下的开张勇气。",
  bingfen: "红糖水一浇，暑气就散了大半。",
  soda: "起子一撬，童年的气泡冒了出来。",
  xiaolongbao: "掀开笼盖，先被热气抱了个满怀。",
  grillsausage: "在铁板上滚一圈，香味先去招客。",
  cottoncandy: "把一小朵晚霞缠在竹签上。",
  sparkler: "挥一挥，在夜里画出一圈光。",
  coinbox: "叮当一声，都是今晚的收成。",
  paperlantern: "提着它走，夜路也变得柔软。",
};

function isFirstBoxGuideEligible(lvlObj) {
  return Boolean(
    lvlObj &&
    !lvlObj.isGenerated &&
    lvlObj.id === LEVELS[0].id &&
    !progress.firstBoxGuideDone &&
    !progress.completed[lvlObj.id],
  );
}

function loadSnapshot() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    const restored = parseAndValidateSnapshot(raw, {
      levels: LEVELS,
      generateLevel: generateCozyLevel,
    });
    if (!restored) return null;
    const firstBoxGuide = isFirstBoxGuideEligible(restored.level);
    const hasProgress = hasSnapshotProgress(restored.snapshot, restored.level, {
      resolveInitialRot: (piece) => getInitialPieceRotation(piece, { firstBoxGuide }),
    });
    if (!hasProgress) {
      clearSnapshot();
      return null;
    }
    return restored;
  } catch {
    return null;
  }
}

function saveSnapshot(snapshot) {
  try {
    localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    hasOwnedSnapshot = true;
  } catch {}
}

function clearSnapshot() {
  hasOwnedSnapshot = false;
  try {
    localStorage.removeItem(SNAPSHOT_STORAGE_KEY);
  } catch {}
}

function clearActiveSnapshot() {
  hasOwnedSnapshot = false;
  const saved = loadSnapshot();
  if (isSnapshotForLevel(saved?.snapshot ?? null, level)) {
    clearSnapshot();
  }
}

function persistActiveSnapshot() {
  if (levelWon) return;
  const snapshotPieces = kbState.carry?.fromBoard
    ? pieces.map((p) => (
      p.id === kbState.carry.pieceId
        ? {
          ...p,
          placed: true,
          gridX: kbState.carry.origX,
          gridY: kbState.carry.origY,
          rot: kbState.carry.origRot,
        }
        : p
    ))
    : pieces;
  const snapshot = createLevelSnapshot({ level, pieces: snapshotPieces, moveCount, hintsUsed });
  if (hasSnapshotProgress(snapshot, level)) {
    saveSnapshot(snapshot);
    return;
  }
  if (!hasOwnedSnapshot) return;
  try {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) {
      hasOwnedSnapshot = false;
      return;
    }
    const existing = parseAndValidateSnapshot(raw, {
      levels: LEVELS,
      generateLevel: generateCozyLevel,
    });
    if (!existing || isSameSnapshotTarget(existing.snapshot, snapshot)) {
      clearSnapshot();
    }
  } catch {}
}

function syncLevelIndexForSnapshot(saved) {
  if (saved?.snapshot.mode === "story") {
    levelIndex = Math.max(0, LEVELS.findIndex((l) => l.id === saved.level.id));
  }
}

let progress = loadProgress();
audio.muted = progress.muted;
audio.bgmEnabled = progress.bgmEnabled;
haptics.setEnabled(progress.hapticsEnabled);
vfx.reduceMotion = progress.reduceMotion;

function syncExperienceSettings() {
  btnSound.setAttribute("aria-pressed", String(!audio.muted));
  btnBgm.setAttribute("aria-pressed", String(audio.bgmEnabled));
  btnHaptics.setAttribute("aria-pressed", String(haptics.enabled));
}

function syncDailyBadges(todayKey = getTodayDateKey()) {
  const doneToday = Boolean(progress.daily[todayKey]);
  const streak = computeDailyStreak(progress.daily, todayKey);
  btnDaily.classList.toggle("has-dot", !doneToday);
  if (btnDailyFromTitle) {
    btnDailyFromTitle.classList.toggle("done-today", doneToday);
    elDailyTitleLabel.textContent = doneToday
      ? `✓ 今日已收纳${streak > 1 ? ` · ${streak}天` : ""}`
      : "今日一箱";
  }
}

function syncMotionSetting() {
  btnReduceMotion.setAttribute("aria-pressed", String(progress.reduceMotion));
  elSystemMotion.textContent = vfx.motion?.matches ? "系统已启用减少动效" : "";
  elSystemMotion.hidden = !vfx.motion?.matches;
  document.documentElement.classList.toggle("is-reduced-motion", vfx.reducedMotion);
  if (vfx.reducedMotion) {
    vfx.clearDecorativeMotion();
    decorPulse = {};
  }
}

syncExperienceSettings();
syncMotionSetting();
vfx.motion?.addEventListener?.("change", syncMotionSetting);

function refreshDailyChallenge() {
  const now = new Date();
  const todayKey = getTodayDateKey(now);
  if (todayKey !== displayedDailyKey) {
    displayedDailyKey = todayKey;
    syncDailyBadges(todayKey);
    if (elChaptersOverlay.classList.contains("visible") && activeHandbookTab === "chapters") {
      syncChapterDailyStatus(todayKey);
    }
  }
  clearTimeout(dailyResetTimer);
  dailyResetTimer = setTimeout(refreshDailyChallenge, millisecondsUntilDailyReset(now));
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    persistActiveSnapshot();
  } else {
    refreshDailyChallenge();
  }
});
window.addEventListener("pagehide", persistActiveSnapshot);
window.addEventListener("beforeunload", persistActiveSnapshot);
window.addEventListener("focus", refreshDailyChallenge);
window.addEventListener("pageshow", refreshDailyChallenge);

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

// 剧情关和生成关共用装载流程，切关时统一重置运行状态。
function applyLevelObject(lvlObj, { animateTransition = true, rememberStoryProgress = true, snapshot = null } = {}) {
  clearWinTimers();
  level = lvlObj;
  postcardReadbackChapterIdx = null;

  if (!level.isGenerated && rememberStoryProgress && progress.lastLevelId !== level.id) {
    progress.lastLevelId = level.id;
    saveProgress(progress);
  }

  const useFirstBoxGuide = isFirstBoxGuideEligible(level);

  pieces = level.pieces.map((p, i) => {
    const baseRot = getInitialPieceRotation(p, { firstBoxGuide: useFirstBoxGuide });
    return {
      ...p,
      baseRot,
      rot: baseRot,
      placed: false,
      gridX: 0,
      gridY: 0,
      traySlot: i,
      trayX: 0,
      trayY: 0,
      invalidTimer: 0,
    };
  });

  undoStack = [];
  selectedId = null;
  hoveredId = null;
  coachHelp = null;
  rejectedDrop = null;
  drag = null;
  lastClick = { id: null, time: 0 };
  canvas.classList.remove("dragging");
  levelWon = false;
  hasOwnedSnapshot = Boolean(snapshot);
  winAnim = 0;
  decorPulse = {};
  hintsUsed = 0;
  moveCount = 0;
  lastPlacedCount = 0;
  ruleStates = new Map();

  if (snapshot) {
    applySnapshotToPieces(pieces, snapshot);
    moveCount = snapshot.moveCount;
    hintsUsed = snapshot.hintsUsed;
    lastPlacedCount = pieces.filter((p) => p.placed).length;
  }

  tutorial = useFirstBoxGuide ? resolveFirstBoxTutorial(pieces) : null;

  kbInvalidFlashSec = 0;
  kbFocusLayer.resetAnnouncement();
  screenFocus.delete(elApp);
  const initialTrayPiece = resetKeyboardForLevel(kbState, pieces);
  if (kbState.active) {
    selectedId = initialTrayPiece?.id || null;
  }
  kbFocusLayer.rebuildTrayButtons(pieces);

  elSceneChapter.textContent = level.chapter;
  elSubtitle.textContent = level.title;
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
  if (lastInputWasKeyboard && activeScreen === elApp) {
    getPrimaryWorkbenchFocusTarget()?.focus({ preventScroll: true });
  }
}

function loadLevel(idx, opts = {}) {
  levelIndex = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
  applyLevelObject(LEVELS[levelIndex], opts);
}

function startDailyMode() {
  const todayKey = getTodayDateKey();
  const entry = resolveDailyEntry({
    todayKey,
    saved: loadSnapshot(),
    currentLevel: level,
    currentPieces: pieces,
    moveCount,
    hintsUsed,
    levelWon,
    generateLevel: generateCozyLevel,
  });
  elTitleOverlay.classList.remove("visible");
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
  if (entry.action === "keep") {
    return;
  }
  applyLevelObject(entry.level, {
    animateTransition: true,
    rememberStoryProgress: false,
    snapshot: entry.snapshot,
  });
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
  elProgressTrack.style.setProperty("--fill", placed / pieces.length);
  elProgressTrack.setAttribute("aria-valuemax", pieces.length);
  elProgressTrack.setAttribute("aria-valuenow", placed);
  if (placed > lastPlacedCount) {
    triggerClassAnim(elProgressPill, "vfx-pop");
  }
  lastPlacedCount = placed;
  btnUndo.disabled = undoStack.length === 0;
  btnRotate.disabled = !selectedId;
  renderRules(silentRules);
  updateCoach();
  syncKeyboardDom();
}

// 规则判定（复用纯函数单一事实来源）
function getPieceWorldCells(piece) {
  const excludedId = kbState.carry?.fromBoard ? kbState.carry.pieceId : null;
  return getPlacedPieceWorldCells(piece, excludedId);
}

function evaluateRuleWithCells(rule, proposed = null) {
  const excludedPieceId = kbState.carry?.fromBoard ? kbState.carry.pieceId : null;
  return evaluateLevelRule(rule, { level, pieces, proposed, excludedPieceId });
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
  const stacked = viewW < 700;
  layout.phone = viewW <= 500;
  layout.singleRow = layout.phone && pieces.length <= 4 && window.innerHeight <= 740;
  const inset = stacked ? 7 : 14;
  const gap = stacked ? 7 : 12;
  const width = viewW - inset * 2;
  const height = viewH - inset * 2;
  const panelW = stacked ? width : Math.round((width - gap) * 0.56);
  // 短屏首关横排四件，留出一行名称，把多余高度还给棋盘。
  const trayHeight = window.innerHeight <= 610 ? 120 : 134;
  const panelH = layout.singleRow ? height - gap - trayHeight
    : stacked ? Math.round((height - gap) * 0.56) : height;
  const box = { x: inset, y: inset, w: panelW, h: panelH };
  const tray = stacked
    ? { x: inset, y: box.y + box.h + gap, w: width, h: height - panelH - gap }
    : { x: box.x + box.w + gap, y: inset, w: width - panelW - gap, h: height };

  const header = layout.phone ? 28 : stacked ? 32 : 50;
  const boxAreaH = box.h - header;
  const maxCellW = (box.w - 49) / level.cols;
  const maxCellH = (boxAreaH - 43) / level.rows;
  const cellSize = Math.floor(Math.min(stacked ? 70 : 96, maxCellW, maxCellH));
  const bw = cellSize * level.cols;
  const bh = cellSize * level.rows;

  layout.boxPanel = box;
  layout.trayPanel = tray;
  layout.cellSize = cellSize;
  layout.boardRect = {
    x: Math.round(box.x + (box.w - bw) / 2),
    y: Math.round(box.y + header + (boxAreaH - bh) / 2 + 4),
    w: bw,
    h: bh,
  };
  layout.trayRect = { x: tray.x + 6, y: tray.y + header, w: tray.w - 12, h: tray.h - header - 5 };

  arrangeTrayPieces();
}

// 托盘名称预留高度：宽裕时留整行，手机槽位偏小时压缩行高，放不下才隐藏
function getTrayLabelSpace(slotW, slotH, phone) {
  if (slotW >= (phone ? 64 : 94) && slotH >= TRAY_COMFORT_SLOT_H_PX) return TRAY_LABEL_SPACE_PX;
  if (phone && slotW >= PHONE_TRAY_MIN_LABEL_SLOT_W_PX && slotH >= PHONE_TRAY_MIN_LABEL_SLOT_H_PX) {
    return PHONE_TRAY_COMPACT_LABEL_SPACE_PX;
  }
  return 0;
}

// 托盘物件按固定 traySlot 美观排布
function arrangeTrayPieces() {
  const { trayRect, cellSize, phone, singleRow } = layout;
  const cols = singleRow ? pieces.length : phone ? Math.min(5, Math.ceil(pieces.length / 2))
    : pieces.length <= 4 ? 2 : 3;
  const rows = Math.ceil(pieces.length / cols);
  const pad = phone ? 2 : 10;
  const slotW = (trayRect.w - pad * 2) / cols;
  const slotH = (trayRect.h - pad * 2) / rows;
  const labelSpace = getTrayLabelSpace(slotW, slotH, phone);
  const sizes = pieces.map(p => getShapeSize(rotateCells(p.cells, p.rot)));
  const maxDim = Math.max(2, ...sizes.map(sz => Math.max(sz.w, sz.h)));

  for (const [i, p] of pieces.entries()) {
    const slot = p.traySlot;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const rowCount = phone ? Math.min(cols, pieces.length - row * cols) : cols;
    const cx = trayRect.x + trayRect.w / 2 + slotW * (col + 0.5 - rowCount / 2);
    const cy = trayRect.y + pad + slotH * (row + 0.5);
    const sz = sizes[i];
    // 手机按每件的最长边定比例，旋转时图案不会忽大忽小。
    const dim = phone ? Math.max(2, sz.w, sz.h) : maxDim;
    const room = Math.min(slotW, slotH - labelSpace) - (phone ? 10 : 14);
    const s = Math.max(1, Math.floor(Math.min(cellSize * (phone ? 0.9 : 0.68), room / dim)));
    p.trayCellSize = s;
    p.trayX = cx - sz.w * s / 2;
    p.trayY = cy - (sz.h * s + labelSpace) / 2;
    const labelY = phone ? cy + slotH / 2 - 10 : p.trayY + sz.h * s + 12;
    p.trayLabel = labelSpace ? { x: cx, y: labelY, width: slotW - 8 } : null;
    // 热区不跨槽位，包含名称。已放入棋盘的物件仍按实际形状命中。
    p.trayHit = phone ? { cx, cy, halfW: Math.min(slotW / 2, Math.max(32, sz.w * s / 2 + 18)), halfH: slotH / 2 } : null;
  }
  syncKeyboardDom();
}

function getPlacementIssue(pieceId, gx, gy, cells) {
  return findPlacementIssue({ level, pieces, pieceId, gx, gy, cells });
}

function canPlace(pieceId, gx, gy, cells) {
  return canPlacePiece({ level, pieces, pieceId, gx, gy, cells });
}

// 填充并展示过关或回看明信片弹窗
function populatePostcardModal(lvlObj, { statsText = "", stampText = "收纳完成", primaryText = "下一段时光 →", ghostText = "再整理一次" } = {}) {
  elWinOverlay.classList.toggle("has-bento-art", !lvlObj.isGenerated && lvlObj.id === LEVELS[0].id);
  btnWinCollection.classList.toggle("hidden", lvlObj.isGenerated || postcardReadbackChapterIdx !== null);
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
  const excludedPieceId = kbState.carry?.fromBoard ? kbState.carry.pieceId : null;
  const { allPlaced, allRulesOk } = evaluateLevelCompletion(level, pieces, excludedPieceId);
  if (!allPlaced) return;

  if (!allRulesOk) {
    audio.playInvalid();
    haptics.invalid();
    const conflict = findRuleConflict();
    if (conflict) explainRuleConflict(conflict, true);
    updateCoach();
    announceKeyboardStatus("箱子已装满，但未满足生活小叮嘱规则，请调整物件位置。");
    return;
  }

  levelWon = true;
  kbState.carry = null;
  clearActiveSnapshot();
  finishTutorial();
  clearMoveHelp();
  updateCoach();
  syncKeyboardDom();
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
    const todayKey = getTodayDateKey();
    syncDailyBadges(todayKey);
    const streak = computeDailyStreak(progress.daily, todayKey);
    const badge = noHint ? " · ⭐ 零提示" : "";
    statsLine = `整理步数：${moveCount} 步（最佳 ${bestMoves} 步）· ✿ 连续打卡 ${streak} 天${badge}`;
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
    const series = LEVEL_GROUPS.find((group) => group.artwork && group.levels.includes(level));
    if (series) {
      const { count, total, isComplete } = getThemePostcardProgress(series, progress.completed);
      statsLine += isComplete ? " · 主题拼图已完成" : ` · 主题拼图 ${count} / ${total} 张`;
    }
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
    }, vfx.reducedMotion ? 280 : 1320)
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
    s: p.trayCellSize,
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

function hitTestPiece(px, py, touch = false) {
  let nearest = null;
  let nearestDistance = touch ? (layout.phone ? Infinity : 10) : 0;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i];
    if (touch && !p.placed && p.trayHit) {
      const { cx, cy, halfW, halfH } = p.trayHit;
      if (Math.abs(px - cx) > halfW || Math.abs(py - cy) > halfH) continue;
    }
    const { x, y, s } = getPieceRenderParams(p);
    const cells = rotateCells(p.cells, p.rot);
    for (const [cx, cy] of cells) {
      const rx = x + cx * s;
      const ry = y + cy * s;
      if (px >= rx && px <= rx + s && py >= ry && py <= ry + s) {
        return { piece: p, x: px, y: py };
      }
      if (!p.placed && nearestDistance > 0) {
        const dx = Math.max(rx - px, px - rx - s, 0);
        const dy = Math.max(ry - py, py - ry - s, 0);
        const distance = Math.hypot(dx, dy);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = { piece: p, x: rx + s / 2, y: ry + s / 2 };
        }
      }
    }
  }
  return nearest;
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
    if (!p.placed) afterTrayRotation(p);
    return;
  }

  if (kbState.carry && kbState.carry.pieceId === p.id) {
    p.rot = newRot;
    syncCursorAfterRotation(kbState, level, p);
    audio.ensure();
    audio.playRotate();
    haptics.rotate();
    vfx.onPieceRotated(p.id, 1);
    arrangeTrayPieces();
    if (!kbState.carry.fromBoard) {
      afterTrayRotation(p);
      persistActiveSnapshot();
    } else {
      rejectedDrop = null;
      if (coachHelp?.kind === "drop") coachHelp = null;
      updateCoach();
    }
    syncKeyboardDom();
    announceKeyboardStatus();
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
      if (kbState.active && !kbState.carry && kbState.zone === "board") {
        kbState.cursorX = placedPos.x;
        kbState.cursorY = placedPos.y;
      }
      clearMoveHelp();
      moveCount++;
      audio.ensure();
      audio.playRotate();
      haptics.rotate();
      vfx.onPieceRotated(p.id, 1);
      setStoryText(level.intro);
      arrangeTrayPieces();
      updateHud();
      persistActiveSnapshot();
      announceKeyboardStatus();
      checkWin();
    } else {
      p.invalidTimer = 0.28;
      const { cx, cy } = getPieceVisualCenter(p);
      vfx.onPieceInvalid(p.id, cx, cy);
      audio.ensure();
      audio.playInvalid();
      haptics.invalid();
      announceKeyboardStatus(`「${p.name}」在当前位置没有足够空间旋转。`);
    }
  } else {
    p.rot = newRot;
    audio.ensure();
    audio.playRotate();
    haptics.rotate();
    arrangeTrayPieces();
    vfx.onPieceRotated(p.id, 1);
    afterTrayRotation(p);
    syncKeyboardDom();
    persistActiveSnapshot();
    announceKeyboardStatus();
  }
}

function afterTrayRotation(piece) {
  rejectedDrop = null;
  if (coachHelp?.kind === "drop") coachHelp = null;
  if (tutorial?.phase === "rotate") tutorial = { phase: "fit", pieceId: piece.id };
  updateCoach();
}

function resolveFirstBoxTutorial(runtimePieces) {
  const onigiri = runtimePieces.find((p) => p.id === "onigiri");
  if (onigiri && !onigiri.placed) {
    return { phase: "drag", pieceId: onigiri.id };
  }
  const next = runtimePieces.find((p) => !p.placed && p.id === "tamago")
    || runtimePieces.find((p) => !p.placed);
  if (!next) return null;
  return {
    phase: turnsToMatch(next, referencePlacement(next)) ? "rotate" : "fit",
    pieceId: next.id,
  };
}

function referencePlacement(piece) {
  const { x, y, rot } = piece.solution;
  const cells = rotateCells(piece.cells, rot);
  return { pieceId: piece.id, x, y, rot, cells, worldCells: cells.map(([cx, cy]) => [cx + x, cy + y]) };
}

function turnsToMatch(piece, placement) {
  return [0, 1, 2, 3].find((step) => areShapesEquivalent(piece.cells, piece.rot + step, placement.rot));
}

function placementCopy(piece, placement) {
  const turns = turnsToMatch(piece, placement);
  if (kbState.active) {
    if (!turns) {
      return kbState.carry?.pieceId === piece.id
        ? `用方向键把「${piece.name}」移到亮框，按 Enter 放下。`
        : `选中「${piece.name}」按 Enter 拿起，移到亮框放下。`;
    }
    return `选中「${piece.name}」按 R 旋转 ${turns} 次，再移入亮框放下。`;
  }
  if (!turns) return `把「${piece.name}」拖到亮框里。`;
  const action = selectedId === piece.id ? "" : "点选";
  return `${action}「${piece.name}」旋转 ${turns} 次，再拖入亮框。`;
}

function finishTutorial() {
  if (!tutorial) return;
  tutorial = null;
  progress.firstBoxGuideDone = true;
  saveProgress(progress);
}

function advanceTutorialAfterDrop(piece) {
  if (!tutorial) return;
  if (tutorial.phase === "fit" && tutorial.pieceId === piece.id) {
    finishTutorial();
  } else if (tutorial.phase === "drag" || tutorial.pieceId === piece.id) {
    const next = pieces.find((p) => !p.placed && p.id === "tamago") || pieces.find((p) => !p.placed);
    if (next) tutorial = { phase: "rotate", pieceId: next.id };
  }
}

function tutorialHelp() {
  if (!tutorial) return null;
  const piece = pieces.find((p) => p.id === tutorial.pieceId);
  const draft = referencePlacement(piece);
  const free = canPlace(piece.id, draft.x, draft.y, draft.cells);
  const rotating = tutorial.phase === "rotate";
  const text = rotating
    ? (kbState.active ? `聚焦「${piece.name}」，按 R 旋转。` : `点「${piece.name}」，再点「旋转」。`)
    : free
      ? placementCopy(piece, draft)
      : (kbState.active ? `用方向键把「${piece.name}」移进能对齐的空格，按 Enter 放下。` : `试着把「${piece.name}」拖进能对齐的空格。`);
  return {
    label: tutorial.phase === "drag" ? "拖放 1/2" : "旋转 2/2",
    text,
    pieceIds: [piece.id],
    targetCells: free ? draft.worldCells : null,
  };
}

function updateCoach() {
  const help = coachHelp || tutorialHelp();
  const placement = help?.placement;
  const piece = placement && pieces.find((p) => p.id === placement.pieceId);
  const text = piece ? placementCopy(piece, placement) : help?.text || "";
  coachDisplay = help;
  elApp.classList.toggle("with-game-coach", Boolean(help));
  elCoach.classList.toggle("hidden", !help);
  elCoach.dataset.tone = coachHelp ? "amber" : "sage";
  elCoachLabel.textContent = help?.label || "";
  if (elCoachText.textContent !== text) {
    // 把名称和旋转次数作为完整短语换行，屏幕阅读器仍读同一句话。
    const parts = text.split(/(「[^」]+」|旋转 \d+ 次)/g);
    elCoachText.replaceChildren(...parts.map((part, i) => {
      if (i % 2 === 0) return part;
      const span = document.createElement("span");
      span.textContent = part;
      return span;
    }));
  }
  btnCoachDismiss.textContent = tutorial ? "跳过" : "收起";
  btnCoachDismiss.setAttribute("aria-label", tutorial ? "跳过首关引导" : "收起收纳提示");
  elHintButtonLabel.textContent = ["rule", "clue", "drop", "move"].includes(help?.kind) ? "看位置" : "提示";
  btnRotate.classList.toggle("coach-rotate", tutorial?.phase === "rotate" && selectedId === tutorial.pieceId);
}

function clearMoveHelp() {
  coachHelp = null;
  rejectedDrop = null;
}

function explainRejectedDrop(piece, issue, { immediate = false } = {}) {
  if (coachHelp && coachHelp.kind !== "drop") return;
  const count = rejectedDrop?.id === piece.id ? rejectedDrop.count + 1 : 1;
  rejectedDrop = { id: piece.id, count };
  if (!immediate && count < 2) return;

  const related = issue.piece;
  const moveHint = immediate ? "用方向键换个空位吧。" : "换个空位吧。";
  const text = issue.kind === "edge"
    ? (immediate ? "伸出箱沿了，移进格子再按 Enter。" : "伸出箱沿了，移进格子再松手。")
    : issue.kind === "blocked"
      ? "亮格里有固定物件，换个空位试试。"
      : `已经放了「${related.name}」，${moveHint}`;
  coachHelp = {
    kind: "drop", label: "放不进去", text,
    pieceIds: related ? [related.id] : [piece.id],
    markedCells: issue.cell ? [[issue.cell.x, issue.cell.y]] : null,
  };
}

function findRuleConflict() {
  for (const rule of level.rules || []) {
    const result = evaluateRuleWithCells(rule);
    if (result.status === "warn") return { rule, ...result };
  }
  return null;
}

function explainRuleConflict(conflict, full) {
  const { rule, cellsB } = conflict;
  coachHelp = {
    kind: "rule", label: "小叮嘱",
    text: `${full ? "箱子装满了。" : "看看亮起的两处。"}${rule.text.split("：").at(-1)}。`,
    pieceIds: [rule.a, rule.b],
    markedCells: rule.type === "near_blocked" ? cellsB : null,
  };
}

function nextReferenceHint(conflict) {
  const candidates = pieces.filter((p) => {
    const { x, y, rot } = p.solution;
    return !p.placed || p.gridX !== x || p.gridY !== y || !areShapesEquivalent(p.cells, p.rot, rot);
  });
  const involved = candidates.filter((p) => p.id === conflict?.rule.a || p.id === conflict?.rule.b);
  const pool = involved.length ? involved : candidates;
  const selected = pool.find((p) => p.id === selectedId);
  const ordered = selected ? [selected, ...pool.filter((p) => p !== selected)] : pool;
  let blocker = null;

  for (const piece of ordered) {
    const placement = referencePlacement(piece);
    const issue = getPlacementIssue(piece.id, placement.x, placement.y, placement.cells);
    if (issue) {
      blocker ??= issue.piece;
      continue;
    }
    if (piece.placed && turnsToMatch(piece, placement)) {
      blocker ??= piece;
      continue;
    }
    const breaksRule = (level.rules || []).some((rule) =>
      (rule.a === piece.id || rule.b === piece.id) && evaluateRuleWithCells(rule, placement).status === "warn"
    );
    if (!breaksRule) return { piece, placement };
  }

  return { piece: blocker || ordered.find((p) => p.placed) || candidates.find((p) => p.placed), placement: null };
}

function showHint() {
  if (levelWon) return;
  cancelActiveKeyboardCarry();
  const conflict = findRuleConflict();
  if (!coachHelp) {
    if (conflict) {
      explainRuleConflict(conflict, pieces.every((p) => p.placed));
    } else {
      const piece = pieces.find((p) => !p.placed && p.id === selectedId) || pieces.find((p) => !p.placed);
      if (!piece) return;
      selectedId = piece.id;
      coachHelp = { kind: "clue", label: "找找形状", text: `试试「${piece.name}」。点「看位置」找空位。`, pieceIds: [piece.id] };
    }
  } else {
    const { piece, placement } = nextReferenceHint(conflict);
    if (!piece) return;
    selectedId = piece.id;
    if (placement) {
      coachHelp = { kind: "placement", label: "试试这里", pieceIds: [piece.id], placement };
      vfx.onHint(placement.worldCells, layout.boardRect, layout.cellSize, piece.accent);
    } else {
      coachHelp = {
        kind: "move",
        label: "腾个位置",
        text: kbState.active
          ? `先把「${piece.name}」放回托盘，空出一个位置。`
          : `先把「${piece.name}」拖回托盘，空出一个位置。`,
        pieceIds: [piece.id],
      };
    }
  }
  if (kbState.active && selectedId) {
    const hintedPiece = pieces.find((p) => p.id === selectedId);
    if (hintedPiece && !hintedPiece.placed) {
      kbState.zone = "tray";
      kbState.trayPieceId = hintedPiece.id;
    } else if (hintedPiece?.placed) {
      kbState.zone = "board";
      kbState.cursorX = hintedPiece.gridX;
      kbState.cursorY = hintedPiece.gridY;
    }
  }
  hintsUsed++;
  audio.playHint();
  haptics.pickup();
  updateHud();
  persistActiveSnapshot();
}

function triggerDecorInteract(decor) {
  if (!decor) return;
  const br = layout.boardRect;
  audio.ensure();
  const key = decor.kind === "cat_head" || decor.kind === "cat_body" ? "cat" : decor.kind;
  if (!vfx.reducedMotion) decorPulse[key] = 1;
  const px = br.x + (decor.x + 0.5) * layout.cellSize;
  const py = br.y + (decor.y + (key === "cat" ? 0.35 : 0.5)) * layout.cellSize;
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

// 指针与触屏交互
window.addEventListener("pointerdown", () => {
  lastInputWasKeyboard = false;
}, { capture: true });

window.addEventListener("keydown", (event) => {
  if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) {
    lastInputWasKeyboard = true;
  }
}, { capture: true });

canvas.addEventListener("pointerdown", (e) => {
  if (e.button === 2) return;
  if (levelWon || drag) return;
  cancelActiveKeyboardCarry();
  setKeyboardActive(false);
  const pt = getCanvasPoint(e);
  const isTouch = e.pointerType === "touch";
  const grab = hitTestPiece(pt.x, pt.y, isTouch);
  const hit = grab?.piece;
  if (!hit) {
    const br = layout.boardRect;
    if (pt.x >= br.x && pt.x <= br.x + br.w && pt.y >= br.y && pt.y <= br.y + br.h) {
      const gx = Math.floor((pt.x - br.x) / layout.cellSize);
      const gy = Math.floor((pt.y - br.y) / layout.cellSize);
      const decor = level.blocked.find((b) => b.x === gx && b.y === gy);
      if (decor) {
        triggerDecorInteract(decor);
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
  const relX = (grab.x - x) / s;
  const relY = (grab.y - y) / s;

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
  const hit = hitTestPiece(pt.x, pt.y)?.piece;
  hoveredId = hit ? hit.id : null;
  canvas.style.cursor = hit ? "grab" : "default";
});

function finishDrag(event) {
  if (!drag || (event?.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
  const canceled = event?.type === "pointercancel";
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
    if (canceled) {
      lastClick = { id: null, time: 0 };
      return;
    }
    const now = performance.now();
    if (lastClick.id === p.id && now - lastClick.time < DOUBLE_CLICK_MS) {
      rotatePiece(p.id);
      lastClick = { id: null, time: 0 };
    } else {
      lastClick = { id: p.id, time: now };
    }
    return;
  }

  lastClick = { id: null, time: 0 };

  const drawX = eff.x - relX * layout.cellSize;
  const drawY = eff.y - relY * layout.cellSize;
  const gx = Math.round((drawX - layout.boardRect.x) / layout.cellSize);
  const gy = Math.round((drawY - layout.boardRect.y) / layout.cellSize);
  const cells = rotateCells(p.cells, p.rot);
  const shape = getShapeSize(cells);

  const br = layout.boardRect;
  const nearBoard =
    eff.x >= br.x - layout.cellSize * 0.85 &&
    eff.x <= br.x + br.w + layout.cellSize * 0.85 &&
    eff.y >= br.y - layout.cellSize * 0.85 &&
    eff.y <= br.y + br.h + layout.cellSize * 0.85;
  const issue = nearBoard && !canceled ? getPlacementIssue(p.id, gx, gy, cells) : null;

  if (canceled) {
    p.rot = origRot;
    arrangeTrayPieces();
    vfx.onDragEnd(p.id);
    updateCoach();
  } else if (nearBoard && !issue) {
    pushUndo();
    p.placed = true;
    p.gridX = gx;
    p.gridY = gy;
    clearMoveHelp();
    if (!origPlaced) advanceTutorialAfterDrop(p);
    moveCount++;
    setStoryText(level.intro);
    hoveredId = null;
    selectedId = null;
    const ratio = pieces.filter((item) => item.placed).length / pieces.length;
    audio.playPlace(ratio);
    haptics.place();
    const worldCells = cells.map(([cx, cy]) => [gx + cx, gy + cy]);
    vfx.onPiecePlaced(p.id, worldCells, br, layout.cellSize, p.accent, ratio);
    updateHud();
    persistActiveSnapshot();
    checkWin();
  } else if (!nearBoard) {
    if (origPlaced) {
      pushUndo();
      p.placed = false;
      const freedHintSpace = coachHelp?.kind === "move" && coachHelp.pieceIds.includes(p.id);
      clearMoveHelp();
      if (freedHintSpace) coachHelp = { kind: "clue", label: "接着整理", text: "空位让出来了。点「看位置」看看下一件。" };
      moveCount++;
      setStoryText(level.intro);
      audio.playUndo();
      haptics.pickup();
      arrangeTrayPieces();
      const { cx, cy } = getPieceVisualCenter(p);
      vfx.onPieceReturned(p.id, cx, cy);
      updateHud();
      persistActiveSnapshot();
    } else {
      arrangeTrayPieces();
      const { cx, cy } = getPieceVisualCenter(p);
      vfx.onPieceReturned(p.id, cx, cy);
      if (p.rot !== origRot) {
        persistActiveSnapshot();
      }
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
    explainRejectedDrop(p, issue);
    updateHud();
    if (!origPlaced && p.rot !== origRot) {
      persistActiveSnapshot();
    }
  }

  const { cx, cy } = getPieceVisualCenter(p);
  vfx.easePieceTo(
    p.id,
    drawX + shape.w * layout.cellSize / 2 - cx,
    drawY + shape.h * layout.cellSize / 2 - cy,
    layout.cellSize / getPieceRenderParams(p).s
  );
}

canvas.addEventListener("pointerup", finishDrag);
canvas.addEventListener("pointercancel", finishDrag);

// 右键快速旋转
canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (levelWon) return;
  const pt = getCanvasPoint(e);
  const hit = hitTestPiece(pt.x, pt.y)?.piece;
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
  if (elExperienceMenu.open) {
    elExperienceMenu.open = false;
    elExperienceMenu.querySelector("summary").focus({ preventScroll: true });
    return true;
  }
  if (
    activeScreen === elApp &&
    !elChaptersOverlay.classList.contains("visible") &&
    !elWinOverlay.classList.contains("visible") &&
    !elTitleOverlay.classList.contains("visible") &&
    kbState.carry
  ) {
    const canceled = cancelActiveKeyboardCarry({ announce: true });
    audio.ensure();
    audio.playUndo();
    if (canceled?.fromBoard) {
      selectedId = canceled.piece?.id || null;
      updateHud({ silentRules: true });
      kbFocusLayer.focusBoard();
    } else if (canceled?.piece) {
      selectedId = canceled.piece.id;
      updateHud({ silentRules: true });
      kbFocusLayer.focusPiece(canceled.piece.id);
    }
    return true;
  }
  // 1. 若正在从明信片册回看某章明信片，关闭明信片并回到拾光手册
  if (elWinOverlay.classList.contains("visible") && postcardReadbackChapterIdx !== null) {
    postcardReadbackChapterIdx = null;
    elWinOverlay.classList.remove("visible");
    elWinOverlay.setAttribute("aria-hidden", "true");
    openChapters("postcards");
    return true;
  }
  // 2. 若拾光手册打开中，优先取消待确认恢复预览，再关闭手册
  if (elChaptersOverlay.classList.contains("visible")) {
    if (pendingBackupRestore) {
      clearPendingBackupRestore();
      setBackupStatus("已取消恢复，原有收藏未改动。", "neutral");
      return true;
    }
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
    kbInvalidFlashSec = 0;
    cancelActiveKeyboardCarry();
    persistActiveSnapshot();
    refreshTitleScreenButton();
    syncDailyBadges();
    elTitleOverlay.classList.add("visible");
    return true;
  }
  // 已在开屏封面：交给 Android 系统默认退出
  return false;
}

window.__cozyHandleBack = handleNavigateBack;

// ================= 纯键盘收纳工作台交互接线 =================

function setKeyboardActive(isActive) {
  if (kbState.active === isActive) return;
  kbState.active = isActive;
  elApp.classList.toggle("is-kb-active", isActive);
}

function announceKeyboardStatus(explicitText = null) {
  kbFocusLayer.announceStatus({ level, pieces, kbState, explicitText });
}

function cancelActiveKeyboardCarry({ announce = false } = {}) {
  if (!kbState.carry) return null;
  const canceled = cancelKeyboardCarry(kbState, pieces);
  arrangeTrayPieces();
  updateHud({ silentRules: true });
  if (announce && canceled?.piece) {
    announceKeyboardStatus(`已取消放置「${canceled.piece.name}」。`);
  }
  return canceled;
}

function getPrimaryWorkbenchFocusTarget() {
  return kbFocusLayer.getPrimaryTarget(kbState);
}

function syncKeyboardDom() {
  kbFocusLayer.syncDom({ level, pieces, layout, kbState, selectedId, levelWon });
}

const kbFocusLayer = createKeyboardFocusLayer({
  elKbTrayList,
  elBoardFocus,
  elKbLiveStatus,
  onTrayFocus(piece, btn) {
    if (drag) return;
    if (!lastInputWasKeyboard && !btn.matches(":focus-visible")) return;
    setKeyboardActive(true);
    kbState.zone = "tray";
    kbState.trayPieceId = piece.id;
    if (!kbState.carry) {
      selectedId = piece.id;
    }
    updateHud({ silentRules: true });
    announceKeyboardStatus();
  },
  onTrayActivate(pieceId) {
    pickupTrayPieceWithKeyboard(pieceId);
  },
  onTrayArrow(direction) {
    setKeyboardActive(true);
    const nextPiece = navigateTrayPiece(kbState, {
      pieces,
      direction,
      trayLayout: buildTrayLayoutMap(pieces),
    });
    if (nextPiece) {
      kbFocusLayer.focusPiece(nextPiece.id);
    }
  },
  onBoardFocus(el) {
    if (drag) return;
    if (!lastInputWasKeyboard && !el.matches(":focus-visible")) return;
    setKeyboardActive(true);
    kbState.zone = "board";
    if (!kbState.carry) {
      const hit = getPieceAtBoardCell(pieces, kbState.cursorX, kbState.cursorY);
      if (hit) selectedId = hit.id;
    }
    updateHud({ silentRules: true });
    announceKeyboardStatus();
  },
  onBoardMove(dx, dy) {
    handleBoardCursorMove(dx, dy);
  },
  onBoardActivate() {
    activateBoardCursorWithKeyboard();
  },
  onBoardReturn() {
    returnBoardPieceToTrayWithKeyboard();
  },
});

function pickupTrayPieceWithKeyboard(pieceId) {
  if (levelWon) return;
  setKeyboardActive(true);
  const picked = beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId });
  if (!picked) return;
  selectedId = picked.id;
  pieces = [...pieces.filter((item) => item.id !== picked.id), picked];
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  updateHud({ silentRules: true });
  kbFocusLayer.focusBoard();
  announceKeyboardStatus();
}

function handleBoardCursorMove(dx, dy) {
  if (levelWon) return;
  setKeyboardActive(true);
  const { moved, x, y } = moveKeyboardBoardCursor(kbState, { level, pieces, dx, dy });
  if (moved) {
    haptics.gridTick();
  }
  if (kbState.carry) {
    const carried = pieces.find((item) => item.id === kbState.carry.pieceId);
    if (
      carried &&
      coachHelp?.kind === "drop" &&
      canPlace(carried.id, x, y, rotateCells(carried.cells, carried.rot))
    ) {
      coachHelp = null;
    }
  } else {
    const hit = getPieceAtBoardCell(pieces, x, y);
    selectedId = hit ? hit.id : null;
  }
  updateHud({ silentRules: true });
  announceKeyboardStatus();
}

function activateBoardCursorWithKeyboard() {
  if (levelWon) return;
  setKeyboardActive(true);

  if (kbState.carry) {
    const p = pieces.find((item) => item.id === kbState.carry.pieceId);
    if (!p) {
      kbState.carry = null;
      return;
    }
    const preview = getKeyboardPreview(kbState, { level, pieces });
    if (!preview || preview.mode !== "carry") return;
    const { gx, gy, cells, worldCells, issue } = preview;

    if (!issue) {
      const { fromBoard, origX, origY, origRot } = kbState.carry;
      const targetRot = p.rot;
      kbState.carry = null;

      if (fromBoard && gx === origX && gy === origY && areShapesEquivalent(p.cells, targetRot, origRot)) {
        p.placed = true;
        p.gridX = origX;
        p.gridY = origY;
        p.rot = targetRot;
        selectedId = p.id;
        audio.ensure();
        audio.playPlace(pieces.filter((item) => item.placed).length / pieces.length);
        updateHud();
        announceKeyboardStatus(`「${p.name}」保持在原位。`);
        return;
      }

      if (fromBoard) {
        p.placed = true;
        p.gridX = origX;
        p.gridY = origY;
        p.rot = origRot;
      }
      pushUndo();
      p.placed = true;
      p.gridX = gx;
      p.gridY = gy;
      p.rot = targetRot;
      pieces = [...pieces.filter((item) => item.id !== p.id), p];
      clearMoveHelp();
      if (!fromBoard) advanceTutorialAfterDrop(p);
      moveCount++;
      setStoryText(level.intro);
      hoveredId = null;

      const ratio = pieces.filter((item) => item.placed).length / pieces.length;
      audio.ensure();
      audio.playPlace(ratio);
      haptics.place();
      vfx.onPiecePlaced(p.id, worldCells, layout.boardRect, layout.cellSize, p.accent, ratio);

      const nextTray = resolveNextTrayPiece(kbState, pieces, p.traySlot);
      if (nextTray) {
        kbState.zone = "tray";
        selectedId = nextTray.id;
      } else {
        kbState.zone = "board";
        selectedId = null;
      }
      arrangeTrayPieces();
      updateHud();
      persistActiveSnapshot();
      checkWin();

      if (!levelWon) {
        getPrimaryWorkbenchFocusTarget()?.focus({ preventScroll: true });
        announceKeyboardStatus(
          nextTray
            ? `已放入「${p.name}」，下一件待收纳：「${nextTray.name}」。`
            : `已放入「${p.name}」。`,
        );
      }
      return;
    }

    p.invalidTimer = 0.34;
    kbInvalidFlashSec = 0.4;
    audio.ensure();
    audio.playInvalid();
    haptics.invalid();
    const sz = getShapeSize(cells);
    const centerX = layout.boardRect.x + (gx + sz.w / 2) * layout.cellSize;
    const centerY = layout.boardRect.y + (gy + sz.h / 2) * layout.cellSize;
    vfx.onPieceInvalid(p.id, centerX, centerY);
    explainRejectedDrop(p, issue, { immediate: true });
    updateHud({ silentRules: true });
    announceKeyboardStatus(`无法放置「${p.name}」：${formatPlacementIssueReason(issue)}，请用方向键换个空位。`);
    return;
  }

  const hitPiece = getPieceAtBoardCell(pieces, kbState.cursorX, kbState.cursorY);
  if (hitPiece) {
    beginKeyboardCarryFromBoard(kbState, pieces, hitPiece.id);
    selectedId = hitPiece.id;
    pieces = [...pieces.filter((item) => item.id !== hitPiece.id), hitPiece];
    audio.ensure();
    audio.playPickup();
    haptics.pickup();
    updateHud({ silentRules: true });
    announceKeyboardStatus(`已拿起「${hitPiece.name}」，用方向键移动，Enter 放下，Backspace 放回待收纳区。`);
    return;
  }

  const decor = level.blocked.find((b) => b.x === kbState.cursorX && b.y === kbState.cursorY);
  if (decor) {
    triggerDecorInteract(decor);
    announceKeyboardStatus(`轻轻碰了碰${decor.label || "箱中小装饰"}。`);
    return;
  }

  const selectedUnplaced = selectedId
    ? pieces.find((item) => item.id === selectedId && !item.placed)
    : null;
  if (selectedUnplaced) {
    pickupTrayPieceWithKeyboard(selectedUnplaced.id);
    return;
  }

  const nextTray = resolveNextTrayPiece(kbState, pieces);
  if (nextTray) {
    kbState.zone = "tray";
    selectedId = nextTray.id;
    updateHud({ silentRules: true });
    kbFocusLayer.focusPiece(nextTray.id);
    announceKeyboardStatus();
  }
}

function returnBoardPieceToTrayWithKeyboard() {
  if (levelWon) return;
  setKeyboardActive(true);

  if (kbState.carry) {
    if (!kbState.carry.fromBoard) {
      const canceled = cancelActiveKeyboardCarry();
      if (canceled?.piece) {
        selectedId = canceled.piece.id;
        updateHud({ silentRules: true });
        kbFocusLayer.focusPiece(canceled.piece.id);
        announceKeyboardStatus(`已回到待收纳区：「${canceled.piece.name}」。`);
      }
      return;
    }

    const { pieceId, origX, origY, origRot } = kbState.carry;
    const p = pieces.find((item) => item.id === pieceId);
    kbState.carry = null;
    if (!p) return;
    p.placed = true;
    p.gridX = origX;
    p.gridY = origY;
    p.rot = origRot;
    pushUndo();
    p.placed = false;
    const freedHintSpace = coachHelp?.kind === "move" && coachHelp.pieceIds.includes(p.id);
    clearMoveHelp();
    if (freedHintSpace) {
      coachHelp = { kind: "clue", label: "接着整理", text: "空位让出来了。点「看位置」看看下一件。" };
    }
    moveCount++;
    setStoryText(level.intro);
    audio.ensure();
    audio.playUndo();
    haptics.pickup();
    kbState.zone = "tray";
    kbState.trayPieceId = p.id;
    selectedId = p.id;
    arrangeTrayPieces();
    const { cx, cy } = getPieceVisualCenter(p);
    vfx.onPieceReturned(p.id, cx, cy);
    updateHud();
    persistActiveSnapshot();
    kbFocusLayer.focusPiece(p.id);
    announceKeyboardStatus(`已将「${p.name}」放回待收纳区。`);
    return;
  }

  const hitPiece = getPieceAtBoardCell(pieces, kbState.cursorX, kbState.cursorY);
  if (!hitPiece) return;
  pushUndo();
  hitPiece.placed = false;
  const freedHintSpace = coachHelp?.kind === "move" && coachHelp.pieceIds.includes(hitPiece.id);
  clearMoveHelp();
  if (freedHintSpace) {
    coachHelp = { kind: "clue", label: "接着整理", text: "空位让出来了。点「看位置」看看下一件。" };
  }
  moveCount++;
  setStoryText(level.intro);
  audio.ensure();
  audio.playUndo();
  haptics.pickup();
  selectedId = null;
  arrangeTrayPieces();
  const { cx, cy } = getPieceVisualCenter(hitPiece);
  vfx.onPieceReturned(hitPiece.id, cx, cy);
  updateHud();
  persistActiveSnapshot();
  announceKeyboardStatus(`已将「${hitPiece.name}」放回待收纳区。`);
}

function cyclePieceWithKeyboard(step) {
  if (levelWon) return;
  const next = cycleKeyboardPiece(kbState, { level, pieces, step });
  if (!next) return;
  setKeyboardActive(true);
  selectedId = next.id;
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  updateHud({ silentRules: true });
  if (kbState.carry) {
    kbFocusLayer.focusBoard();
  } else {
    kbFocusLayer.focusPiece(next.id);
  }
  announceKeyboardStatus();
}

// 键盘全局快捷键
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (handleNavigateBack()) e.preventDefault();
    return;
  }
  if (activeScreen !== elApp || elExperienceMenu.open) return;

  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "z" || e.key === "Z")) {
    e.preventDefault();
    doUndo();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === "r" || e.key === "R") {
    const targetId = selectedId || (kbState.active && kbState.zone === "tray" ? kbState.trayPieceId : null);
    if (targetId) {
      selectedId = targetId;
      rotatePiece(targetId);
    }
    return;
  }
  if (e.key === "z" || e.key === "Z") {
    doUndo();
    return;
  }
  if (e.key === "h" || e.key === "H") {
    showHint();
    return;
  }
  if (e.key === "[" || e.key === "]") {
    e.preventDefault();
    cyclePieceWithKeyboard(e.key === "[" ? -1 : 1);
    return;
  }
  if (/^[1-9]$/.test(e.key) && !levelWon) {
    const slotIdx = Number(e.key) - 1;
    const targetPiece = pieces.find((item) => item.traySlot === slotIdx);
    if (!targetPiece) return;
    e.preventDefault();
    if (!targetPiece.placed) {
      pickupTrayPieceWithKeyboard(targetPiece.id);
    } else {
      cancelActiveKeyboardCarry();
      setKeyboardActive(true);
      kbState.zone = "board";
      kbState.cursorX = targetPiece.gridX;
      kbState.cursorY = targetPiece.gridY;
      selectedId = targetPiece.id;
      updateHud({ silentRules: true });
      kbFocusLayer.focusBoard();
      announceKeyboardStatus();
    }
    return;
  }

  const arrowFallback = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }[e.key];
  if (arrowFallback && !levelWon) {
    if (kbState.carry) {
      e.preventDefault();
      kbFocusLayer.focusBoard();
      handleBoardCursorMove(arrowFallback[0], arrowFallback[1]);
    } else if (document.activeElement === document.body || document.activeElement === elApp) {
      e.preventDefault();
      setKeyboardActive(true);
      getPrimaryWorkbenchFocusTarget()?.focus({ preventScroll: true });
    }
  }
});

function doUndo() {
  if (kbState.carry && undoStack.length === 0 && !levelWon) {
    const canceled = cancelActiveKeyboardCarry({ announce: true });
    audio.ensure();
    audio.playUndo();
    if (canceled?.fromBoard) {
      kbFocusLayer.focusBoard();
    } else if (canceled?.piece) {
      kbFocusLayer.focusPiece(canceled.piece.id);
    }
    return;
  }
  if (undoStack.length === 0 || levelWon) return;
  const hadBoardFocus = kbFocusLayer.hasBoardFocus();
  const hadTrayFocus = kbFocusLayer.hasTrayFocus();
  kbState.carry = null;
  const snap = undoStack.pop();
  let restoredToTrayPiece = null;
  let movedOnBoardPiece = null;
  for (const s of snap) {
    const p = pieces.find((item) => item.id === s.id);
    if (p) {
      const wasPlaced = p.placed;
      const changed = p.placed !== s.placed || p.gridX !== s.gridX || p.gridY !== s.gridY || p.rot !== s.rot;
      if (changed) {
        vfx.clearPieceMotion(p.id);
        if (wasPlaced && !s.placed) {
          restoredToTrayPiece = p;
        } else if (s.placed) {
          movedOnBoardPiece = p;
        }
      }
      p.placed = s.placed;
      p.gridX = s.gridX;
      p.gridY = s.gridY;
      p.rot = s.rot;
    }
  }
  audio.ensure();
  audio.playUndo();
  haptics.pickup();
  clearMoveHelp();
  if (tutorial && !pieces.some((p) => p.placed)) tutorial = { phase: "drag", pieceId: "onigiri" };
  setStoryText(level.intro);
  if (kbState.active) {
    if (restoredToTrayPiece) {
      kbState.zone = "tray";
      kbState.trayPieceId = restoredToTrayPiece.id;
      selectedId = restoredToTrayPiece.id;
    } else if (movedOnBoardPiece) {
      kbState.zone = "board";
      kbState.trayPieceId = null;
      kbState.cursorX = movedOnBoardPiece.gridX;
      kbState.cursorY = movedOnBoardPiece.gridY;
      selectedId = movedOnBoardPiece.id;
    } else {
      const nextTray = resolveNextTrayPiece(kbState, pieces);
      if (hadBoardFocus && !nextTray) {
        kbState.zone = "board";
      } else if (nextTray && (hadTrayFocus || hadBoardFocus)) {
        kbState.zone = "tray";
        selectedId = nextTray.id;
      }
    }
  }
  arrangeTrayPieces();
  updateHud();
  persistActiveSnapshot();
  if (kbState.active && (hadBoardFocus || hadTrayFocus)) {
    getPrimaryWorkbenchFocusTarget()?.focus({ preventScroll: true });
  }
  announceKeyboardStatus("已撤销上一步操作。");
  const conflict = pieces.every((p) => p.placed) && findRuleConflict();
  if (conflict) {
    explainRuleConflict(conflict, true);
    updateCoach();
  }
}

// ================= 拾光手册（章节目录 / 时光明信片册 / 拾光小物图鉴） =================

function switchHandbookTab(tabName) {
  activeHandbookTab = tabName;
  for (const btn of elTabBtns) {
    const isAct = btn.dataset.tab === tabName;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-selected", isAct ? "true" : "false");
    btn.tabIndex = isAct ? 0 : -1;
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
  elTabPanels[tabName].scrollTop = 0;
}

function updateCollectionProgress(count, total, label) {
  elChaptersProgress.textContent = label;
  elCollectionProgress.max = total;
  elCollectionProgress.value = count;
}

function enterStoryChapter(index) {
  elTitleOverlay.classList.remove("visible");
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
  loadLevel(index);
}

function syncChapterDailyStatus(todayKey) {
  const doneCount = getCompletedStoryCount();
  const noHintCount = LEVELS.filter((lvl) => progress.stats[lvl.id]?.noHint).length;
  const streak = computeDailyStreak(progress.daily, todayKey);
  const streakText = streak > 0 ? ` · 连续打卡 ${streak} 天` : "";
  const hintText = noHintCount > 0 ? ` · 零提示 ${noHintCount} 章` : "";
  updateCollectionProgress(doneCount, LEVELS.length, `已完成 ${doneCount} / ${LEVELS.length} 章${hintText}${streakText}`);

  if (!dailyChallengeCard) return;
  const todayEntry = progress.daily[todayKey];
  const dailyDetail = Number.isInteger(todayEntry?.bestMoves)
    ? `今日已完成（最佳 ${todayEntry.bestMoves} 步）`
    : "今日已完成收纳";
  dailyChallengeCard.innerHTML = `
    <div class="chapter-ico">📅</div>
    <div class="chapter-meta">
      <strong>每日一箱 · ${todayKey}</strong>
      <span>${todayEntry ? dailyDetail : "全球同题 · 北京时间每日 0 点更新"}</span>
    </div>
    <span class="chapter-badge visible${todayEntry && todayEntry.noHint ? " gold" : ""}">${
      todayEntry ? (todayEntry.noHint ? "⭐ 已打卡" : "✓ 已打卡") : "今日挑战"
    }</span>
  `;
}

function renderChaptersTab() {
  // 顶部每日一箱 & 随心禅模式入口卡
  if (elSpecialModesRow) {
    elSpecialModesRow.innerHTML = "";

    dailyChallengeCard = document.createElement("button");
    dailyChallengeCard.className = "special-mode-card";
    dailyChallengeCard.addEventListener("click", () => {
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

    elSpecialModesRow.appendChild(dailyChallengeCard);
    elSpecialModesRow.appendChild(randCard);
  }
  syncChapterDailyStatus(getTodayDateKey());

  renderGroupedChapters(elChaptersGrid, {
    completed: progress.completed,
    stats: progress.stats,
    activeLevelId: level.isGenerated ? null : level.id,
    onSelect(chapter) {
      audio.ensure();
      audio.playPickup();
      haptics.pickup();
      enterStoryChapter(LEVELS.indexOf(chapter));
    },
  });
}

function readStoryPostcard(chapter) {
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  postcardReadbackChapterIdx = LEVELS.indexOf(chapter);
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
  const chapterStats = progress.stats[chapter.id];
  const badgeText = chapterStats?.noHint ? " · ⭐ 零提示印章" : "";
  const bestText = chapterStats?.bestMoves ? `最佳记录：${chapterStats.bestMoves} 步` : "已完成收纳";
  populatePostcardModal(chapter, {
    statsText: `${chapter.chapter}纪念 · ${bestText}${badgeText}`,
    stampText: "时光珍藏",
    ghostText: "← 返回明信片册",
    primaryText: "重温这一章 →",
  });
}

function renderPostcardsTab() {
  const doneCount = getCompletedStoryCount();
  updateCollectionProgress(doneCount, LEVELS.length, `已收藏 ${doneCount} / ${LEVELS.length} 张明信片`);
  elEmptyPostcards.classList.toggle("hidden", doneCount > 0);
  renderGroupedPostcards(elPostcardsGrid, {
    completed: progress.completed,
    stats: progress.stats,
    onRead: readStoryPostcard,
  });
}

function renderCompendiumTab() {
  let totalItems = 0;
  let unlockedItems = 0;
  elCompendiumGrid.innerHTML = "";
  elCompendiumPending.innerHTML = "";

  LEVELS.forEach((lvl, index) => {
    totalItems += lvl.pieces.length;
    if (!progress.completed[lvl.id]) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "compendium-chapter";
      link.innerHTML = `<span>${lvl.title}</span><small>${lvl.pieces.length} 件 <span aria-hidden="true">›</span></small>`;
      link.addEventListener("click", () => {
        audio.ensure();
        audio.playPickup();
        haptics.pickup();
        enterStoryChapter(index);
      });
      elCompendiumPending.appendChild(link);
      return;
    }
    unlockedItems += lvl.pieces.length;
    for (const p of lvl.pieces) {
      const card = document.createElement("div");
      card.className = "compendium-item";

      const thumbWrap = document.createElement("div");
      thumbWrap.className = "compendium-thumb";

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

      const info = document.createElement("div");
      info.className = "compendium-info";
      const note = KIND_NOTES[p.kind] || "妥帖安放于时光里的小小心爱之物。";
      info.innerHTML = `
          <strong>${p.name}</strong>
          <span class="compendium-src">${lvl.chapter} · 占 ${p.cells.length} 格</span>
          <span class="compendium-note">${note}</span>
      `;

      card.appendChild(thumbWrap);
      card.appendChild(info);
      elCompendiumGrid.appendChild(card);
    }
  });

  elEmptyCompendium.classList.toggle("hidden", unlockedItems > 0);
  elCompendiumPendingTitle.classList.toggle("hidden", unlockedItems === totalItems);
  updateCollectionProgress(unlockedItems, totalItems, `已收集 ${unlockedItems} / ${totalItems} 件小物`);
}

function setBackupStatus(text, tone = "neutral") {
  elBackupStatus.textContent = text;
  elBackupStatus.dataset.tone = tone;
}

function setBackupButtonsDisabled(disabled) {
  backupBusy = disabled;
  btnBackupExport.disabled = disabled;
  btnBackupImport.disabled = disabled;
  btnBackupCurrentFirst.disabled = disabled;
  btnBackupCancel.disabled = disabled;
  btnBackupApply.disabled = disabled;
}

function clearPendingBackupRestore() {
  const shouldRestoreFocus = elBackupConfirm.contains(document.activeElement);
  pendingBackupRestore = null;
  elBackupConfirm.classList.add("hidden");
  if (shouldRestoreFocus && elChaptersOverlay.classList.contains("visible")) {
    btnBackupImport.focus({ preventScroll: true });
  }
}

function formatBackupSummaryLine(summary) {
  const parts = [
    `章节 ${summary.completedCount} / ${summary.totalLevels}`,
    `明信片 ${summary.postcardCount} 张`,
  ];
  if (summary.completedThemePuzzles > 0) {
    parts.push(`主题拼图 ${summary.completedThemePuzzles} 幅`);
  }
  if (summary.noHintCount > 0) {
    parts.push(`零提示 ${summary.noHintCount} 章`);
  }
  parts.push(`打卡 ${summary.dailyCount} 天`);
  parts.push(`随心箱 ${summary.randomCleared} 只`);
  return parts.join(" · ");
}

function renderBackupConfirm(validated) {
  const { summary } = validated;
  const currentSummary = summarizeCollectionProgress(progress, {
    levels: LEVELS,
    levelGroups: LEVEL_GROUPS,
  });

  elBackupConfirmTitle.textContent = "确认恢复收藏";
  elBackupConfirmTime.textContent = summary.exportedAtLabel ? `备份于 ${summary.exportedAtLabel}` : "";
  elBackupConfirmSummary.textContent = `将恢复：${formatBackupSummaryLine(summary)}`;

  const notes = [
    currentSummary.hasAnyProgress
      ? "确认后将替换本机现有收藏（音频偏好与未完成棋盘不受影响）。"
      : "本机暂无收藏记录，确认后将写入以上内容（音频偏好与未完成棋盘不受影响）。",
  ];
  if (summary.unknownLevelCount > 0) {
    notes.push(`已忽略 ${summary.unknownLevelCount} 个当前版本未收录的章节。`);
  }
  elBackupConfirmNote.textContent = notes.join(" ");
  btnBackupCurrentFirst.classList.toggle("hidden", !currentSummary.hasAnyProgress);
  elBackupConfirm.classList.remove("hidden");
}

async function handleExportBackup({ fromConfirm = false } = {}) {
  if (backupBusy) return;
  audio.ensure();
  const fileName = formatBackupFileName(getTodayDateKey());
  const content = serializeCollectionBackup(progress, { levels: LEVELS });

  setBackupButtonsDisabled(true);
  const result = await exportBackupFile({ fileName, content });
  setBackupButtonsDisabled(false);

  if (result.status === "exported") {
    audio.playPickup();
    haptics.pickup();
    setBackupStatus(
      fromConfirm ? "已备份当前收藏，可放心确认恢复。" : `已导出备份：${fileName}`,
      "ok",
    );
    return;
  }
  if (result.status === "shared") {
    audio.playPickup();
    haptics.pickup();
    setBackupStatus(
      fromConfirm ? "已打开分享面板，保存后再点击确认恢复。" : "已打开分享面板，请保存备份文件。",
      "ok",
    );
    return;
  }
  if (result.status === "cancelled") {
    setBackupStatus("已取消备份导出。", "neutral");
    return;
  }
  audio.playInvalid();
  haptics.invalid();
  setBackupStatus(result.error || "备份导出失败，请重试。", "warn");
}

function handleBackupContentPicked({ content, fileName = "" }) {
  const validated = parseAndValidateBackup(content, {
    levels: LEVELS,
    levelGroups: LEVEL_GROUPS,
  });
  if (!validated.ok) {
    clearPendingBackupRestore();
    audio.playInvalid();
    haptics.invalid();
    setBackupStatus(validated.error, "warn");
    return;
  }

  pendingBackupRestore = validated;
  renderBackupConfirm(validated);
  audio.playPickup();
  haptics.pickup();
  setBackupStatus(
    fileName ? `已读取 ${fileName}，请核对后确认恢复。` : "备份校验通过，请核对后确认恢复。",
    "ok",
  );
}

async function handleImportBackupClick() {
  if (backupBusy) return;
  audio.ensure();
  if (isNativeAndroidBackupAvailable()) {
    setBackupButtonsDisabled(true);
    const result = await pickNativeBackupFile();
    setBackupButtonsDisabled(false);
    if (result.status === "cancelled") {
      setBackupStatus("已取消选择备份文件。", "neutral");
      return;
    }
    if (result.status === "error") {
      audio.playInvalid();
      haptics.invalid();
      setBackupStatus(result.error || "读取备份文件失败，请重试。", "warn");
      return;
    }
    handleBackupContentPicked(result);
    return;
  }
  inputBackupFile.value = "";
  inputBackupFile.click();
}

function handleApplyBackupRestore() {
  if (!pendingBackupRestore || backupBusy) return;
  const { restoredData } = pendingBackupRestore;
  progress = applyBackupToProgress(progress, restoredData, { levels: LEVELS });
  saveProgress(progress);
  clearPendingBackupRestore();

  if (tutorial && (progress.firstBoxGuideDone || progress.completed[level.id])) {
    tutorial = null;
    updateCoach();
  }

  // 停留在封面且没有未完成棋盘时，同步预载章节至恢复后的下一章。
  const currentSnapshot = createLevelSnapshot({ level, pieces, moveCount, hintsUsed });
  if (
    elTitleOverlay.classList.contains("visible") &&
    !loadSnapshot() &&
    !hasSnapshotProgress(currentSnapshot, level)
  ) {
    const targetIdx = progress.lastLevelId
      ? Math.max(0, LEVELS.findIndex((lvl) => lvl.id === progress.lastLevelId))
      : 0;
    loadLevel(targetIdx, { animateTransition: false, rememberStoryProgress: false });
  }

  refreshTitleScreenButton();
  syncDailyBadges();
  switchHandbookTab(activeHandbookTab);
  audio.playWin();
  haptics.win();
  setBackupStatus("收藏已恢复完成（音频偏好与未完成棋盘未受影响）。", "ok");
}

function openChapters(initialTab = activeHandbookTab) {
  elExperienceMenu.open = false;
  cancelActiveKeyboardCarry();
  clearPendingBackupRestore();
  if (!backupBusy) {
    setBackupStatus("仅备份收藏进度，保存在本地文件", "neutral");
  }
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

elTabBtns[0].parentElement.addEventListener("keydown", (event) => {
  const index = elTabBtns.indexOf(document.activeElement);
  if (index < 0) return;
  const nextIndex = {
    ArrowLeft: (index - 1 + elTabBtns.length) % elTabBtns.length,
    ArrowRight: (index + 1) % elTabBtns.length,
    Home: 0,
    End: elTabBtns.length - 1,
  }[event.key];
  if (nextIndex === undefined) return;
  event.preventDefault();
  const next = elTabBtns[nextIndex];
  switchHandbookTab(next.dataset.tab);
  next.focus();
});

for (const button of document.querySelectorAll("[data-browse-chapters]")) {
  button.addEventListener("click", () => {
    switchHandbookTab("chapters");
    elTabBtns[0].focus();
  });
}

function refreshTitleScreenButton() {
  const saved = loadSnapshot();
  if (saved) {
    elStartLabel.textContent = formatSnapshotLabel(saved.snapshot, saved.level);
    btnRestartSnapshot.classList.remove("hidden");
    return;
  }
  btnRestartSnapshot.classList.add("hidden");
  const savedIdx = progress.lastLevelId
    ? Math.max(0, LEVELS.findIndex((l) => l.id === progress.lastLevelId))
    : 0;
  if (savedIdx > 0) {
    elStartLabel.textContent = `继续 ${LEVELS[savedIdx].chapter} · ${LEVELS[savedIdx].title}`;
  } else {
    elStartLabel.textContent = "打开第一只箱子";
  }
}

// 按钮事件绑定
elBrandHome.addEventListener("click", () => {
  clearWinTimers();
  cancelActiveKeyboardCarry();
  persistActiveSnapshot();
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
  const saved = loadSnapshot();
  if (saved) {
    const alreadyLoaded =
      !levelWon &&
      isRuntimeMatchingSnapshot(saved.snapshot, {
        level,
        pieces,
        moveCount,
        hintsUsed,
      });
    if (!alreadyLoaded) {
      syncLevelIndexForSnapshot(saved);
      applyLevelObject(saved.level, {
        animateTransition: false,
        rememberStoryProgress: false,
        snapshot: saved.snapshot,
      });
    }
    elTitleOverlay.classList.remove("visible");
    return;
  }
  if (level.isGenerated) {
    const savedIdx = progress.lastLevelId
      ? Math.max(0, LEVELS.findIndex((l) => l.id === progress.lastLevelId))
      : 0;
    loadLevel(savedIdx);
  }
  elTitleOverlay.classList.remove("visible");
});

btnRestartSnapshot.addEventListener("click", () => {
  audio.ensure();
  audio.playUndo();
  haptics.pickup();
  const saved = loadSnapshot();
  clearSnapshot();
  if (saved) {
    syncLevelIndexForSnapshot(saved);
    applyLevelObject(saved.level, {
      animateTransition: true,
      rememberStoryProgress: !saved.level.isGenerated,
    });
  } else {
    applyLevelObject(level, { animateTransition: true, rememberStoryProgress: false });
  }
  refreshTitleScreenButton();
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
  clearPendingBackupRestore();
  elChaptersOverlay.classList.remove("visible");
  elChaptersOverlay.setAttribute("aria-hidden", "true");
});

btnBackupExport.addEventListener("click", () => {
  void handleExportBackup();
});

btnBackupCurrentFirst.addEventListener("click", () => {
  void handleExportBackup({ fromConfirm: true });
});

btnBackupImport.addEventListener("click", () => {
  void handleImportBackupClick();
});

inputBackupFile.addEventListener("change", async () => {
  if (backupBusy) return;
  const file = inputBackupFile.files?.[0];
  inputBackupFile.value = "";
  if (!file) return;
  setBackupButtonsDisabled(true);
  const result = await readWebBackupFile(file);
  setBackupButtonsDisabled(false);
  if (result.status === "cancelled") {
    return;
  }
  if (result.status === "error") {
    audio.playInvalid();
    haptics.invalid();
    setBackupStatus(result.error || "读取备份文件失败，请重试。", "warn");
    return;
  }
  handleBackupContentPicked(result);
});

btnBackupCancel.addEventListener("click", () => {
  audio.ensure();
  audio.playPickup();
  clearPendingBackupRestore();
  setBackupStatus("已取消恢复，原有收藏未改动。", "neutral");
});

btnBackupApply.addEventListener("click", () => {
  audio.ensure();
  handleApplyBackupRestore();
});

document.addEventListener("pointerdown", (event) => {
  if (elExperienceMenu.open && !elExperienceMenu.contains(event.target)) elExperienceMenu.open = false;
});

btnBgm.addEventListener("click", () => {
  const on = audio.toggleBgm();
  progress.bgmEnabled = on;
  saveProgress(progress);
  syncExperienceSettings();
  haptics.pickup();
});

btnSound.addEventListener("click", () => {
  const muted = audio.toggleMute();
  progress.muted = muted;
  saveProgress(progress);
  syncExperienceSettings();
});

btnHaptics.addEventListener("click", () => {
  haptics.setEnabled(!haptics.enabled);
  progress.hapticsEnabled = haptics.enabled;
  saveProgress(progress);
  syncExperienceSettings();
});

btnReduceMotion.addEventListener("click", () => {
  progress.reduceMotion = !progress.reduceMotion;
  vfx.reduceMotion = progress.reduceMotion;
  saveProgress(progress);
  syncMotionSetting();
});

function bindDockAction(button, activate) {
  let start = null;
  button.addEventListener("touchstart", (event) => {
    start = event.touches.length === 1 ? event.changedTouches[0] : null;
  }, { passive: true });
  button.addEventListener("touchcancel", () => { start = null; });
  button.addEventListener("touchend", (event) => {
    const from = start;
    start = null;
    const end = event.changedTouches[0];
    if (!from || !end || event.touches.length || from.identifier !== end.identifier || button.disabled) return;
    if (Math.hypot(end.clientX - from.clientX, end.clientY - from.clientY) > 12) return;
    if (!button.contains(document.elementFromPoint(end.clientX, end.clientY))) return;
    // A fresh toolbar tap may follow a drag whose touch sequence suppressed the synthesized click.
    event.preventDefault();
    activate();
  }, { passive: false });
  button.addEventListener("click", activate);
}

bindDockAction(btnRotate, () => {
  if (selectedId) rotatePiece(selectedId);
});
bindDockAction(btnUndo, doUndo);
bindDockAction(btnHint, showHint);
bindDockAction(btnCoachDismiss, () => {
  if (tutorial) finishTutorial();
  else coachHelp = null;
  updateCoach();
  if (!coachDisplay) getPrimaryWorkbenchFocusTarget()?.focus({ preventScroll: true });
});
btnReset.addEventListener("click", () => {
  audio.playUndo();
  haptics.pickup();
  clearActiveSnapshot();
  applyLevelObject(level, { animateTransition: false, rememberStoryProgress: false });
});
btnNewRandom.addEventListener("click", () => {
  audio.ensure();
  audio.playPickup();
  haptics.pickup();
  startRandomMode();
});

btnWinCollection.addEventListener("click", () => {
  elWinOverlay.classList.remove("visible");
  elWinOverlay.setAttribute("aria-hidden", "true");
  openChapters("postcards");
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
  clearActiveSnapshot();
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
  const stage = canvas.parentElement;
  viewW = stage.clientWidth;
  viewH = stage.clientHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = viewW * dpr;
  canvas.height = viewH * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  computeLayout();
  vfx.resize(viewW, viewH, dpr);
}
new ResizeObserver(resizeCanvas).observe(canvas.parentElement);

function drawWorkbenchPanel(panel, title, detail, isTray = false) {
  const { x, y, w, h } = panel;
  const header = layout.trayRect.y - layout.trayPanel.y;
  const textY = y + header / 2 + 1;
  ctx.save();
  roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, 16);
  ctx.fillStyle = isTray ? "rgba(255, 252, 239, 0.84)" : "rgba(255, 239, 200, 0.69)";
  ctx.strokeStyle = isTray ? "#dcbe94" : "#d4aa73";
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#563a27";
  ctx.font = '700 13px "Noto Sans SC", "Microsoft YaHei", sans-serif';
  ctx.textBaseline = "middle";
  ctx.fillText(title, x + 13, textY);
  ctx.font = '500 11px "Noto Sans SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = "#6f5341";
  ctx.textAlign = "right";
  ctx.fillText(detail, x + w - 13, textY, w - 95);
  ctx.restore();
}

function drawCoachCells(cells, outline, fill) {
  if (!cells?.length) return;
  const { boardRect: board, cellSize } = layout;
  ctx.save();
  ctx.strokeStyle = outline;
  ctx.fillStyle = fill;
  ctx.lineWidth = 2.3;
  ctx.setLineDash([5, 4]);
  for (const [x, y] of cells) {
    roundRectPath(ctx, board.x + x * cellSize + 4, board.y + y * cellSize + 4, cellSize - 8, cellSize - 8, 9);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// 主渲染循环
let lastTs = performance.now();
function render(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  time += dt;
  if (kbInvalidFlashSec > 0) {
    kbInvalidFlashSec = Math.max(0, kbInvalidFlashSec - dt);
  }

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

  const kbPreview = !drag ? getKeyboardPreview(kbState, { level, pieces }) : null;
  const activePieceId = drag?.pieceId || hoveredId || selectedId;
  const activePiece = pieces.find((p) => p.id === activePieceId);
  const { boxDetail, trayDetail } = getWorkbenchHeaderDetails({
    level,
    pieces,
    placedCount: lastPlacedCount,
    kbState,
    kbPreview,
    activePiece,
    levelWon,
  });
  drawWorkbenchPanel(layout.boxPanel, "收纳盘", boxDetail);
  drawWorkbenchPanel(layout.trayPanel, "待收纳", trayDetail, true);
  drawTrayFocusGuides(ctx, { pieces, kbState, drag, levelWon });

  // 更新障碍互动弹跳与过关盖箱进度
  for (const k of Object.keys(decorPulse)) {
    if (decorPulse[k] > 0) {
      decorPulse[k] = Math.max(0, decorPulse[k] - dt * 1.8);
    }
  }
  if (levelWon && winAnim < 1) {
    winAnim = vfx.reducedMotion ? 1 : Math.min(1, winAnim + dt * 1.18);
  }

  // 4. 收纳箱底光晕与手绘箱体
  vfx.drawBoardUnderlay(ctx, layout.boardRect, layout.cellSize, time);
  drawStorageBox(ctx, level, layout.boardRect, layout.cellSize, vfx.reducedMotion ? 0 : time, decorPulse, !levelWon);

  // 5. 保留轮廓，方便触屏玩家看清形状再操作。
  drawCoachCells(coachDisplay?.targetCells, "#56733e", "rgba(156, 186, 104, 0.36)");
  drawCoachCells(coachDisplay?.placement?.worldCells, "#a16b27", "rgba(244, 199, 93, 0.45)");
  if (kbPreview?.mode === "carry") {
    drawKeyboardTargetCells(ctx, {
      kbPreview,
      boardRect: layout.boardRect,
      cellSize: layout.cellSize,
      invalidFlashSec: kbInvalidFlashSec,
      levelWon,
    });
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
        ctx.fillStyle = ok ? "rgba(107, 146, 94, 0.46)" : "rgba(206, 108, 86, 0.27)";
        ctx.strokeStyle = ok ? "#50704a" : "#a55442";
        ctx.lineWidth = 2;
        if (!ok) ctx.setLineDash([4, 4]);
        for (const [cx, cy] of cells) {
          const rx = br.x + (gx + cx) * layout.cellSize + 3;
          const ry = br.y + (gy + cy) * layout.cellSize + 3;
          roundRectPath(ctx, rx, ry, layout.cellSize - 6, layout.cellSize - 6, 9);
          ctx.fill();
          ctx.stroke();
        }
        ctx.setLineDash([]);
        const [leadX, leadY] = cells[0];
        const markX = br.x + (gx + leadX) * layout.cellSize + 9;
        const markY = br.y + (gy + leadY) * layout.cellSize + 10;
        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.fillText(ok ? "✓" : "×", markX, markY + 5);
        ctx.restore();
      }
    }
  }

  // 7. 绘制所有非拖拽中物件（叠加 VFX 弹性缩放与旋转插值变换）
  const isTrayFocusMode = kbState.active && !kbState.carry && kbState.zone === "tray";
  for (const p of pieces) {
    if (drag && drag.pieceId === p.id && drag.moved) continue;
    if (p.invalidTimer > 0) p.invalidTimer = Math.max(0, p.invalidTimer - dt);
    const isCarriedByKb = kbState.carry?.pieceId === p.id && !drag;
    if (isCarriedByKb && kbState.carry.fromBoard) continue;
    const { x, y, s } = getPieceRenderParams(p);
    const cells = rotateCells(p.cells, p.rot);
    const tf = vfx.getPieceTransform(p.id);
    const isInspectHit = kbPreview?.mode === "inspect" && kbPreview.hitPiece?.id === p.id;
    const isTrayFocused = isTrayFocusMode && kbState.trayPieceId === p.id && !p.placed;
    drawPiece(ctx, p, cells, x, y, s, {
      ...tf,
      selected: selectedId === p.id || isInspectHit,
      hintGlow: coachDisplay?.pieceIds?.includes(p.id),
      invalid: p.invalidTimer > 0,
      scale: 1,
      alpha: isCarriedByKb ? 0.3 : 1,
      lifted: (hoveredId === p.id && !drag) || isTrayFocused || isInspectHit,
    });
  }

  if (kbPreview?.mode === "inspect") {
    drawKeyboardTargetCells(ctx, {
      kbPreview,
      boardRect: layout.boardRect,
      cellSize: layout.cellSize,
      invalidFlashSec: kbInvalidFlashSec,
      levelWon,
    });
  }
  drawCoachCells(coachDisplay?.markedCells, "#a6542d", "rgba(255, 195, 111, 0.19)");

  // 8. 过关盖箱系丝带动画（置于顶层特效之前，让箱盖金光扫过盖面！）
  if (levelWon && winAnim > 0) {
    drawClosingRibbon(ctx, level, layout.boardRect, layout.cellSize, winAnim);
  }

  // 9. 棋盘顶层特效（落格波纹、规则金线、2.5D 彩带雨、盖箱流光与关卡切换转场）
  vfx.drawBoardOverlay(ctx, layout.boardRect, layout.cellSize, time);

  if (kbPreview?.mode === "carry") {
    drawKeyboardCarriedPiece(ctx, {
      kbPreview,
      boardRect: layout.boardRect,
      cellSize: layout.cellSize,
      invalidFlashSec: kbInvalidFlashSec,
      pieceTransform: vfx.getPieceTransform(kbPreview.piece.id),
      reducedMotion: vfx.reducedMotion,
      levelWon,
    });
  }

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
      });
    }
  }

  requestAnimationFrame(render);
}

// 启动并恢复未完成快照或上次游玩章节
const initialSnapshot = loadSnapshot();
const startIdx = progress.lastLevelId
  ? Math.max(0, LEVELS.findIndex((l) => l.id === progress.lastLevelId))
  : 0;
refreshTitleScreenButton();
refreshDailyChallenge();
resizeCanvas();
if (initialSnapshot) {
  syncLevelIndexForSnapshot(initialSnapshot);
  applyLevelObject(initialSnapshot.level, {
    animateTransition: false,
    rememberStoryProgress: false,
    snapshot: initialSnapshot.snapshot,
  });
} else {
  loadLevel(startIdx, { animateTransition: false });
}
requestAnimationFrame(render);
void showAndroidUpdate();
