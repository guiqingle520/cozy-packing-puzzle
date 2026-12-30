import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  applyBackupToProgress,
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  createCollectionBackup,
  formatBackupFileName,
  formatExportedAtLabel,
  isValidCalendarDateKey,
  MAX_BACKUP_BYTES,
  parseAndValidateBackup,
  serializeCollectionBackup,
  summarizeCollectionProgress,
} from "../src/backup.js";
import {
  exportBackupFile,
  isNativeAndroidBackupAvailable,
  pickNativeBackupFile,
  readWebBackupFile,
} from "../src/backup-io.js";
import { computeDailyStreak, generateCozyLevel } from "../src/daily.js";
import { LEVEL_GROUPS, LEVELS } from "../src/levels.js";
import { createLevelSnapshot, parseAndValidateSnapshot } from "../src/snapshot.js";

const context = { levels: LEVELS, levelGroups: LEVEL_GROUPS };

function createBlankProgress(overrides = {}) {
  return {
    completed: {},
    stats: {},
    daily: {},
    randomCleared: 0,
    lastLevelId: null,
    firstBoxGuideDone: false,
    muted: false,
    bgmEnabled: true,
    ...overrides,
  };
}

test("backup: 导出并在空白存档恢复，收藏、明信片拼图、最佳成绩与打卡一致", () => {
  const sourceProgress = createBlankProgress({
    completed: { 1: true, 17: true, 20: true, 21: true, 22: true },
    stats: {
      1: { bestMoves: 5, noHint: true },
      17: { bestMoves: 9, noHint: false },
      20: { bestMoves: 8, noHint: true },
      21: { bestMoves: 10, noHint: true },
      22: { bestMoves: 11, noHint: false },
    },
    daily: {
      "2026-12-27": { done: true, bestMoves: 7, noHint: true },
      "2026-12-28": { done: true, bestMoves: 6, noHint: false },
    },
    randomCleared: 4,
    lastLevelId: 2,
    firstBoxGuideDone: true,
    muted: true,
    bgmEnabled: false,
    hapticsEnabled: true,
    reduceMotion: false,
  });

  const exportedAt = "2026-12-28T06:30:00.000Z";
  const raw = serializeCollectionBackup(sourceProgress, { levels: LEVELS, exportedAt });
  const parsedRaw = JSON.parse(raw);

  assert.deepEqual(Object.keys(parsedRaw).sort(), ["data", "exportedAt", "format", "schemaVersion"]);
  assert.deepEqual(Object.keys(parsedRaw.data).sort(), ["completed", "daily", "randomCleared", "stats"]);
  assert.equal(parsedRaw.format, BACKUP_FORMAT);
  assert.equal(parsedRaw.schemaVersion, BACKUP_SCHEMA_VERSION);
  assert.equal("muted" in parsedRaw.data, false);
  assert.equal("bgmEnabled" in parsedRaw.data, false);

  const validated = parseAndValidateBackup(raw, context);
  assert.equal(validated.ok, true);
  assert.equal(validated.summary.completedCount, 5);
  assert.equal(validated.summary.postcardCount, 5);
  assert.equal(validated.summary.completedThemePuzzles, 1);
  assert.equal(validated.summary.noHintCount, 3);
  assert.equal(validated.summary.dailyCount, 2);
  assert.equal(validated.summary.dailyNoHintCount, 1);
  assert.equal(validated.summary.randomCleared, 4);
  assert.equal(validated.summary.unknownLevelCount, 0);
  assert.equal(validated.summary.exportedAtLabel, "2026-12-28 14:30");

  const blankTarget = createBlankProgress({
    muted: false, bgmEnabled: true, hapticsEnabled: false, reduceMotion: true,
  });
  const restored = applyBackupToProgress(blankTarget, validated.restoredData, { levels: LEVELS });

  assert.deepEqual(restored.completed, { 1: true, 17: true, 20: true, 21: true, 22: true });
  assert.deepEqual(restored.stats, sourceProgress.stats);
  assert.deepEqual(restored.daily, sourceProgress.daily);
  assert.equal(restored.randomCleared, 4);
  assert.equal(restored.firstBoxGuideDone, true);
  assert.equal(restored.lastLevelId, 2);
  assert.equal(computeDailyStreak(restored.daily, "2026-12-28"), 2);
  // 设备本地体验偏好不被备份覆盖
  assert.equal(restored.muted, false);
  assert.equal(restored.bgmEnabled, true);
  assert.equal(restored.hapticsEnabled, false);
  assert.equal(restored.reduceMotion, true);
});

