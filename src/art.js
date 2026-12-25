// 手绘卡通 / 清新治愈风 Canvas 绘制引擎
const INK = "#4a3b32";

let paperPatternCanvas = null;

export function getPaperPattern(ctx) {
  if (!paperPatternCanvas) {
    paperPatternCanvas = document.createElement("canvas");
    paperPatternCanvas.width = 160;
    paperPatternCanvas.height = 160;
    const pctx = paperPatternCanvas.getContext("2d");
    pctx.fillStyle = "rgba(0,0,0,0)";
    pctx.fillRect(0, 0, 160, 160);
    // 淡淡的水彩纸纤维点与细纹
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * 160;
      const y = Math.random() * 160;
      const r = Math.random() * 1.4;
      pctx.fillStyle = Math.random() > 0.5 ? "rgba(130, 98, 68, 0.032)" : "rgba(255, 255, 255, 0.09)";
      pctx.beginPath();
      pctx.arc(x, y, r, 0, Math.PI * 2);
      pctx.fill();
    }
    pctx.strokeStyle = "rgba(130, 98, 68, 0.024)";
    pctx.lineWidth = 0.8;
    for (let i = 0; i < 36; i++) {
      const x = Math.random() * 160;
      const y = Math.random() * 160;
      const len = 4 + Math.random() * 8;
      const ang = Math.random() * Math.PI;
      pctx.beginPath();
      pctx.moveTo(x, y);
      pctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      pctx.stroke();
    }
  }
  return ctx.createPattern(paperPatternCanvas, "repeat");
}

// 圆角矩形路径
export function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

