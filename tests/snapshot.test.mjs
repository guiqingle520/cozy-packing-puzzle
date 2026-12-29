import assert from "node:assert/strict";
import test from "node:test";

import { generateCozyLevel } from "../src/daily.js";
import { getInitialPieceRotation, LEVELS } from "../src/levels.js";
import {
  applySnapshotToPieces,
  createLevelSnapshot,
  formatSnapshotLabel,
  hasSnapshotProgress,
  isRuntimeMatchingSnapshot,
  isSameSnapshotTarget,
  isSnapshotForDaily,
  isSnapshotForLevel,
  parseAndValidateSnapshot,
  resolveDailyEntry,
  SNAPSHOT_VERSION,
} from "../src/snapshot.js";

function cloneRuntimePieces(level, { firstBoxGuide = false } = {}) {
  return level.pieces.map((piece, i) => {
    const baseRot = getInitialPieceRotation(piece, { firstBoxGuide });
    return {
      ...piece,
      baseRot,
      rot: baseRot,
      placed: false,
      gridX: 0,
      gridY: 0,
      traySlot: i,
    };
  });
}

const context = { levels: LEVELS, generateLevel: generateCozyLevel };

test("snapshot: 重开时只匹配当前箱子的断点，每日箱断点可跨模式恢复", () => {
  const dailyLevel = generateCozyLevel({ mode: "daily", dateKey: "2026-12-27" });
  const randomLevel = generateCozyLevel({ mode: "random", seed: 42 });
  const pieces = cloneRuntimePieces(dailyLevel);
  const [first, second] = pieces;
  first.placed = true;
  first.gridX = first.solution.x;
  first.gridY = first.solution.y;
  first.rot = first.solution.rot;
  second.rot = (second.baseRot + 1) % 4;

  const snapshot = createLevelSnapshot({ level: dailyLevel, pieces, moveCount: 2, hintsUsed: 1 });
  const restored = parseAndValidateSnapshot(JSON.stringify(snapshot), context);
  assert.ok(restored);
  assert.equal(isSnapshotForLevel(restored.snapshot, randomLevel), false);
  assert.equal(isSnapshotForLevel(restored.snapshot, dailyLevel), true);
  assert.match(formatSnapshotLabel(restored.snapshot, restored.level), /^继续整理 · 每日/);
  const restoredPieces = cloneRuntimePieces(restored.level);
  applySnapshotToPieces(restoredPieces, restored.snapshot);
  assert.deepEqual(restoredPieces, pieces);
  assert.equal(restored.snapshot.moveCount, 2);
  assert.equal(restored.snapshot.hintsUsed, 1);
});

test("snapshot: 剧情关卡序列化与恢复保留位置、朝向、步数和提示次数", () => {
  const level = LEVELS[0];
  const pieces = cloneRuntimePieces(level);
  const first = pieces[0];
  const second = pieces[1];

  // 将第一件放入参考解位置，第二件在托盘旋转一次
  first.placed = true;
  first.gridX = first.solution.x;
  first.gridY = first.solution.y;
  first.rot = first.solution.rot;
  second.rot = ((second.initRot || 0) + 1) % 4;

  const snap = createLevelSnapshot({
    level,
    pieces,
    moveCount: 3,
    hintsUsed: 1,
    savedAt: 1700000000000,
  });
  assert.equal(snap.version, SNAPSHOT_VERSION);
  assert.equal(snap.mode, "story");
  assert.equal(snap.levelId, level.id);
  assert.equal(hasSnapshotProgress(snap, level), true);

  const restored = parseAndValidateSnapshot(JSON.stringify(snap), context);
  assert.ok(restored);
  assert.equal(restored.level.id, level.id);
  assert.equal(restored.snapshot.moveCount, 3);
  assert.equal(restored.snapshot.hintsUsed, 1);

  const freshPieces = cloneRuntimePieces(restored.level);
  applySnapshotToPieces(freshPieces, restored.snapshot);
  assert.equal(freshPieces[0].placed, true);
  assert.equal(freshPieces[0].gridX, first.solution.x);
  assert.equal(freshPieces[0].gridY, first.solution.y);
  assert.equal(freshPieces[0].rot, first.solution.rot);
  assert.equal(freshPieces[1].placed, false);
  assert.equal(freshPieces[1].rot, second.rot);
  assert.equal(formatSnapshotLabel(restored.snapshot, restored.level), `继续整理 · ${level.chapter} ${level.title}`);
});