test("backup: 旧版备份迁移保留已知收藏且不解锁新关卡，未知未来章节被过滤", () => {
  const legacyLevels = LEVELS.slice(0, 2);
  const legacyProgress = createBlankProgress({
    completed: { 1: true },
    stats: { 1: { bestMoves: 4, noHint: true } },
    daily: { "2024-02-29": { done: true, bestMoves: 8, noHint: true } },
    randomCleared: 1,
  });

  const legacyRaw = serializeCollectionBackup(legacyProgress, {
    levels: legacyLevels,
    exportedAt: "2026-12-01T00:00:00Z",
  });
  const migrated = parseAndValidateBackup(legacyRaw, context);
  assert.equal(migrated.ok, true);
  assert.equal(migrated.summary.completedCount, 1);
  assert.equal(migrated.summary.totalLevels, LEVELS.length);
  assert.equal(migrated.summary.completedThemePuzzles, 0);
  assert.equal(migrated.summary.unknownLevelCount, 0);

  const restored = applyBackupToProgress(createBlankProgress(), migrated.restoredData, { levels: LEVELS });
  assert.deepEqual(restored.completed, { 1: true });
  assert.equal(restored.completed[17], undefined);
  assert.equal(restored.completed[LEVELS[LEVELS.length - 1].id], undefined);
  assert.equal(restored.lastLevelId, 2);

  // 包含未来版本关卡 ID 的备份导入旧版时过滤未知章节
  const futureBackup = createCollectionBackup(
    createBlankProgress({
      completed: { 1: true, 999: true },
      stats: { 1: { bestMoves: 5, noHint: false }, 999: { bestMoves: 7, noHint: true } },
    }),
    { levels: [{ id: 1, pieces: [] }, { id: 999, pieces: [] }], exportedAt: "2027-01-01T00:00:00Z" },
  );
  const filtered = parseAndValidateBackup(JSON.stringify(futureBackup), context);
  assert.equal(filtered.ok, true);
  assert.equal(filtered.summary.completedCount, 1);
  assert.equal(filtered.summary.unknownLevelCount, 1);
  assert.deepEqual(filtered.restoredData.completed, { 1: true });
  assert.equal(filtered.restoredData.stats[999], undefined);
});

test("backup: 全部通关时 lastLevelId 指向最后一章，空备份为 null 且兼容 UTF-8 BOM", () => {
  const allCompleted = {};
  for (const level of LEVELS) {
    allCompleted[level.id] = true;
  }
  const allBackupRaw = `\uFEFF${serializeCollectionBackup(
    createBlankProgress({ completed: allCompleted }),
    { levels: LEVELS, exportedAt: "2026-12-28T01:02:03Z" },
  )}`;
  const allValidated = parseAndValidateBackup(allBackupRaw, context);
  assert.equal(allValidated.ok, true);
  const allRestored = applyBackupToProgress(createBlankProgress(), allValidated.restoredData, { levels: LEVELS });
  assert.equal(allRestored.lastLevelId, LEVELS[LEVELS.length - 1].id);

  const emptyRaw = serializeCollectionBackup(createBlankProgress(), {
    levels: LEVELS,
    exportedAt: "2026-12-28T01:02:03Z",
  });
  const emptyValidated = parseAndValidateBackup(emptyRaw, context);
  assert.equal(emptyValidated.ok, true);
  assert.equal(emptyValidated.summary.hasAnyProgress, false);
  const emptyRestored = applyBackupToProgress(
    createBlankProgress({ muted: true, bgmEnabled: false }),
    emptyValidated.restoredData,
    { levels: LEVELS },
  );
  assert.equal(emptyRestored.lastLevelId, null);
  assert.equal(emptyRestored.muted, true);
  assert.equal(emptyRestored.bgmEnabled, false);
});

