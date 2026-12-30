import assert from "node:assert/strict";
import test from "node:test";

import { getExperiencePreferences } from "../src/experience-preferences.js";
import { haptics } from "../src/haptics.js";
import { loadProgress, saveProgress, STORAGE_KEY } from "../src/progress.js";
import { CozyVfx } from "../src/vfx.js";

test("设备设置沿用旧存档的声音选项，并独立保存四个开关", () => {
  const preferences = {
    muted: true,
    bgmEnabled: false,
    hapticsEnabled: false,
    reduceMotion: true,
  };
  const stored = new Map();
  const storage = {
    getItem: (key) => stored.get(key),
    setItem: (key, value) => stored.set(key, value),
  };

  assert.deepEqual(getExperiencePreferences(loadProgress(storage)), {
    muted: false,
    bgmEnabled: true,
    hapticsEnabled: true,
    reduceMotion: false,
  });

  storage.setItem(STORAGE_KEY, JSON.stringify({ muted: true, completed: { 1: true } }));
  const legacy = loadProgress(storage);
  assert.deepEqual(getExperiencePreferences(legacy), {
    muted: true,
    bgmEnabled: true,
    hapticsEnabled: true,
    reduceMotion: false,
  });

  const updated = { ...legacy, ...preferences };
  for (const [key, value] of Object.entries(preferences)) {
    const next = { ...updated, [key]: !value };
    saveProgress(next, storage);
    assert.deepEqual(loadProgress(storage), next);
  }
});

test("关闭震动时取消当前震动并阻止所有反馈，重新开启后恢复", (context) => {
  const calls = [];
  context.mock.getter(globalThis, "navigator", () => ({ vibrate: (pattern) => calls.push(pattern) }));
  context.after(() => haptics.setEnabled(true));
  const playFeedback = () => {
    haptics.pickup();
    haptics.gridTick();
    haptics.rotate();
    haptics.place();
    haptics.invalid();
    haptics.decor(true);
    haptics.win();
  };

  haptics.win();
  haptics.setEnabled(false);
  haptics.setEnabled(false);
  playFeedback();
  assert.deepEqual(calls, [[18, 45, 28, 55, 36], 0]);

  haptics.setEnabled(true);
  playFeedback();
  assert.deepEqual(calls.slice(2), [9, 5, 11, 16, [18, 34, 18], [12, 26, 22], [18, 45, 28, 55, 36]]);
});

test("设备不支持震动时可以切换开关", (context) => {
  context.mock.getter(globalThis, "navigator", () => undefined);
  haptics.setEnabled(false);
  haptics.pickup();
  haptics.setEnabled(true);
  haptics.pickup();
});

test("应用与系统任一要求减少动效时，天气静止且过关彩带停用", () => {
  const vfx = new CozyVfx();
  vfx.motion = { matches: false };
  assert.equal(vfx.reducedMotion, false);
  vfx.reduceMotion = true;
  assert.equal(vfx.reducedMotion, true);
  vfx.motion.matches = true;
  vfx.reduceMotion = false;
  assert.equal(vfx.reducedMotion, true);

  const positions = vfx.ambient.map(({ x, y }) => [x, y]);
  vfx.onLevelWin({ x: 0, y: 0, w: 100, h: 100 });
  for (let step = 0; step < 10; step++) vfx.update(0.1);
  assert.deepEqual(vfx.ambient.map(({ x, y }) => [x, y]), positions);
  assert.equal(vfx.particles.length, 0);
  vfx.motion.matches = false;
  vfx.update(0.1);
  assert.notDeepEqual(vfx.ambient.map(({ x, y }) => [x, y]), positions);
  assert.equal(vfx.particles.length, 0);
});
