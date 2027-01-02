import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { getThemePostcardProgress, LEVEL_GROUPS, LEVELS } from "../src/levels.js";
import {
  areCellsAdjacent,
  areShapesEquivalent,
  canonicalizeCells,
  getShapeSize,
  rotateCells,
} from "../src/geometry.js";
import {
  computeDailyStreak,
  formatShortDate,
  generateCozyLevel,
  getTodayDateKey,
  millisecondsUntilDailyReset,
} from "../src/daily.js";

function validateBoardLevel(lvl) {
  const blocked = new Set(lvl.blocked.map((b) => `${b.x},${b.y}`));
  const used = new Map();
  const worldMap = new Map();
  const seenIds = new Set();

  for (const p of lvl.pieces) {
    assert.ok(!seenIds.has(p.id), `${lvl.id}: 重复物件 ID ${p.id}`);
    seenIds.add(p.id);

    const cells = rotateCells(p.cells, p.solution.rot);
    const worldCells = cells.map(([x, y]) => [p.solution.x + x, p.solution.y + y]);
    worldMap.set(p.id, worldCells);

    for (const [x, y] of worldCells) {
      assert.ok(x >= 0 && y >= 0 && x < lvl.cols && y < lvl.rows, `${lvl.id}: ${p.id} 越界 (${x},${y})`);
      const key = `${x},${y}`;
      assert.ok(!blocked.has(key), `${lvl.id}: ${p.id} 碰撞障碍格 ${key}`);
      assert.ok(!used.has(key), `${lvl.id}: ${p.id} 与 ${used.get(key)} 重叠 @ ${key}`);
      used.set(key, p.id);
    }
  }

  const expectedCells = lvl.cols * lvl.rows - blocked.size;
  assert.equal(used.size, expectedCells, `${lvl.id}: 存在未填满空洞 (${used.size}/${expectedCells})`);

  for (const rule of lvl.rules || []) {
    const cellsA = worldMap.get(rule.a);
    assert.ok(cellsA, `${lvl.id}: 规则引用了不存在的物件 a=${rule.a}`);
    if (rule.type === "near_blocked") {
      const targetCells = lvl.blocked
        .filter((b) => (rule.target === "cat" ? b.kind === "cat_head" || b.kind === "cat_body" : b.kind === rule.target))
        .map((b) => [b.x, b.y]);
      assert.ok(targetCells.length > 0, `${lvl.id}: 找不到规则障碍目标 ${rule.target}`);
      assert.ok(areCellsAdjacent(cellsA, targetCells), `${lvl.id}: near_blocked 规则未满足 (${rule.a})`);
    } else {
      const cellsB = worldMap.get(rule.b);
      assert.ok(cellsB, `${lvl.id}: 规则引用了不存在的物件 b=${rule.b}`);
      const adj = areCellsAdjacent(cellsA, cellsB);
      if (rule.type === "near") {
        assert.ok(adj, `${lvl.id}: near 规则未满足 (${rule.a}, ${rule.b})`);
      } else if (rule.type === "apart") {
        assert.ok(!adj, `${lvl.id}: apart 规则未满足 (${rule.a}, ${rule.b})`);
      } else {
        assert.fail(`${lvl.id}: 未知规则类型 ${rule.type}`);
      }
    }
  }
}