test("snapshot: 每日关卡跨日保留原开局日期", () => {
  const openingDate = "2026-12-27";
  const dailyLevel = generateCozyLevel({ mode: "daily", dateKey: openingDate });
  const pieces = cloneRuntimePieces(dailyLevel);
  pieces[0].placed = true;
  pieces[0].gridX = pieces[0].solution.x;
  pieces[0].gridY = pieces[0].solution.y;
  pieces[0].rot = pieces[0].solution.rot;

  const snap = createLevelSnapshot({ level: dailyLevel, pieces, moveCount: 1, hintsUsed: 0 });
  assert.equal(snap.mode, "daily");
  assert.equal(snap.dateKey, openingDate);

  const restored = parseAndValidateSnapshot(JSON.stringify(snap), context);
  assert.ok(restored);
  assert.equal(restored.level.dateKey, openingDate);
  assert.equal(restored.level.id, `daily-${openingDate}`);
  assert.equal(formatSnapshotLabel(restored.snapshot, restored.level), `继续整理 · 每日 ${openingDate}`);

  // 新的每日入口生成次日新题
  const nextDayLevel = generateCozyLevel({ mode: "daily", dateKey: "2026-12-28" });
  assert.notEqual(nextDayLevel.id, restored.level.id);
});

test("snapshot: 随心随机箱通过固定种子恢复同一题", () => {
  const seed = 12345678;
  const randomLevel = generateCozyLevel({ mode: "random", seed });
  assert.equal(randomLevel.seed, seed);
  assert.equal(randomLevel.dateKey, null);

  const pieces = cloneRuntimePieces(randomLevel);
  pieces[0].rot = ((pieces[0].initRot || 0) + 2) % 4;
  const snap = createLevelSnapshot({ level: randomLevel, pieces, moveCount: 2, hintsUsed: 1 });
  assert.equal(snap.mode, "random");
  assert.equal(snap.seed, seed);

  const restored = parseAndValidateSnapshot(JSON.stringify(snap), context);
  assert.ok(restored);
  assert.equal(restored.level.id, randomLevel.id);
  assert.deepEqual(restored.level.pieces, randomLevel.pieces);
});

test("snapshot: 无操作时不视为有效断点续玩进度", () => {
  const level = LEVELS[0];
  const pieces = cloneRuntimePieces(level);
  const snap = createLevelSnapshot({ level, pieces, moveCount: 0, hintsUsed: 0 });
  assert.equal(hasSnapshotProgress(snap, level), false);
});

test("snapshot: 首关引导的初始朝向不视为玩家操作，真实旋转/放置/提示可保存并恢复", () => {
  const level = LEVELS[0];
  const tutorialPieces = cloneRuntimePieces(level, { firstBoxGuide: true });
  const onigiri = tutorialPieces.find((piece) => piece.id === "onigiri");
  const tamago = tutorialPieces.find((piece) => piece.id === "tamago");

  // 确认首关引导确实覆盖了 initRot
  assert.notEqual(onigiri.rot, onigiri.initRot);
  assert.notEqual(tamago.rot, tamago.initRot);

  // 未操作时不应生成续玩进度
  const untouchedSnap = createLevelSnapshot({
    level,
    pieces: tutorialPieces,
    moveCount: 0,
    hintsUsed: 0,
  });
  assert.equal(hasSnapshotProgress(untouchedSnap, level), false);

  // 兼容旧版无 baseRot 字段的误存档：按首关引导初始朝向校验时也应判定为无进度
  const legacyZeroProgressSnap = {
    ...untouchedSnap,
    pieces: untouchedSnap.pieces.map((piece) => {
      const legacyPiece = { ...piece };
      delete legacyPiece.baseRot;
      return legacyPiece;
    }),
  };
  assert.equal(
    hasSnapshotProgress(legacyZeroProgressSnap, level, {
      resolveInitialRot: (piece) => getInitialPieceRotation(piece, { firstBoxGuide: true }),
    }),
    false,
  );

  // 真实旋转：即使旋转后恰好与静态 initRot 相同，也应识别为有效进度并在恢复后保持基准
  onigiri.rot = onigiri.initRot;
  tamago.rot = tamago.initRot;
  const rotatedSnap = createLevelSnapshot({
    level,
    pieces: tutorialPieces,
    moveCount: 0,
    hintsUsed: 0,
  });
  assert.equal(hasSnapshotProgress(rotatedSnap, level), true);

  const restored = parseAndValidateSnapshot(JSON.stringify(rotatedSnap), context);
  assert.ok(restored);
  const reloadedPieces = cloneRuntimePieces(restored.level, { firstBoxGuide: false });
  applySnapshotToPieces(reloadedPieces, restored.snapshot);
  const snapAfterReload = createLevelSnapshot({
    level: restored.level,
    pieces: reloadedPieces,
    moveCount: restored.snapshot.moveCount,
    hintsUsed: restored.snapshot.hintsUsed,
  });
  assert.equal(hasSnapshotProgress(snapAfterReload, restored.level), true);

  // 旋转回首关引导初始朝向后，无步数与提示时不再视为有效进度
  for (const piece of reloadedPieces) {
    piece.rot = piece.baseRot;
  }
  const revertedSnap = createLevelSnapshot({
    level: restored.level,
    pieces: reloadedPieces,
    moveCount: 0,
    hintsUsed: 0,
  });
  assert.equal(hasSnapshotProgress(revertedSnap, restored.level), false);

  // 仅使用提示或摆放物件同样视为有效进度
  const hintSnap = createLevelSnapshot({
    level,
    pieces: cloneRuntimePieces(level, { firstBoxGuide: true }),
    moveCount: 0,
    hintsUsed: 1,
  });
  assert.equal(hasSnapshotProgress(hintSnap, level), true);

  const placedPieces = cloneRuntimePieces(level, { firstBoxGuide: true });
  placedPieces[0].placed = true;
  placedPieces[0].gridX = placedPieces[0].solution.x;
  placedPieces[0].gridY = placedPieces[0].solution.y;
  const placedSnap = createLevelSnapshot({
    level,
    pieces: placedPieces,
    moveCount: 1,
    hintsUsed: 0,
  });
  assert.equal(hasSnapshotProgress(placedSnap, level), true);
});

