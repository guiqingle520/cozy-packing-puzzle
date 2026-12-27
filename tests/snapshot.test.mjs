import assert from "node:assert/strict";
import test from "node:test";

import { generateCozyLevel } from "../src/daily.js";
import { LEVELS } from "../src/levels.js";
import {
  applySnapshotToPieces,
  createLevelSnapshot,
  formatSnapshotLabel,
  hasSnapshotProgress,
  parseAndValidateSnapshot,
  SNAPSHOT_VERSION,
} from "../src/snapshot.js";

function cloneRuntimePieces(level) {
  return level.pieces.map((piece, i) => ({
    ...piece,
    rot: piece.initRot || 0,
    placed: false,
    gridX: 0,
    gridY: 0,
    traySlot: i,
  }));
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

test("snapshot: 损坏数据、版本不匹配、形状变更、越界和重叠均安全回退为 null", () => {
  const level = LEVELS[0];
  const pieces = cloneRuntimePieces(level);
  const valid = createLevelSnapshot({ level, pieces, moveCount: 1, hintsUsed: 0 });

  assert.equal(parseAndValidateSnapshot("{bad json", context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, version: 999 }, context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, mode: "unknown" }, context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, levelId: 99999 }, context), null);
  assert.equal(parseAndValidateSnapshot({ ...valid, moveCount: -1 }, context), null);

  // 形状签名不匹配
  const changedShape = {
    ...valid,
    pieces: valid.pieces.map((p, i) => (i === 0 ? { ...p, cellsSignature: "0,0|1,0" } : p)),
  };
  assert.equal(parseAndValidateSnapshot(changedShape, context), null);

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