test("backup: 无效 JSON、未知版本、越界值、非法日期、多余字段与超限文本均被拒绝", () => {
  const valid = createCollectionBackup(
    createBlankProgress({
      completed: { 1: true },
      stats: { 1: { bestMoves: 5, noHint: true } },
      daily: { "2026-12-28": { done: true, bestMoves: 6, noHint: false } },
      randomCleared: 2,
    }),
    { levels: LEVELS, exportedAt: "2026-12-28T08:00:00Z" },
  );
  const snapshotBefore = JSON.stringify(valid);

  const invalidInputs = [
    null,
    "{broken json",
    "[]",
    JSON.stringify({ ...valid, format: "other-game" }),
    JSON.stringify({ ...valid, schemaVersion: 2 }),
    JSON.stringify({ ...valid, schemaVersion: "1" }),
    JSON.stringify({ ...valid, extra: true }),
    JSON.stringify({ ...valid, exportedAt: "not-a-date" }),
    JSON.stringify({ ...valid, exportedAt: "2026-02-29T00:00:00Z" }),
    JSON.stringify({ ...valid, data: { ...valid.data, extra: 1 } }),
    JSON.stringify({ ...valid, data: { ...valid.data, completed: { 0: true } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, completed: { 1: "yes" } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, stats: { 1: { bestMoves: 0, noHint: true } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, stats: { 1: { bestMoves: 100000 } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, stats: { 1: { bestMoves: 5, extra: 1 } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, daily: { "2026-02-29": { done: true } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, daily: { "2026-04-31": { done: true } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, daily: { "1999-01-01": { done: true } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, daily: { "2026-12-28": { done: false } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, daily: { "2026-12-28": { done: true, extra: 1 } } } }),
    JSON.stringify({ ...valid, data: { ...valid.data, randomCleared: -1 } }),
    JSON.stringify({ ...valid, data: { ...valid.data, randomCleared: 1000001 } }),
    `{"format":"${BACKUP_FORMAT}","schemaVersion":1,"exportedAt":"2026-12-28T00:00:00Z","data":{"completed":{},"stats":{},"daily":{},"randomCleared":0},"__proto__":{}}`,
    " ".repeat(MAX_BACKUP_BYTES + 1),
  ];

  for (const raw of invalidInputs) {
    const result = parseAndValidateBackup(raw, context);
    assert.equal(result.ok, false, `预期拒绝输入: ${String(raw).slice(0, 80)}`);
    assert.ok(result.error.length > 0);
  }

  assert.equal(JSON.stringify(valid), snapshotBefore);
});

test("backup: 替换恢复不修改原输入对象且与断点快照相互独立", () => {
  const level = LEVELS[0];
  const pieces = level.pieces.map((p, i) => ({
    ...p,
    rot: p.initRot || 0,
    placed: i === 0,
    gridX: i === 0 ? p.solution.x : 0,
    gridY: i === 0 ? p.solution.y : 0,
  }));
  const snapshotJson = JSON.stringify(
    createLevelSnapshot({ level, pieces, moveCount: 1, hintsUsed: 0 }),
  );
  const current = createBlankProgress({
    completed: { 2: true },
    stats: { 2: { bestMoves: 12, noHint: false } },
    daily: { "2026-12-20": { done: true, bestMoves: 10, noHint: false } },
    randomCleared: 7,
    muted: true,
    bgmEnabled: false,
  });
  const currentCopy = structuredClone(current);

  const incomingRaw = serializeCollectionBackup(
    createBlankProgress({
      completed: { 1: true },
      stats: { 1: { bestMoves: 5, noHint: true } },
    }),
    { levels: LEVELS, exportedAt: "2026-12-28T08:00:00Z" },
  );
  const validated = parseAndValidateBackup(incomingRaw, context);
  assert.equal(validated.ok, true);

  const replaced = applyBackupToProgress(current, validated.restoredData, { levels: LEVELS });
  assert.deepEqual(current, currentCopy);
  assert.deepEqual(replaced.completed, { 1: true });
  assert.equal(replaced.completed[2], undefined);
  assert.equal(replaced.randomCleared, 0);
  assert.equal(replaced.muted, true);
  assert.equal(replaced.bgmEnabled, false);

  const snapshotAfter = parseAndValidateSnapshot(snapshotJson, {
    levels: LEVELS,
    generateLevel: generateCozyLevel,
  });
  assert.ok(snapshotAfter);
  assert.equal(snapshotAfter.level.id, level.id);
});

test("backup: 辅助函数日期校验、文件名与统计摘要正确", () => {
  assert.equal(isValidCalendarDateKey("2024-02-29"), true);
  assert.equal(isValidCalendarDateKey("2026-02-29"), false);
  assert.equal(isValidCalendarDateKey("2026-13-01"), false);
  assert.equal(formatBackupFileName("2026-12-28"), "cozy-pack-backup-2026-12-28.json");
  assert.equal(formatBackupFileName("bad"), "cozy-pack-backup-collection.json");
  assert.equal(formatExportedAtLabel("2026-12-28T16:15:00Z"), "2026-12-29 00:15");
  assert.equal(formatExportedAtLabel("invalid"), "");

  const summary = summarizeCollectionProgress(
    { completed: { 1: true, 999: true }, stats: { 1: { noHint: true } }, daily: {}, randomCleared: 0 },
    context,
  );
  assert.equal(summary.completedCount, 1);
  assert.equal(summary.unlockedItemsCount, LEVELS[0].pieces.length);
  assert.equal(summary.hasAnyProgress, true);
});

test("backup-io: Web 与 Android 双向互通导出导入及取消/超限处理", async () => {
  const payload = serializeCollectionBackup(
    createBlankProgress({ completed: { 1: true }, stats: { 1: { bestMoves: 5, noHint: true } } }),
    { levels: LEVELS, exportedAt: "2026-12-28T08:00:00Z" },
  );

  // 1. Web 导出 -> Android 导入
  let clickedLink = null;
  let revokedUrl = null;
  const mockWebWin = {
    URL: {
      createObjectURL: () => "blob:mock-backup",
      revokeObjectURL: (url) => { revokedUrl = url; },
    },
    setTimeout: (fn) => { fn(); },
  };
  const mockWebDoc = {
    body: { appendChild: () => {} },
    createElement: () => {
      clickedLink = {
        style: {},
        click() { this.clicked = true; },
        remove() { this.removed = true; },
      };
      return clickedLink;
    },
  };
  const webExport = await exportBackupFile(
    { fileName: "cozy-pack-backup-2026-12-28.json", content: payload },
    { win: mockWebWin, doc: mockWebDoc },
  );
  assert.deepEqual(webExport, { status: "exported" });
  assert.equal(clickedLink.download, "cozy-pack-backup-2026-12-28.json");
  assert.equal(clickedLink.clicked, true);
  assert.equal(clickedLink.removed, true);
  assert.equal(revokedUrl, "blob:mock-backup");

  assert.equal(isNativeAndroidBackupAvailable(mockWebWin), false);

  const mockAndroidWin = {
    Capacitor: {
      getPlatform: () => "android",
      Plugins: {
        CozyBackup: {
          exportBackup: async ({ fileName, content }) => {
            assert.equal(fileName, "cozy-pack-backup-2026-12-28.json");
            assert.equal(content, payload);
            return { status: "exported" };
          },
          pickBackup: async () => ({
            status: "picked",
            fileName: "cozy-pack-backup-2026-12-28.json",
            content: payload,
          }),
        },
      },
    },
  };
  assert.equal(isNativeAndroidBackupAvailable(mockAndroidWin), true);
  const androidPick = await pickNativeBackupFile({ win: mockAndroidWin });
  assert.equal(androidPick.status, "picked");
  assert.equal(parseAndValidateBackup(androidPick.content, context).ok, true);

  // 2. Android 导出（含 shared / cancelled）-> Web 文件读取（含取消 / 超体积）
  const androidExport = await exportBackupFile(
    { fileName: "cozy-pack-backup-2026-12-28.json", content: payload },
    { win: mockAndroidWin },
  );
  assert.deepEqual(androidExport, { status: "exported" });

  mockAndroidWin.Capacitor.Plugins.CozyBackup.exportBackup = async () => ({ status: "shared" });
  assert.deepEqual(
    await exportBackupFile({ fileName: "a.json", content: payload }, { win: mockAndroidWin }),
    { status: "shared" },
  );

  mockAndroidWin.Capacitor.Plugins.CozyBackup.pickBackup = async () => ({ status: "cancelled" });
  assert.deepEqual(await pickNativeBackupFile({ win: mockAndroidWin }), { status: "cancelled" });

  mockAndroidWin.Capacitor.Plugins.CozyBackup.pickBackup = async () => {
    throw new Error("boom");
  };
  assert.equal((await pickNativeBackupFile({ win: mockAndroidWin })).status, "error");

  assert.deepEqual(await readWebBackupFile(null), { status: "cancelled" });
  assert.equal(
    (await readWebBackupFile({ size: MAX_BACKUP_BYTES + 1, name: "big.json", text: async () => "" })).status,
    "error",
  );
  const webRead = await readWebBackupFile({
    size: payload.length,
    name: "cozy-pack-backup-2026-12-28.json",
    text: async () => payload,
  });
  assert.equal(webRead.status, "picked");
  assert.equal(parseAndValidateBackup(webRead.content, context).ok, true);
});

test("static: backup.js 保持纯逻辑边界且 Android 插件与混淆规则配置正确", () => {
  const backupSrc = fs.readFileSync("src/backup.js", "utf8");
  const mainJava = fs.readFileSync("android/app/src/main/java/com/cozypack/game/MainActivity.java", "utf8");
  const proguard = fs.readFileSync("android/app/proguard-rules.pro", "utf8");
  const manifest = fs.readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");

  assert.doesNotMatch(
    backupSrc,
    /\b(window|document|localStorage|sessionStorage|AudioContext|webkitAudioContext)\b/,
  );
  assert.ok(mainJava.includes("registerPlugin(CozyBackupPlugin.class);"));
  assert.ok(proguard.includes("@com.getcapacitor.annotation.ActivityCallback"));
  assert.ok(proguard.includes("@com.getcapacitor.annotation.CapacitorPlugin"));
  assert.doesNotMatch(
    manifest,
    /(READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE)/,
  );
});