test("snapshot: isSameSnapshotTarget 准确区分不同模式与关卡", () => {
  const story1 = { mode: "story", levelId: 1 };
  const story2 = { mode: "story", levelId: 2 };
  const dailyA = { mode: "daily", dateKey: "2026-12-27" };
  const dailyB = { mode: "daily", dateKey: "2026-12-28" };
  const randomA = { mode: "random", seed: 42 };
  const randomB = { mode: "random", seed: 99 };

  assert.equal(isSameSnapshotTarget(story1, { ...story1 }), true);
  assert.equal(isSameSnapshotTarget(story1, story2), false);
  assert.equal(isSameSnapshotTarget(dailyA, { ...dailyA }), true);
  assert.equal(isSameSnapshotTarget(dailyA, dailyB), false);
  assert.equal(isSameSnapshotTarget(randomA, { ...randomA }), true);
  assert.equal(isSameSnapshotTarget(randomA, randomB), false);
  assert.equal(isSameSnapshotTarget(story1, dailyA), false);
});

test("snapshot: 损坏数据、版本不匹配、形状变更、越界和重叠均安全回退为 null", () => {
  const level = LEVELS[0];
  const pieces = cloneRuntimePieces(level);
  const valid = createLevelSnapshot({ level, pieces, moveCount: 1, hintsUsed: 0 });

  assert.equal(parseAndValidateSnapshot("{bad json", context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, version: 999 }, context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, mode: "unknown" }, context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, levelId: 99999 }, context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, moveCount: -1 }, context), null);

  // 形状签名或基准朝向非法
  const changedShape = {
    ...valid,
    pieces: valid.pieces.map((p, i) => (i === 0 ? { ...p, cellsSignature: "0,0|1,0" } : p)),
  };
  assert.equal(parseAndValidateSnapshot(changedShape, context), null);

  const invalidBaseRot = {
    ...valid,
    pieces: valid.pieces.map((p, i) => (i === 0 ? { ...p, baseRot: 4 } : p)),
  };
  assert.equal(parseAndValidateSnapshot(invalidBaseRot, context), null);

  // 物件数量或 ID 不匹配
  assert.equal(parseAndValidateSnapshot({ ...valid, pieces: valid.pieces.slice(1) }, context), null);

  // 越界摆放
  const outOfBounds = {
    ...valid,
    pieces: valid.pieces.map((p, i) => (i === 0 ? { ...p, placed: true, gridX: 99, gridY: 0 } : p)),
  };
  assert.equal(parseAndValidateSnapshot(outOfBounds, context), null);

  // 两个物件重叠在同一参考解位置
  const overlapping = {
    ...valid,
    pieces: valid.pieces.map((p, i) =>
      i < 2
        ? { ...p, placed: true, gridX: level.pieces[0].solution.x, gridY: level.pieces[0].solution.y, rot: level.pieces[0].solution.rot }
        : p,
    ),
  };
  assert.equal(parseAndValidateSnapshot(overlapping, context), null);
});

