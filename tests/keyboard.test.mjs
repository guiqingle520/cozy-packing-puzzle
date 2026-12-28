import assert from "node:assert/strict";
import test from "node:test";

import { LEVELS } from "../src/levels.js";
import { areShapesEquivalent, rotateCells } from "../src/geometry.js";
import {
  canPlacePiece,
  evaluateLevelCompletion,
  evaluateLevelRule,
  findPlacementIssue,
} from "../src/rules.js";
import {
  beginKeyboardCarryFromBoard,
  beginKeyboardCarryFromTray,
  cancelKeyboardCarry,
  createKeyboardState,
  cycleKeyboardPiece,
  formatKeyboardStatus,
  getKeyboardPreview,
  getPieceAtBoardCell,
  moveKeyboardBoardCursor,
  navigateTrayPiece,
  resetKeyboardForLevel,
  resolveNextTrayPiece,
  syncCursorAfterRotation,
} from "../src/keyboard.js";

function createRuntimePieces(level, { tutorialFirstBox = false } = {}) {
  return level.pieces.map((piece, idx) => {
    let rot = piece.initRot || 0;
    if (tutorialFirstBox && level === LEVELS[0]) {
      if (piece.id === "onigiri") rot = piece.solution.rot;
      else if (piece.id === "tamago") rot = (piece.solution.rot + 3) % 4;
    }
    return {
      ...piece,
      rot,
      placed: false,
      gridX: 0,
      gridY: 0,
      traySlot: idx,
    };
  });
}

function createTwoColTrayLayout(pieces) {
  return new Map(
    pieces.map((piece, idx) => [
      piece.id,
      {
        x: (idx % 2) * 120,
        y: Math.floor(idx / 2) * 110,
        cellSize: 40,
      },
    ]),
  );
}

function stepCursorTo(kbState, level, pieces, targetX, targetY) {
  while (kbState.cursorX !== targetX) {
    const dx = targetX > kbState.cursorX ? 1 : -1;
    const res = moveKeyboardBoardCursor(kbState, { level, pieces, dx, dy: 0 });
    assert.equal(res.moved, true);
  }
  while (kbState.cursorY !== targetY) {
    const dy = targetY > kbState.cursorY ? 1 : -1;
    const res = moveKeyboardBoardCursor(kbState, { level, pieces, dx: 0, dy });
    assert.equal(res.moved, true);
  }
}

test("keyboard: 纯键盘从零完成第一关（选件、旋转、移格、非法落点拦截、撤销与通关）", () => {
  const level = LEVELS[0];
  const pieces = createRuntimePieces(level, { tutorialFirstBox: true });
  const kbState = createKeyboardState();
  const undoStack = [];

  const first = resetKeyboardForLevel(kbState, pieces);
  kbState.active = true;
  assert.equal(first.id, "onigiri");
  assert.equal(kbState.zone, "tray");

  // 1. 拿起第一件「三角饭团盒」并在 (0, 0) 放下
  beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId: first.id });
  assert.equal(kbState.zone, "board");
  let preview = getKeyboardPreview(kbState, { level, pieces });
  assert.equal(preview.mode, "carry");
  assert.equal(preview.issue, null);
  assert.match(formatKeyboardStatus({ kbState, pieces, preview }), /可放置/);

  undoStack.push(pieces.map((p) => ({ id: p.id, placed: p.placed, gridX: p.gridX, gridY: p.gridY, rot: p.rot })));
  first.placed = true;
  first.gridX = preview.gx;
  first.gridY = preview.gy;
  kbState.carry = null;

  // 测试撤销再恢复，确认撤销闭环
  const snap = undoStack.pop();
  for (const saved of snap) {
    const target = pieces.find((p) => p.id === saved.id);
    Object.assign(target, saved);
  }
  assert.equal(first.placed, false);
  resolveNextTrayPiece(kbState, pieces);
  assert.equal(kbState.trayPieceId, "onigiri");

  // 重新放入第一件
  beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId: "onigiri" });
  preview = getKeyboardPreview(kbState, { level, pieces });
  assert.equal(preview.issue, null);
  first.placed = true;
  first.gridX = preview.gx;
  first.gridY = preview.gy;
  kbState.carry = null;

  // 2. 自动聚焦下一件「草莓三明治」，验证重叠非法落点反馈后移至参考解并放置
  const second = resolveNextTrayPiece(kbState, pieces, first.traySlot);
  assert.equal(second.id, "sandwich");
  while (!areShapesEquivalent(second.cells, second.rot, second.solution.rot)) {
    second.rot = (second.rot + 1) % 4;
  }
  beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId: second.id });
  // (0, 0) 与已放置的三角饭团盒重叠，必须报告 occupied 冲突
  preview = getKeyboardPreview(kbState, { level, pieces });
  assert.equal(preview.issue?.kind, "occupied");
  assert.equal(preview.issue?.piece.id, "onigiri");
  assert.match(formatKeyboardStatus({ kbState, pieces, preview }), /不可放置（已有「三角饭团盒」/);

  stepCursorTo(kbState, level, pieces, second.solution.x, second.solution.y);
  preview = getKeyboardPreview(kbState, { level, pieces });
  assert.equal(preview.issue, null);
  second.placed = true;
  second.gridX = preview.gx;
  second.gridY = preview.gy;
  kbState.carry = null;

  // 3. 依次旋转并放置剩余物件（厚蛋玉子烧、小章鱼香肠）
  for (let step = 0; step < 2; step++) {
    const nextPiece = resolveNextTrayPiece(kbState, pieces);
    assert.ok(nextPiece);
    beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId: nextPiece.id });
    while (!areShapesEquivalent(nextPiece.cells, nextPiece.rot, nextPiece.solution.rot)) {
      nextPiece.rot = (nextPiece.rot + 1) % 4;
      syncCursorAfterRotation(kbState, level, nextPiece);
    }
    stepCursorTo(kbState, level, pieces, nextPiece.solution.x, nextPiece.solution.y);
    preview = getKeyboardPreview(kbState, { level, pieces });
    assert.equal(preview.issue, null, `${nextPiece.id} 在标准解位置应合法可放`);
    nextPiece.placed = true;
    nextPiece.gridX = preview.gx;
    nextPiece.gridY = preview.gy;
    kbState.carry = null;
  }

  assert.equal(resolveNextTrayPiece(kbState, pieces), null);
  const completion = evaluateLevelCompletion(level, pieces);
  assert.deepEqual(completion, { allPlaced: true, allRulesOk: true, isWin: true });
});