// 绘制收纳箱底盒与格子
export function drawStorageBox(ctx, level, boardRect, cellSize, time, decorPulse = {}) {
  const { x, y, w, h } = boardRect;
  const pad = Math.max(12, cellSize * 0.24);
  const outerX = x - pad;
  const outerY = y - pad;
  const outerW = w + pad * 2;
  const outerH = h + pad * 2;
  const t = level.theme;

  // 柔和地面阴影
  ctx.save();
  ctx.fillStyle = "rgba(86, 62, 42, 0.14)";
  roundRectPath(ctx, outerX + 5, outerY + 9, outerW, outerH, 24);
  ctx.fill();

  // 箱体边框厚实手绘感
  ctx.fillStyle = t.boxBg;
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.fill();

  // 箱体木纹/织物斜向轻纹理
  ctx.save();
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 4;
  for (let i = -outerH; i < outerW + outerH; i += 28) {
    ctx.beginPath();
    ctx.moveTo(outerX + i, outerY);
    ctx.lineTo(outerX + i - outerH * 0.4, outerY + outerH);
    ctx.stroke();
  }
  ctx.restore();

  // 描边
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.stroke();

  // 内框虚线缝纫感
  ctx.strokeStyle = "rgba(74, 59, 50, 0.18)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  roundRectPath(ctx, outerX + 7, outerY + 7, outerW - 14, outerH - 14, 16);
  ctx.stroke();
  ctx.setLineDash([]);

  // 顶部可爱小织标
  const tagW = Math.min(130, outerW * 0.44);
  const tagH = 22;
  const tagX = outerX + (outerW - tagW) / 2;
  const tagY = outerY - 12;
  ctx.fillStyle = t.ribbon;
  roundRectPath(ctx, tagX, tagY, tagW, tagH, 8);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#fffaf2";
  ctx.font = '700 11px "Noto Sans SC", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(t.label, tagX + tagW / 2, tagY + tagH / 2 + 0.5);

  // 内凹底色区域
  ctx.fillStyle = t.cellBg;
  roundRectPath(ctx, x - 4, y - 4, w + 8, h + 8, 14);
  ctx.fill();
  ctx.strokeStyle = t.boxBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 网格单元
  const blockedMap = new Map();
  for (const b of level.blocked) {
    blockedMap.set(`${b.x},${b.y}`, b);
  }

  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const cx = x + c * cellSize;
      const cy = y + r * cellSize;
      const isBlocked = blockedMap.has(`${c},${r}`);
      if (!isBlocked) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "rgba(255,255,255,0.42)" : "rgba(220,198,166,0.16)";
        roundRectPath(ctx, cx + 3, cy + 3, cellSize - 6, cellSize - 6, 8);
        ctx.fill();
        ctx.strokeStyle = t.cellStroke;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        roundRectPath(ctx, cx + 4, cy + 4, cellSize - 8, cellSize - 8, 7);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // 绘制固定障碍物（含跨格的睡着小橘猫！支持点击互动弹跳）
  for (const b of level.blocked) {
    const cx = x + b.x * cellSize;
    const cy = y + b.y * cellSize;
    const key = b.kind === "cat_head" || b.kind === "cat_body" ? "cat" : b.kind;
    drawBlockedDecor(ctx, b.kind, cx, cy, cellSize, time, decorPulse[key] || 0);
  }

  // 角落手绘小铆钉
  const rivets = [
    [outerX + 12, outerY + 12],
    [outerX + outerW - 12, outerY + 12],
    [outerX + 12, outerY + outerH - 12],
    [outerX + outerW - 12, outerY + outerH - 12],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = "#fff3d6";
    ctx.beginPath();
    ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  ctx.restore();
}

function drawBlockedDecor(ctx, kind, cx, cy, s, time, pulse = 0) {
  ctx.save();
  // 背景柔和底垫
  if (kind !== "cat_body") {
    ctx.fillStyle = "rgba(182, 152, 120, 0.22)";
    roundRectPath(ctx, cx + 3, cy + 3, s - 6, s - 6, 10);
    ctx.fill();
  }

  const mx = cx + s / 2;
  const my = cy + s / 2;
  const bounce = pulse > 0 ? Math.sin(pulse * Math.PI * 3) * pulse * 4 : 0;
  if (pulse > 0 && kind !== "cat_body") {
    const sc = 1 + Math.sin(pulse * Math.PI) * 0.1;
    ctx.translate(mx, my);
    ctx.scale(sc, sc);
    ctx.translate(-mx, -my);
  }

  if (kind === "bow") {
    // 蝴蝶结餐巾
    ctx.fillStyle = "#f7d9c4";
    roundRectPath(ctx, cx + 6, cy + 6, s - 12, s - 12, 12);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#e68577";
    ctx.beginPath();
    ctx.ellipse(mx - s * 0.16, my, s * 0.16, s * 0.11, -0.35, 0, Math.PI * 2);
    ctx.ellipse(mx + s * 0.16, my, s * 0.16, s * 0.11, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f5b7a9";
    ctx.beginPath();
    ctx.arc(mx, my, s * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === "plant") {
    // 多肉小盆栽
    ctx.fillStyle = "#d9926d";
    ctx.beginPath();
    ctx.moveTo(mx - s * 0.22, my + s * 0.04);
    ctx.lineTo(mx + s * 0.22, my + s * 0.04);
    ctx.lineTo(mx + s * 0.15, my + s * 0.32);
    ctx.lineTo(mx - s * 0.15, my + s * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    // 叶子
    ctx.fillStyle = "#8ab87c";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(mx + i * s * 0.07, my - s * 0.06, s * 0.1, s * 0.16, i * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === "lamp") {
    // 暖黄小台灯
    const glow = 0.22 + Math.sin(time * 2.5) * 0.06;
    ctx.fillStyle = `rgba(255, 224, 125, ${glow})`;
    ctx.beginPath();
    ctx.arc(mx, my - s * 0.04, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#b89674";
    ctx.fillRect(mx - s * 0.04, my, s * 0.08, s * 0.28);
    ctx.beginPath();
    ctx.ellipse(mx, my + s * 0.28, s * 0.18, s * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = "#ffe596";
    ctx.beginPath();
    ctx.moveTo(mx - s * 0.22, my + s * 0.02);
    ctx.lineTo(mx + s * 0.22, my + s * 0.02);
    ctx.lineTo(mx + s * 0.14, my - s * 0.24);
    ctx.lineTo(mx - s * 0.14, my - s * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === "cat_head") {
    // 跨两格的睡着小橘猫！在头这一格一次画完整身体
    const breathe = Math.sin(time * 2.2) * 1.6;
    const bodyX = cx + 6;
    const bodyY = cy + 10 - breathe * 0.5;
    const bodyW = s * 2 - 12;
    const bodyH = s - 20 + breathe;
    ctx.fillStyle = "#f2b472";
    roundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, bodyH * 0.48);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // 橘猫条纹
    ctx.fillStyle = "#de924c";
    for (let i = 0; i < 3; i++) {
      roundRectPath(ctx, cx + s * (0.95 + i * 0.22), bodyY + 2, s * 0.1, bodyH * 0.36, 4);
      ctx.fill();
    }
    // 耳朵
    const earX = cx + s * 0.34;
    const earY = bodyY + 4;
    ctx.fillStyle = "#f2b472";
    ctx.beginPath();
    ctx.moveTo(earX - 6, earY + 8);
    ctx.lineTo(earX - 2, earY - 8);
    ctx.lineTo(earX + 10, earY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(earX + 18, earY + 3);
    ctx.lineTo(earX + 26, earY - 9);
    ctx.lineTo(earX + 32, earY + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 闭着的小眼睛与微笑（点击会害羞笑+冒小爱心）
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx + s * 0.36, my + 1, 4.5, pulse > 0 ? Math.PI + 0.2 : 0.2, pulse > 0 ? -0.2 : Math.PI - 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + s * 0.56, my + 1, 4.5, pulse > 0 ? Math.PI + 0.2 : 0.2, pulse > 0 ? -0.2 : Math.PI - 0.2);
    ctx.stroke();
    // 腮红
    ctx.fillStyle = pulse > 0 ? "rgba(235, 110, 105, 0.72)" : "rgba(235, 130, 120, 0.45)";
    ctx.beginPath();
    ctx.arc(cx + s * 0.3, my + 7, 4 + pulse * 1.5, 0, Math.PI * 2);
    ctx.arc(cx + s * 0.62, my + 7, 4 + pulse * 1.5, 0, Math.PI * 2);
    ctx.fill();
    // 尾巴（点击时轻轻摇摆）
    ctx.strokeStyle = "#f2b472";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bodyX + bodyW - 10, my + 6);
    ctx.quadraticCurveTo(bodyX + bodyW + 2 + bounce, my - 10, bodyX + bodyW - 16, my - 12 - bounce * 0.6);
    ctx.stroke();
    // 小 Zzz / 心形漂浮
    const zOff = (time * 12) % 18;
    if (pulse > 0.1) {
      ctx.fillStyle = "#e06d70";
      ctx.font = '700 14px "Nunito", sans-serif';
      ctx.fillText("♥", cx + s * 0.72, cy + 4 - (1 - pulse) * 14);
    } else {
      ctx.fillStyle = "rgba(74,59,50,0.55)";
      ctx.font = '700 10px "Nunito", sans-serif';
      ctx.fillText("z", cx + s * 0.72, cy + 12 - zOff * 0.4);
    }
  } else if (kind === "cat_body") {
    // 已被 cat_head 跨格绘制
  } else if (kind === "buckle") {
    // 黄铜固定卡扣
    ctx.fillStyle = "#e6c373";
    roundRectPath(ctx, mx - s * 0.24, my - s * 0.24, s * 0.48, s * 0.48, 8);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff1cc";
    ctx.beginPath();
    ctx.arc(mx, my, s * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === "strap") {
    // 背包圆角织带
    ctx.fillStyle = "#95a7bf";
    roundRectPath(ctx, cx + 6, cy + 6, s - 12, s - 12, 16);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#62738c";
    ctx.beginPath();
    ctx.arc(mx, my, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

// 绘制一个完整的 polyomino 收纳物件（含融合圆角、内部手绘小插画、阴影和选中高亮）
export function drawPiece(ctx, piece, cells, originX, originY, cellSize, opts = {}) {
  const {
    scale = 1,
    lifted = false,
    selected = false,
    hintGlow = false,
    invalid = false,
    alpha = 1,
    time = 0,
  } = opts;

  if (!cells.length) return;

  // 计算包围盒中心用于缩放/旋转手感
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [cx, cy] of cells) {
    if (cx < minX) minX = cx;
    if (cy < minY) minY = cy;
    if (cx + 1 > maxX) maxX = cx + 1;
    if (cy + 1 > maxY) maxY = cy + 1;
  }
  const centerX = originX + ((minX + maxX) / 2) * cellSize;
  const centerY = originY + ((minY + maxY) / 2) * cellSize;

  const cellSet = new Set(cells.map(([cx, cy]) => `${cx},${cy}`));
  const gap = Math.max(2, cellSize * 0.05);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(centerX, centerY);
  ctx.scale(scale, scale);
  if (invalid) {
    ctx.translate(Math.sin(time * 42) * 3, 0);
  }
  ctx.translate(-centerX, -centerY);

  // 柔和阴影
  const shX = lifted ? 6 : 2;
  const shY = lifted ? 10 : 4;
  ctx.fillStyle = lifted ? "rgba(74, 59, 50, 0.24)" : "rgba(74, 59, 50, 0.14)";
  for (const [cx, cy] of cells) {
    const px = originX + cx * cellSize + gap + shX;
    const py = originY + cy * cellSize + gap + shY;
    roundRectPath(ctx, px, py, cellSize - gap * 2, cellSize - gap * 2, 10);
    ctx.fill();
  }

  // 主体填充（融合邻接边，减少内部割裂感）
  ctx.fillStyle = invalid ? "#f7b5aa" : piece.color;
  for (const [cx, cy] of cells) {
    const px = originX + cx * cellSize;
    const py = originY + cy * cellSize;
    const r = cellSet.has(`${cx + 1},${cy}`);
    const d = cellSet.has(`${cx},${cy + 1}`);
    const l = cellSet.has(`${cx - 1},${cy}`);
    const u = cellSet.has(`${cx},${cy - 1}`);

    const x0 = px + (l ? -1 : gap);
    const y0 = py + (u ? -1 : gap);
    const x1 = px + cellSize - (r ? -1 : gap);
    const y1 = py + cellSize - (d ? -1 : gap);
    roundRectPath(ctx, x0, y0, x1 - x0, y1 - y0, 10);
    ctx.fill();
  }

  // 顶部柔和高光条（增加手绘纸卡厚度感）
  ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
  for (const [cx, cy] of cells) {
    const u = cellSet.has(`${cx},${cy - 1}`);
    if (!u) {
      const px = originX + cx * cellSize + gap + 4;
      const py = originY + cy * cellSize + gap + 3;
      roundRectPath(ctx, px, py, cellSize - gap * 2 - 8, Math.max(5, cellSize * 0.14), 4);
      ctx.fill();
    }
  }

  // 内部手绘装饰小图案
  drawPieceDoodle(ctx, piece, cells, originX, originY, cellSize);

  // 仅在外边界绘制手绘深棕描边！
  ctx.strokeStyle = selected ? "#d46b57" : hintGlow ? "#d99b26" : INK;
  ctx.lineWidth = selected ? 3.2 : lifted ? 2.8 : 2.3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const [cx, cy] of cells) {
    const px = originX + cx * cellSize;
    const py = originY + cy * cellSize;
    const hasL = cellSet.has(`${cx - 1},${cy}`);
    const hasR = cellSet.has(`${cx + 1},${cy}`);
    const hasU = cellSet.has(`${cx},${cy - 1}`);
    const hasD = cellSet.has(`${cx},${cy + 1}`);

    const x0 = px + gap;
    const y0 = py + gap;
    const x1 = px + cellSize - gap;
    const y1 = py + cellSize - gap;

    if (!hasU) {
      ctx.moveTo(hasL ? px : x0, y0);
      ctx.lineTo(hasR ? px + cellSize : x1, y0);
    }
    if (!hasD) {
      ctx.moveTo(hasL ? px : x0, y1);
      ctx.lineTo(hasR ? px + cellSize : x1, y1);
    }
    if (!hasL) {
      ctx.moveTo(x0, hasU ? py : y0);
      ctx.lineTo(x0, hasD ? py + cellSize : y1);
    }
    if (!hasR) {
      ctx.moveTo(x1, hasU ? py : y0);
      ctx.lineTo(x1, hasD ? py + cellSize : y1);
    }
  }
  ctx.stroke();

  // 选中虚线光环
  if (selected) {
    ctx.strokeStyle = "rgba(212, 107, 87, 0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(
      originX + minX * cellSize,
      originY + minY * cellSize,
      (maxX - minX) * cellSize,
      (maxY - minY) * cellSize
    );
    ctx.setLineDash([]);
  }

  ctx.restore();
}

// 为每个物件画上可爱的全格手绘插画细节
function drawPieceDoodle(ctx, piece, cells, originX, originY, s) {
  // 找到最靠中心的格子作为主图案位置
  let avgX = 0, avgY = 0;
  for (const [cx, cy] of cells) {
    avgX += cx;
    avgY += cy;
  }
  avgX /= cells.length;
  avgY /= cells.length;

  let bestCell = cells[0];
  let bestDist = Infinity;
  for (const c of cells) {
    const d = Math.hypot(c[0] - avgX, c[1] - avgY);
    if (d < bestDist) {
      bestDist = d;
      bestCell = c;
    }
  }

  // 根据物件材质，给每个附属格都铺上温暖的手绘纹理（斜纹/波点/格纹/芝士孔/织线）
  const k = piece.kind;
  ctx.save();
  ctx.strokeStyle = piece.accent;
  ctx.fillStyle = piece.accent;
  ctx.lineWidth = Math.max(1.2, s * 0.025);
  for (const [cx, cy] of cells) {
    const px = originX + cx * s;
    const py = originY + cy * s;
    const mx = px + s / 2;
    const my = py + s / 2;
    if (k === "towel" || k === "blanket" || k === "fleece" || k === "linen" || k === "catmat") {
      // 柔和织物条纹
      ctx.globalAlpha = 0.22;
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(px + s * 0.14, my + i * s * 0.22 - 2, s * 0.72, 4);
      }
    } else if (k === "baguette" || k === "cinnamon" || k === "roll") {
      // 面包割痕斜纹
      ctx.globalAlpha = 0.3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(mx - s * 0.18, my + s * 0.12);
      ctx.lineTo(mx + s * 0.18, my - s * 0.12);
      ctx.stroke();
    } else if (k === "ruler") {
      // 木尺刻度线
      ctx.globalAlpha = 0.35;
      for (let i = 1; i <= 3; i++) {
        const lx = px + (s * i) / 4;
        ctx.beginPath();
        ctx.moveTo(lx, py + s * 0.14);
        ctx.lineTo(lx, py + s * (i === 2 ? 0.34 : 0.25));
        ctx.stroke();
      }
    } else if (k === "washi") {
      // 纸胶带波点
      ctx.globalAlpha = 0.28;
      for (const [ox, oy] of [[-0.2, -0.15], [0.2, 0.15], [0.18, -0.2], [-0.18, 0.18]]) {
        ctx.beginPath();
        ctx.arc(mx + ox * s, my + oy * s, s * 0.055, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (cx !== bestCell[0] || cy !== bestCell[1]) {
      // 其他物件在附属格上绘制精致小圆点或迷你小花/星尘
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(mx - s * 0.18, my - s * 0.14, Math.max(2, s * 0.045), 0, Math.PI * 2);
      ctx.arc(mx + s * 0.16, my + s * 0.14, Math.max(2.5, s * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 主格上的精致手绘生活插画（尺寸放大，更有“真物件”感！）
  const mx = originX + (bestCell[0] + 0.5) * s;
  const my = originY + (bestCell[1] + 0.5) * s;
  const r = s * 0.34;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.4, s * 0.032);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (k === "onigiri") {
    ctx.fillStyle = "#fffdf8";
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.92);
    ctx.quadraticCurveTo(mx + r * 1.12, my + r * 0.72, mx, my + r * 0.78);
    ctx.quadraticCurveTo(mx - r * 1.12, my + r * 0.72, mx, my - r * 0.92);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#485946";
    roundRectPath(ctx, mx - r * 0.42, my + r * 0.14, r * 0.84, r * 0.62, 4);
    ctx.fill();
    ctx.fillStyle = "#e06d70";
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.18, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "sandwich") {
    ctx.fillStyle = "#fff8ee";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.85, my + r * 0.62);
    ctx.lineTo(mx + r * 0.85, my + r * 0.62);
    ctx.lineTo(mx, my - r * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e06d70";
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.18, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8ab87c";
    ctx.beginPath();
    ctx.arc(mx - r * 0.34, my + r * 0.32, r * 0.12, 0, Math.PI * 2);
    ctx.arc(mx + r * 0.34, my + r * 0.32, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "jam") {
    ctx.fillStyle = "#e06d70";
    roundRectPath(ctx, mx - r * 0.56, my - r * 0.36, r * 1.12, r * 1.12, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff4dc";
    roundRectPath(ctx, mx - r * 0.36, my + r * 0.04, r * 0.72, r * 0.42, 4);
    ctx.fill();
    ctx.fillStyle = "#f2c6b6";
    roundRectPath(ctx, mx - r * 0.62, my - r * 0.62, r * 1.24, r * 0.34, 6);
    ctx.fill();
    ctx.stroke();
  } else if (k === "tamago" || k === "roll") {
    ctx.fillStyle = k === "roll" ? "#7ea870" : "#f7c759";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fff8dc";
    ctx.lineWidth = Math.max(2, s * 0.045);
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.36, 0.2, Math.PI * 1.65);
    ctx.stroke();
  } else if (k === "cookies" || k === "tart" || k === "puff") {
    ctx.fillStyle = "#f2be6b";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#8f5e3b";
    for (const [ox, oy] of [[-0.25, -0.2], [0.22, -0.15], [0, 0.24], [0.25, 0.2]]) {
      ctx.beginPath();
      ctx.arc(mx + ox * r, my + oy * r, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (k === "sausage") {
    // 可爱小章鱼香肠
    ctx.fillStyle = "#d96b52";
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.18, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#d96b52";
    ctx.lineWidth = Math.max(3, s * 0.065);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(mx + i * r * 0.24, my + r * 0.12);
      ctx.lineTo(mx + i * r * 0.38, my + r * 0.56);
      ctx.stroke();
    }
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(mx - r * 0.14, my - r * 0.2, r * 0.07, 0, Math.PI * 2);
    ctx.arc(mx + r * 0.14, my - r * 0.2, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "fish") {
    ctx.fillStyle = "#76a4c7";
    ctx.beginPath();
    ctx.ellipse(mx - r * 0.1, my, r * 0.62, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx + r * 0.44, my);
    ctx.lineTo(mx + r * 0.82, my - r * 0.32);
    ctx.lineTo(mx + r * 0.82, my + r * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(mx - r * 0.42, my - r * 0.05, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "yarn") {
    ctx.fillStyle = "#d97a89";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.64, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fde6ea";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.42, -0.5, 1.8);
    ctx.moveTo(mx - r * 0.35, my + r * 0.2);
    ctx.quadraticCurveTo(mx, my - r * 0.3, mx + r * 0.42, my - r * 0.05);
    ctx.stroke();
  } else if (k === "teatin" || k === "watering" || k === "pots" || k === "catnip" || k === "mat") {
    ctx.fillStyle = piece.accent;
    ctx.beginPath();
    ctx.ellipse(mx - r * 0.32, my - r * 0.1, r * 0.46, r * 0.28, -0.6, 0, Math.PI * 2);
    ctx.ellipse(mx + r * 0.32, my + r * 0.05, r * 0.46, r * 0.28, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === "notebook" || k === "starbook" || k === "journal" || k === "postcard") {
    ctx.fillStyle = "#fffdf7";
    roundRectPath(ctx, mx - r * 0.64, my - r * 0.74, r * 1.28, r * 1.48, 4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = piece.accent;
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.32, my - r * 0.24);
    ctx.lineTo(mx + r * 0.32, my - r * 0.24);
    ctx.moveTo(mx - r * 0.32, my + r * 0.18);
    ctx.lineTo(mx + r * 0.18, my + r * 0.18);
    ctx.stroke();
    if (k === "starbook") {
      ctx.fillStyle = "#f2cf6c";
      ctx.beginPath();
      ctx.arc(mx + r * 0.28, my + r * 0.2, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (k === "camera") {
    ctx.fillStyle = "#fff8ee";
    roundRectPath(ctx, mx - r * 0.78, my - r * 0.48, r * 1.56, r * 1.08, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.06, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e06d70";
    ctx.beginPath();
    ctx.arc(mx + r * 0.48, my - r * 0.26, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "sunhat") {
    ctx.fillStyle = "#f9d66b";
    ctx.beginPath();
    ctx.ellipse(mx, my + r * 0.1, r * 0.82, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#eb9d7f";
    roundRectPath(ctx, mx - r * 0.42, my - r * 0.18, r * 0.84, r * 0.22, 4);
    ctx.fill();
    ctx.fillStyle = "#ffe596";
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.16, r * 0.38, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
  } else if (k === "lantern" || k === "flashlight") {
    ctx.fillStyle = "#ffe48a";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff9dc";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "honey") {
    ctx.fillStyle = "#f2b84b";
    roundRectPath(ctx, mx - r * 0.54, my - r * 0.36, r * 1.08, r * 1.06, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff4d1";
    roundRectPath(ctx, mx - r * 0.48, my - r * 0.58, r * 0.96, r * 0.32, 5);
    ctx.fill();
    ctx.stroke();
  } else {
    // 温暖通用的手绘小花朵徽记
    ctx.fillStyle = piece.accent;
    ctx.globalAlpha = 0.82;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(mx + Math.cos(a) * r * 0.36, my + Math.sin(a) * r * 0.36, r * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

// 过关时的温馨“盖箱系丝带”庆祝动画
export function drawClosingRibbon(ctx, level, boardRect, cellSize, p) {
  const { x, y, w, h } = boardRect;
  const pad = Math.max(12, cellSize * 0.24);
  const outerX = x - pad;
  const outerY = y - pad;
  const outerW = w + pad * 2;
  const outerH = h + pad * 2;
  const ribbonColor = level.theme.ribbon || "#eb9d7f";

  const lidP = Math.min(1, p * 1.8);
  const bowP = Math.max(0, Math.min(1, (p - 0.35) / 0.65));

  ctx.save();
  // 半透明柔光箱盖轻落
  ctx.globalAlpha = lidP * 0.36;
  ctx.fillStyle = "#fffaf0";
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.fill();

  // 横竖十字丝带滑入
  ctx.globalAlpha = Math.min(1, lidP * 1.2);
  ctx.fillStyle = ribbonColor;
  const rw = Math.max(18, cellSize * 0.34);
  const hLen = outerW * lidP;
  const vLen = outerH * lidP;
  ctx.fillRect(outerX, outerY + outerH / 2 - rw / 2, hLen, rw);
  ctx.fillRect(outerX + outerW / 2 - rw / 2, outerY, rw, vLen);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(outerX, outerY + outerH / 2 - rw / 2, hLen, rw);
  ctx.strokeRect(outerX + outerW / 2 - rw / 2, outerY, rw, vLen);

  // 中央可爱蝴蝶结弹出
  if (bowP > 0) {
    const scale = 0.2 + Math.sin(bowP * Math.PI * 0.65) * 0.9;
    const cx = outerX + outerW / 2;
    const cy = outerY + outerH / 2;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.fillStyle = ribbonColor;
    ctx.beginPath();
    ctx.ellipse(-rw * 0.9, 0, rw * 0.85, rw * 0.56, -0.25, 0, Math.PI * 2);
    ctx.ellipse(rw * 0.9, 0, rw * 0.85, rw * 0.56, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff5dc";
    ctx.beginPath();
    ctx.arc(0, 0, rw * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// 绘制飘浮的治愈微尘与花瓣粒子
export function drawAmbientParticles(ctx, particles) {
  ctx.save();
  for (const p of particles) {
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    if (p.shape === "petal") {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === "star") {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.setTransform(p.dpr, 0, 0, p.dpr, 0, 0);
  }
  ctx.restore();
}