test("snapshot: 再次进入同日每日一箱保留棋盘与提示次数，并可累积提示", () => {
  const todayKey = "2026-12-27";
  const dailyLevel = generateCozyLevel({ mode: "daily", dateKey: todayKey });
  const pieces = cloneRuntimePieces(dailyLevel);
  pieces[0].placed = true;
  pieces[0].gridX = pieces[0].solution.x;
  pieces[0].gridY = pieces[0].solution.y;
  pieces[0].rot = pieces[0].solution.rot;
  pieces[1].rot = ((pieces[1].initRot || 0) + 1) % 4;

  // 1. 首次进入每日一箱并点击一次提示后保存快照
  const savedSnapshot = createLevelSnapshot({
    level: dailyLevel,
    pieces,
    moveCount: 1,
    hintsUsed: 1,
  });
  const saved = parseAndValidateSnapshot(JSON.stringify(savedSnapshot), context);
  assert.ok(saved);
  assert.equal(isSnapshotForDaily(saved.snapshot, todayKey), true);
  assert.equal(isSnapshotForDaily(saved.snapshot, "2026-12-28"), false);

  // 2a. 从封面再次点同一天的「今日一箱」，内存仍停留在同日棋盘（即使绘制顺序变化）应直接沿用
  const reorderedPieces = [...pieces.slice(1), pieces[0]];
  const keepEntry = resolveDailyEntry({
    todayKey,
    saved,
    currentLevel: dailyLevel,
    currentPieces: reorderedPieces,
    moveCount: 1,
    hintsUsed: 1,
    levelWon: false,
    generateLevel: generateCozyLevel,
  });
  assert.equal(keepEntry.action, "keep");
  assert.equal(keepEntry.snapshot.hintsUsed, 1);

  // 2b. 从其他关卡或刷新后进入同日「每日一箱」，应从快照恢复位置、朝向、步数与提示次数
  const restoreEntry = resolveDailyEntry({
    todayKey,
    saved,
    currentLevel: LEVELS[0],
    currentPieces: cloneRuntimePieces(LEVELS[0]),
    moveCount: 0,
    hintsUsed: 0,
    levelWon: false,
    generateLevel: generateCozyLevel,
  });
  assert.equal(restoreEntry.action, "restore");
  assert.equal(restoreEntry.snapshot.moveCount, 1);
  assert.equal(restoreEntry.snapshot.hintsUsed, 1);

  const restoredPieces = cloneRuntimePieces(restoreEntry.level);
  applySnapshotToPieces(restoredPieces, restoreEntry.snapshot);
  assert.equal(restoredPieces[0].placed, true);
  assert.equal(restoredPieces[0].gridX, pieces[0].solution.x);
  assert.equal(restoredPieces[0].gridY, pieces[0].solution.y);
  assert.equal(restoredPieces[0].rot, pieces[0].solution.rot);
  assert.equal(restoredPieces[1].placed, false);
  assert.equal(restoredPieces[1].rot, pieces[1].rot);

  // 3. 返回封面后继续整理再点一次提示，保存的提示次数应累加为 2
  const secondSnapshot = createLevelSnapshot({
    level: restoreEntry.level,
    pieces: restoredPieces,
    moveCount: restoreEntry.snapshot.moveCount,
    hintsUsed: restoreEntry.snapshot.hintsUsed + 1,
  });
  assert.equal(secondSnapshot.hintsUsed, 2);
  assert.equal(
    isRuntimeMatchingSnapshot(secondSnapshot, {
      level: restoreEntry.level,
      pieces: restoredPieces,
      moveCount: 1,
      hintsUsed: 2,
    }),
    true,
  );
  // 内存若为空白棋盘，即使关卡 ID 相同也必须判定为与快照不一致
  assert.equal(
    isRuntimeMatchingSnapshot(saved.snapshot, {
      level: dailyLevel,
      pieces: cloneRuntimePieces(dailyLevel),
      moveCount: 0,
      hintsUsed: 0,
    }),
    false,
  );
});

