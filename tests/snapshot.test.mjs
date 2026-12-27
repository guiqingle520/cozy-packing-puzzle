import assert from "node:assert/strict";
import test from "node:test";

import { generateCozyLevel } from "../src/daily.js";
import { getInitialPieceRotation, LEVELS } from "../src/levels.js";
import {
  applySnapshotToPieces,
  createLevelSnapshot,
  formatSnapshotLabel,
  hasSnapshotProgress,
  isSameSnapshotTarget,
  parseAndValidateSnapshot,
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