test("keyboard: 箱沿钳制、旋转重钳制、棋盘拾取移动与 Escape 取消还原", () => {
  const level = LEVELS[0];
  const pieces = createRuntimePieces(level);
  const kbState = createKeyboardState();
  resetKeyboardForLevel(kbState, pieces);

  // 拿起 2×1（初始 rot=1 时为 1×2）的玉子烧移至最右列 x=3，旋转成 2×1 后光标须自动回退到 x=2
  const tamago = pieces.find((p) => p.id === "tamago");
  tamago.rot = 1;
  beginKeyboardCarryFromTray(kbState, { level, pieces, pieceId: "tamago" });
  for (let i = 0; i < 10; i++) {
    moveKeyboardBoardCursor(kbState, { level, pieces, dx: 1, dy: 1 });
  }
  assert.equal(kbState.cursorX, 3);
  assert.equal(kbState.cursorY, 1);

  tamago.rot = 0;
  syncCursorAfterRotation(kbState, level, tamago);
  assert.equal(kbState.cursorX, 2);
  assert.equal(kbState.cursorY, 1);
  cancelKeyboardCarry(kbState, pieces);

  // 先把玉子烧放在 (0, 2, rot=0)，再从棋盘拿起、旋转并按 Escape 取消，确认完全还原
  tamago.placed = true;
  tamago.gridX = 0;
  tamago.gridY = 2;
  tamago.rot = 0;

  assert.equal(getPieceAtBoardCell(pieces, 1, 2)?.id, "tamago");
  beginKeyboardCarryFromBoard(kbState, pieces, "tamago");
  tamago.rot = 1;
  syncCursorAfterRotation(kbState, level, tamago);
  moveKeyboardBoardCursor(kbState, { level, pieces, dx: 2, dy: -1 });
  assert.equal(kbState.cursorX, 2);

  const canceled = cancelKeyboardCarry(kbState, pieces);
  assert.equal(canceled?.fromBoard, true);
  assert.equal(tamago.placed, true);
  assert.equal(tamago.gridX, 0);
  assert.equal(tamago.gridY, 2);
  assert.equal(tamago.rot, 0);
  assert.equal(kbState.zone, "board");
});