test("snapshot: 重来清空快照、通关后重玩或跨日进入每日一箱时开启新棋盘", () => {
  const yesterdayKey = "2026-12-26";
  const todayKey = "2026-12-27";
  const yesterdayLevel = generateCozyLevel({ mode: "daily", dateKey: yesterdayKey });
  const yesterdayPieces = cloneRuntimePieces(yesterdayLevel);
  const yesterdaySaved = parseAndValidateSnapshot(
    JSON.stringify(
      createLevelSnapshot({
        level: yesterdayLevel,
        pieces: yesterdayPieces,
        moveCount: 0,
        hintsUsed: 1,
      }),
    ),
    context,
  );
  assert.ok(yesterdaySaved);

  // 跨日后点「今日一箱」不应复用昨日快照
  const crossDayEntry = resolveDailyEntry({
    todayKey,
    saved: yesterdaySaved,
    currentLevel: yesterdayLevel,
    currentPieces: yesterdayPieces,
    moveCount: 0,
    hintsUsed: 1,
    levelWon: false,
    generateLevel: generateCozyLevel,
  });
  assert.equal(crossDayEntry.action, "fresh");
  assert.equal(crossDayEntry.level.dateKey, todayKey);
  assert.equal(crossDayEntry.snapshot, null);

  // 主动点击「重来」清除快照且棋盘回到空白后，再次进入同日每日一箱得到空白棋盘
  const todayLevel = generateCozyLevel({ mode: "daily", dateKey: todayKey });
  const afterResetEntry = resolveDailyEntry({
    todayKey,
    saved: null,
    currentLevel: todayLevel,
    currentPieces: cloneRuntimePieces(todayLevel),
    moveCount: 0,
    hintsUsed: 0,
    levelWon: false,
    generateLevel: generateCozyLevel,
  });
  assert.equal(afterResetEntry.action, "fresh");
  assert.equal(afterResetEntry.level.dateKey, todayKey);

  // 当天每日箱已通关后再次点入口，应开启可重玩的新棋盘
  const afterWinEntry = resolveDailyEntry({
    todayKey,
    saved: null,
    currentLevel: todayLevel,
    currentPieces: cloneRuntimePieces(todayLevel),
    moveCount: 4,
    hintsUsed: 0,
    levelWon: true,
    generateLevel: generateCozyLevel,
  });
  assert.equal(afterWinEntry.action, "fresh");
  assert.equal(afterWinEntry.level.dateKey, todayKey);
});

test("snapshot: 存储受限时保留内存中的同日进度，且 isSnapshotForDaily 校验非法输入", () => {
  const todayKey = "2026-12-27";
  const todayLevel = generateCozyLevel({ mode: "daily", dateKey: todayKey });
  const pieces = cloneRuntimePieces(todayLevel);
  pieces[0].placed = true;
  pieces[0].gridX = pieces[0].solution.x;
  pieces[0].gridY = pieces[0].solution.y;
  pieces[0].rot = pieces[0].solution.rot;

  // 存储不可用（saved: null）但内存中同日每日箱已有进度，应沿用当前棋盘与计数
  const fallbackKeep = resolveDailyEntry({
    todayKey,
    saved: null,
    currentLevel: todayLevel,
    currentPieces: pieces,
    moveCount: 2,
    hintsUsed: 1,
    levelWon: false,
    generateLevel: generateCozyLevel,
  });
  assert.equal(fallbackKeep.action, "keep");
  assert.equal(fallbackKeep.level, todayLevel);
  assert.equal(fallbackKeep.snapshot.moveCount, 2);
  assert.equal(fallbackKeep.snapshot.hintsUsed, 1);

  // isSnapshotForDaily 面对空值、非字符串日期或非 daily 模式应安全返回 false
  const storySnap = createLevelSnapshot({
    level: LEVELS[0],
    pieces: cloneRuntimePieces(LEVELS[0]),
    moveCount: 1,
    hintsUsed: 0,
  });
  assert.equal(isSnapshotForDaily(null, todayKey), false);
  assert.equal(isSnapshotForDaily(undefined, todayKey), false);
  assert.equal(isSnapshotForDaily({ mode: "daily", dateKey: todayKey }, null), false);
  assert.equal(isSnapshotForDaily({ mode: "daily", dateKey: todayKey }, 20261227), false);
  assert.equal(isSnapshotForDaily(storySnap, todayKey), false);
});