function isConnected(cells) {
  if (cells.length === 0) return false;
  const set = new Set(cells.map(([x, y]) => `${x},${y}`));
  const seen = new Set([`${cells[0][0]},${cells[0][1]}`]);
  const queue = [cells[0]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${x + dx},${y + dy}`;
      if (set.has(key) && !seen.has(key)) {
        seen.add(key);
        queue.push([x + dx, y + dy]);
      }
    }
  }
  return seen.size === cells.length;
}

test("geometry: rotateCells 归一化与 4 次旋转还原", () => {
  const lShape = [[0, 0], [1, 0], [0, 1]];
  assert.equal(canonicalizeCells(rotateCells(lShape, 0)), canonicalizeCells(rotateCells(lShape, 4)));
  assert.equal(canonicalizeCells(rotateCells(lShape, -1)), canonicalizeCells(rotateCells(lShape, 3)));
  assert.deepEqual(getShapeSize(rotateCells([[0, 0], [1, 0], [2, 0]], 1)), { w: 1, h: 3 });
});

test("geometry: areShapesEquivalent 正确识别旋转对称形状", () => {
  const square = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const bar2 = [[0, 0], [1, 0]];
  const sShape = [[0, 0], [1, 0], [1, 1], [2, 1]];
  const lShape = [[0, 0], [1, 0], [0, 1]];

  assert.equal(areShapesEquivalent(square, 0, 1), true);
  assert.equal(areShapesEquivalent(square, 0, 2), true);
  assert.equal(areShapesEquivalent(bar2, 0, 2), true);
  assert.equal(areShapesEquivalent(bar2, 0, 1), false);
  assert.equal(areShapesEquivalent(sShape, 0, 2), true);
  assert.equal(areShapesEquivalent(sShape, 0, 1), false);
  assert.equal(areShapesEquivalent(lShape, 0, 1), false);
});

test("geometry: areCellsAdjacent 仅判定四邻接", () => {
  assert.equal(areCellsAdjacent([[0, 0]], [[1, 0]]), true);
  assert.equal(areCellsAdjacent([[0, 0]], [[0, 1]]), true);
  assert.equal(areCellsAdjacent([[0, 0]], [[1, 1]]), false);
  assert.equal(areCellsAdjacent([[0, 0]], [[2, 0]]), false);
});

test("levels: 全部剧情关卡可严丝合缝填满且规则成立", () => {
  assert.equal(LEVELS.length, 26);
  const levelIds = new Set();
  for (const level of LEVELS) {
    assert.ok(!levelIds.has(level.id), `重复关卡 ID：${level.id}`);
    levelIds.add(level.id);
    validateBoardLevel(level);
    for (const piece of level.pieces) {
      assert.ok(isConnected(piece.cells), `关卡 ${level.id} 物件 ${piece.id} 不连通`);
    }
  }
});

test("levels: 每期四关，明信片拼图兼容已通关的雨巷寄信匣", () => {
  const monthlySeries = LEVEL_GROUPS.filter((group) => group.issue);
  for (const series of monthlySeries) {
    assert.equal(series.levels.length, 4);
    assert.ok(fs.existsSync(new URL(series.artwork.url)), `${series.title} 缺少拼图原图`);
  }
  const firstSeries = monthlySeries[0];
  assert.equal(firstSeries.title, "雨天邮局");
  assert.deepEqual(firstSeries.levels.map((level) => level.id), [17, 20, 21, 22]);
  assert.equal(monthlySeries[1].title, "夏夜市集");
  assert.deepEqual(monthlySeries[1].levels.map((level) => level.id), [23, 24, 25, 26]);
  assert.deepEqual(getThemePostcardProgress(firstSeries, { 17: true, 18: true }), {
    unlocked: [true, false, false, false], count: 1, total: 4, isComplete: false,
  });
  assert.deepEqual(getThemePostcardProgress(firstSeries, { 17: true, 21: true, 22: true }), {
    unlocked: [true, false, true, true], count: 3, total: 4, isComplete: false,
  });
  assert.deepEqual(getThemePostcardProgress(firstSeries, { 17: true, 20: true, 21: true, 22: true }), {
    unlocked: [true, true, true, true], count: 4, total: 4, isComplete: true,
  });
});

test("daily: 每日模式同日期确定性生成且日期格式化正确", () => {
  assert.equal(formatShortDate("2026-12-26"), "12 / 26");
  assert.match(getTodayDateKey(), /^\d{4}-\d{2}-\d{2}$/);
  const a = generateCozyLevel({ mode: "daily", dateKey: "2026-12-26" });
  const b = generateCozyLevel({ mode: "daily", dateKey: "2026-12-26" });
  assert.deepEqual(a, b);
});

test("daily: 北京时间午夜换题并正确跨年", () => {
  const beforeMidnight = new Date("2026-12-31T15:59:59.999Z");
  const atMidnight = new Date("2026-12-31T16:00:00.000Z");
  const beforeKey = getTodayDateKey(beforeMidnight);
  const afterKey = getTodayDateKey(atMidnight);

  assert.equal(beforeKey, "2026-12-31");
  assert.equal(afterKey, "2027-01-01");
  assert.equal(getTodayDateKey(new Date("2026-12-31T11:00:00-05:00")), afterKey);
  assert.equal(millisecondsUntilDailyReset(beforeMidnight), 1);
  assert.equal(millisecondsUntilDailyReset(atMidnight), 24 * 60 * 60 * 1000);
  assert.notEqual(generateCozyLevel({ dateKey: beforeKey }).id, generateCozyLevel({ dateKey: afterKey }).id);
});

test("daily: 北京日期的连续打卡兼容已有记录和闰日", () => {
  const daily = Object.freeze({
    "2024-02-28": { done: true, bestMoves: 8 },
    "2024-02-29": { done: true, bestMoves: 7, noHint: true },
  });

  assert.equal(computeDailyStreak(daily, getTodayDateKey(new Date("2024-02-29T15:59:59Z"))), 2);
  assert.equal(computeDailyStreak(daily, getTodayDateKey(new Date("2024-02-29T16:00:00Z"))), 2);
  assert.equal(computeDailyStreak(daily, getTodayDateKey(new Date("2024-03-01T16:00:00Z"))), 0);
  assert.equal(computeDailyStreak({ "2026-12-31": { done: true } }, "2027-01-01"), 1);
});

test("daily: 2000 个随机种子 100% 有解、连通、≤5 格、无同形 initRot", () => {
  for (let seed = 0; seed < 2000; seed++) {
    const lvl = generateCozyLevel({ mode: "random", seed });
    validateBoardLevel(lvl);
    assert.ok(lvl.rules.length >= 1, `seed=${seed} 缺少软规则`);
    for (const b of lvl.blocked) {
      assert.notEqual(b.label, "固定装饰", `seed=${seed} 障碍物标签未映射: ${b.kind}`);
    }
    for (const p of lvl.pieces) {
      assert.ok(p.cells.length >= 2 && p.cells.length <= 5, `seed=${seed} 物件 ${p.id} 格数异常: ${p.cells.length}`);
      assert.ok(isConnected(p.cells), `seed=${seed} 物件 ${p.id} 不连通`);
      if (p.initRot !== 0) {
        assert.equal(
          areShapesEquivalent(p.cells, p.initRot, 0),
          false,
          `seed=${seed} 物件 ${p.id} 初始旋转与 0° 同形`,
        );
      }
    }
  }
});

test("static: 跨模块资源引用、DOM ID 与编码规范守卫", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const gameSrc = fs.readFileSync("src/game.js", "utf8");
  const artSrc = fs.readFileSync("src/art.js", "utf8");
  const styles = fs.readFileSync("styles.css", "utf8");
  const vfxCss = fs.readFileSync("src/vfx.css", "utf8");
  const mainJava = fs.readFileSync("android/app/src/main/java/com/cozypack/game/MainActivity.java", "utf8");

  // DOM ID 全部存在
  for (const [, id] of gameSrc.matchAll(/getElementById\("([^"]+)"\)/g)) {
    assert.ok(html.includes(`id="${id}"`), `index.html 缺少 id="${id}"`);
  }

  // 所有 kind 都有插画分支与图鉴寄语
  const noteBlock = gameSrc.match(/const KIND_NOTES = \{([\s\S]*?)\};/)[1];
  const allKinds = new Set(LEVELS.flatMap((l) => l.pieces.map((p) => p.kind)));
  for (const kind of allKinds) {
    assert.ok(artSrc.includes(`"${kind}"`), `art.js 缺少 kind="${kind}"`);
    assert.ok(noteBlock.includes(`  ${kind}:`), `KIND_NOTES 缺少 ${kind}`);
  }

  // 关键规范守卫
  assert.ok(!styles.includes("gentleNudge"), "styles.css 仍残留死动画 gentleNudge");
  assert.ok(vfxCss.includes("opacity 150ms ease"), "vfx.css 缺少 .icon-btn opacity 过渡");
  assert.ok(gameSrc.includes("e.pointerId !== drag.pointerId"), "game.js 缺少 pointerId 校验");
  assert.ok(gameSrc.includes("areShapesEquivalent"), "game.js 未复用对称形状比较");
  assert.ok(mainJava.includes("isFinishing() || isDestroyed()"), "MainActivity 缺少生命周期守卫");
  assert.ok(mainJava.includes("onResume()"), "MainActivity 缺少 onResume 恢复返回键拦截");
});