test("keyboard: 托盘二维方向键导航、正反向循环切件与固定障碍非法落点提示", () => {
  const level2 = LEVELS[1]; // (0, 0) 为固定障碍蝴蝶结餐巾
  const pieces = createRuntimePieces(level2);
  const trayLayout = createTwoColTrayLayout(pieces);
  const kbState = createKeyboardState();
  resetKeyboardForLevel(kbState, pieces);
  kbState.active = true;

  // 二维托盘导航：第 0 槽 -> 向右第 1 槽 -> 向下第 3 槽 -> 向左第 2 槽
  assert.equal(kbState.trayPieceId, pieces[0].id);
  assert.equal(navigateTrayPiece(kbState, { pieces, direction: "right", trayLayout })?.id, pieces[1].id);
  assert.equal(navigateTrayPiece(kbState, { pieces, direction: "down", trayLayout })?.id, pieces[3].id);
  assert.equal(navigateTrayPiece(kbState, { pieces, direction: "left", trayLayout })?.id, pieces[2].id);

  // 拿起物件落在 (0, 0) 障碍格上应提示 blocked 冲突
  beginKeyboardCarryFromTray(kbState, { level: level2, pieces, pieceId: pieces[0].id });
  const preview = getKeyboardPreview(kbState, { level: level2, pieces });
  assert.equal(preview.gx, 0);
  assert.equal(preview.gy, 0);
  assert.equal(preview.issue?.kind, "blocked");
  assert.match(formatKeyboardStatus({ kbState, pieces, preview }), /不可放置（有蝴蝶结餐巾）/);

  // 在棋盘定位态按 ] 直接切换到下一件待收纳物件
  const cycled = cycleKeyboardPiece(kbState, { level: level2, pieces, step: 1 });
  assert.equal(cycled?.id, pieces[1].id);
  assert.equal(kbState.carry?.pieceId, pieces[1].id);

  // 当当前物件已放置（不在 unplaced 中）时，反向切件 [ 应落在末件、正向 ] 落在首件
  cancelKeyboardCarry(kbState, pieces);
  pieces[0].placed = true;
  kbState.zone = "board";
  kbState.trayPieceId = pieces[0].id;
  assert.equal(
    cycleKeyboardPiece(kbState, { level: level2, pieces, step: -1 })?.id,
    pieces[pieces.length - 1].id,
  );
  cancelKeyboardCarry(kbState, pieces);
  kbState.zone = "board";
  kbState.trayPieceId = pieces[0].id;
  assert.equal(
    cycleKeyboardPiece(kbState, { level: level2, pieces, step: 1 })?.id,
    pieces[1].id,
  );
});

test("rules: 满盘违反甜咸分开时阻止过关，且拿起中物件不计为已落盘", () => {
  const level = LEVELS[0];
  const pieces = createRuntimePieces(level);

  // 构造一套严丝合缝填满 4×3 但玉子烧紧挨草莓三明治的摆法，验证软规则阻止过关
  const violatingLayout = [
    { id: "onigiri", x: 2, y: 0, rot: 1 },
    { id: "sandwich", x: 0, y: 1, rot: 2 },
    { id: "tamago", x: 0, y: 0, rot: 0 },
    { id: "sausage", x: 1, y: 1, rot: 0 },
  ];
  for (const item of violatingLayout) {
    const piece = pieces.find((p) => p.id === item.id);
    assert.equal(canPlacePiece({
      level,
      pieces,
      pieceId: piece.id,
      gx: item.x,
      gy: item.y,
      cells: rotateCells(piece.cells, item.rot),
    }), true);
    piece.placed = true;
    piece.gridX = item.x;
    piece.gridY = item.y;
    piece.rot = item.rot;
  }

  assert.equal(evaluateLevelRule(level.rules[0], { level, pieces }).status, "warn");
  assert.deepEqual(evaluateLevelCompletion(level, pieces), {
    allPlaced: true,
    allRulesOk: false,
    isWin: false,
  });

  // 标准解满盘但某件正被键盘拿起（excludedPieceId）时，不得判定为已摆满或过关
  for (const piece of pieces) {
    piece.placed = true;
    piece.gridX = piece.solution.x;
    piece.gridY = piece.solution.y;
    piece.rot = piece.solution.rot;
  }
  assert.deepEqual(evaluateLevelCompletion(level, pieces), {
    allPlaced: true,
    allRulesOk: true,
    isWin: true,
  });
  assert.deepEqual(evaluateLevelCompletion(level, pieces, "tamago"), {
    allPlaced: false,
    allRulesOk: false,
    isWin: false,
  });

  // 越界检查仍返回 edge
  const edgeIssue = findPlacementIssue({
    level,
    pieces: createRuntimePieces(level),
    pieceId: "onigiri",
    gx: 3,
    gy: 0,
    cells: rotateCells(pieces[0].cells, 0),
  });
  assert.equal(edgeIssue?.kind, "edge");
});
