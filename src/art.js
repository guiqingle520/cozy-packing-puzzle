// 手绘卡通 / 清新治愈风 Canvas 绘制引擎（全物件专属手绘插画版）
const INK = "#573b2b";

let paperPatternCanvas = null;

/**
 * 创建或复用离屏水彩纸纹平铺图案。
 *
 * @param {CanvasRenderingContext2D} ctx 目标 2D 绘图上下文
 * @returns {CanvasPattern|null} 可复用的纸纹图案
 */
export function getPaperPattern(ctx) {
  if (!paperPatternCanvas) {
    paperPatternCanvas = document.createElement("canvas");
    paperPatternCanvas.width = 160;
    paperPatternCanvas.height = 160;
    const pctx = paperPatternCanvas.getContext("2d");
    pctx.fillStyle = "rgba(0,0,0,0)";
    pctx.fillRect(0, 0, 160, 160);
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * 160;
      const y = Math.random() * 160;
      const r = Math.random() * 1.4;
      pctx.fillStyle =
        Math.random() > 0.5 ? "rgba(130, 98, 68, 0.032)" : "rgba(255, 255, 255, 0.09)";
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

/**
 * 绘制圆角矩形路径（自动钳制圆角半径不超过短边一半）。
 *
 * @param {CanvasRenderingContext2D} ctx 目标 2D 绘图上下文
 * @param {number} x 左上角 X 坐标
 * @param {number} y 左上角 Y 坐标
 * @param {number} w 宽度
 * @param {number} h 高度
 * @param {number} r 圆角半径
 */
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
export function drawStorageBox(ctx, level, boardRect, cellSize, time, decorPulse = {}, showTag = true) {
  const { x, y, w, h } = boardRect;
  const pad = Math.max(12, cellSize * 0.24);
  const outerX = x - pad;
  const outerY = y - pad;
  const outerW = w + pad * 2;
  const outerH = h + pad * 2;
  const t = level.theme;

  ctx.save();
  ctx.fillStyle = "rgba(133, 81, 32, 0.21)";
  roundRectPath(ctx, outerX + 3, outerY + 7, outerW, outerH, 24);
  ctx.fill();

  ctx.fillStyle = t.boxBg;
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.fill();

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

  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.stroke();

  ctx.strokeStyle = "rgba(74, 59, 50, 0.18)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  roundRectPath(ctx, outerX + 7, outerY + 7, outerW - 14, outerH - 14, 16);
  ctx.stroke();
  ctx.setLineDash([]);

  if (showTag) {
    const tagW = Math.min(134, outerW * 0.46);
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
    ctx.fillText(t.label, tagX + tagW / 2, tagY + tagH / 2 + 0.5, tagW - 6);
  }

  ctx.fillStyle = t.cellBg;
  roundRectPath(ctx, x - 4, y - 4, w + 8, h + 8, 14);
  ctx.fill();
  ctx.strokeStyle = t.boxBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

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
        ctx.fillStyle =
          (r + c) % 2 === 0 ? "rgba(255,255,255,0.42)" : "rgba(220,198,166,0.16)";
        roundRectPath(ctx, cx + 3, cy + 3, cellSize - 6, cellSize - 6, 10);
        ctx.fill();
        ctx.strokeStyle = t.cellStroke;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        roundRectPath(ctx, cx + 4, cy + 4, cellSize - 8, cellSize - 8, 9);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  for (const b of level.blocked) {
    const cx = x + b.x * cellSize;
    const cy = y + b.y * cellSize;
    const key = b.kind === "cat_head" || b.kind === "cat_body" ? "cat" : b.kind;
    drawBlockedDecor(ctx, b.kind, cx, cy, cellSize, time, decorPulse[key] || 0);
  }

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
    ctx.fillStyle = "#8ab87c";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(mx + i * s * 0.07, my - s * 0.06, s * 0.1, s * 0.16, i * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === "lamp") {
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
    const breathe = Math.sin(time * 2.2) * (s * 0.025);
    const padX = s * 0.095;
    const padY = s * 0.16;
    const bodyX = cx + padX;
    const bodyY = cy + padY - breathe * 0.5;
    const bodyW = s * 2 - padX * 2;
    const bodyH = s - padY * 2 + breathe;
    ctx.fillStyle = "#f2b472";
    roundRectPath(ctx, bodyX, bodyY, bodyW, bodyH, bodyH * 0.48);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.6, s * 0.038);
    ctx.stroke();
    ctx.fillStyle = "#de924c";
    for (let i = 0; i < 3; i++) {
      roundRectPath(ctx, cx + s * (0.95 + i * 0.22), bodyY + s * 0.03, s * 0.1, bodyH * 0.36, s * 0.06);
      ctx.fill();
    }
    // 全部耳朵、五官、腮红与尾巴坐标按 cellSize 等比例缩放，防止小屏错位
    const earX = cx + s * 0.34;
    const earY = bodyY + s * 0.06;
    ctx.fillStyle = "#f2b472";
    ctx.beginPath();
    ctx.moveTo(earX - s * 0.1, earY + s * 0.12);
    ctx.lineTo(earX - s * 0.03, earY - s * 0.13);
    ctx.lineTo(earX + s * 0.15, earY + s * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(earX + s * 0.26, earY + s * 0.05);
    ctx.lineTo(earX + s * 0.39, earY - s * 0.14);
    ctx.lineTo(earX + s * 0.48, earY + s * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.4, s * 0.032);
    const eyeR = s * 0.07;
    const eyeY = my + s * 0.02;
    ctx.beginPath();
    ctx.arc(cx + s * 0.36, eyeY, eyeR, pulse > 0 ? Math.PI + 0.2 : 0.2, pulse > 0 ? -0.2 : Math.PI - 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + s * 0.56, eyeY, eyeR, pulse > 0 ? Math.PI + 0.2 : 0.2, pulse > 0 ? -0.2 : Math.PI - 0.2);
    ctx.stroke();
    ctx.fillStyle = pulse > 0 ? "rgba(235, 110, 105, 0.72)" : "rgba(235, 130, 120, 0.45)";
    const blushR = s * 0.062 + pulse * s * 0.024;
    ctx.beginPath();
    ctx.arc(cx + s * 0.3, my + s * 0.11, blushR, 0, Math.PI * 2);
    ctx.arc(cx + s * 0.62, my + s * 0.11, blushR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f2b472";
    ctx.lineWidth = Math.max(4.5, s * 0.125);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bodyX + bodyW - s * 0.15, my + s * 0.09);
    ctx.quadraticCurveTo(
      bodyX + bodyW + s * 0.03 + bounce,
      my - s * 0.16,
      bodyX + bodyW - s * 0.24,
      my - s * 0.19 - bounce * 0.6
    );
    ctx.stroke();
    const zOff = (time * 12) % 18;
    if (pulse > 0.1) {
      ctx.fillStyle = "#e06d70";
      ctx.font = `700 ${Math.round(Math.max(10, s * 0.22))}px "Nunito", sans-serif`;
      ctx.fillText("♥", cx + s * 0.72, cy + s * 0.06 - (1 - pulse) * s * 0.22);
    } else {
      ctx.fillStyle = "rgba(74,59,50,0.55)";
      ctx.font = `700 ${Math.round(Math.max(8, s * 0.16))}px "Nunito", sans-serif`;
      ctx.fillText("z", cx + s * 0.72, cy + s * 0.18 - zOff * (s / 64) * 0.4);
    }
  } else if (kind === "buckle") {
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

// 绘制一个完整的 polyomino 收纳物件（支持弹性缩放、旋转插值、倾斜与落格暖光）
export function drawPiece(ctx, piece, cells, originX, originY, cellSize, opts = {}) {
  const {
    scale = 1,
    scaleX = 1,
    scaleY = 1,
    offsetX = 0,
    offsetY = 0,
    angleRad = 0,
    glowAlpha = 0,
    glowColor = "#fff4cc",
    lifted = false,
    selected = false,
    hintGlow = false,
    invalid = false,
    alpha = 1,
  } = opts;

  if (!cells.length) return;

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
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
  ctx.translate(centerX + offsetX, centerY + offsetY);
  if (angleRad) ctx.rotate(angleRad);
  ctx.scale(scale * scaleX, scale * scaleY);
  ctx.translate(-centerX, -centerY);

  // 落格/旋转柔光圈
  if (glowAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = alpha * glowAlpha * 0.45;
    ctx.fillStyle = glowColor || piece.accent;
    for (const [cx, cy] of cells) {
      const px = originX + cx * cellSize + gap - 3;
      const py = originY + cy * cellSize + gap - 3;
      roundRectPath(ctx, px, py, cellSize - gap * 2 + 6, cellSize - gap * 2 + 6, 13);
      ctx.fill();
    }
    ctx.restore();
  }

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

  // 主体填充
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

  // 顶部柔和高光条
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

  // 内部手绘专属生活插画
  drawPieceDoodle(ctx, piece, cells, originX, originY, cellSize);

  // 外边界手绘深棕描边
  ctx.strokeStyle = selected ? "#d46b57" : hintGlow ? "#d99b26" : INK;
  ctx.lineWidth = selected || hintGlow ? 3.2 : lifted ? 2.8 : 2.3;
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

// 优先匹配特殊 ID，让同类物件可以有不同的插画。
function drawPieceDoodle(ctx, piece, cells, originX, originY, s) {
  let avgX = 0,
    avgY = 0;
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

  const k = piece.kind;
  const itemKey = piece.baseId || piece.id || "";
  const itemName = piece.name || "";

  // 1. 附属格温暖手绘纹理底纹
  ctx.save();
  ctx.strokeStyle = piece.accent;
  ctx.fillStyle = piece.accent;
  ctx.lineWidth = Math.max(1.2, s * 0.025);
  for (const [cx, cy] of cells) {
    const px = originX + cx * s;
    const py = originY + cy * s;
    const mx = px + s / 2;
    const my = py + s / 2;
    if (
      k === "towel" ||
      k === "blanket" ||
      k === "fleece" ||
      k === "linen" ||
      k === "catmat" ||
      k === "sleepingbag" ||
      k === "mat"
    ) {
      ctx.globalAlpha = 0.2;
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(px + s * 0.15, my + i * s * 0.22 - 1.5, s * 0.7, 3);
      }
    } else if (k === "baguette" || k === "cinnamon" || k === "roll") {
      ctx.globalAlpha = 0.28;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(mx - s * 0.18, my + s * 0.12);
      ctx.lineTo(mx + s * 0.18, my - s * 0.12);
      ctx.stroke();
    } else if (k === "ruler") {
      ctx.globalAlpha = 0.34;
      for (let i = 1; i <= 3; i++) {
        const lx = px + (s * i) / 4;
        ctx.beginPath();
        ctx.moveTo(lx, py + s * 0.14);
        ctx.lineTo(lx, py + s * (i === 2 ? 0.32 : 0.23));
        ctx.stroke();
      }
    } else if (k === "washi") {
      ctx.globalAlpha = 0.26;
      for (const [ox, oy] of [
        [-0.2, -0.15],
        [0.2, 0.15],
        [0.18, -0.2],
        [-0.18, 0.18],
      ]) {
        ctx.beginPath();
        ctx.arc(mx + ox * s, my + oy * s, s * 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (cx !== bestCell[0] || cy !== bestCell[1]) {
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.arc(mx - s * 0.18, my - s * 0.14, Math.max(1.8, s * 0.042), 0, Math.PI * 2);
      ctx.arc(mx + s * 0.16, my + s * 0.14, Math.max(2.2, s * 0.055), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 2. 主格中心精致生活插画
  const mx = originX + (bestCell[0] + 0.5) * s;
  const my = originY + (bestCell[1] + 0.5) * s;
  const r = s * 0.39;

  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.35, s * 0.032);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 优先匹配具有鲜明特征的特定物件 ID
  if (itemKey === "mask") {
    // 狐狸小面具
    ctx.fillStyle = "#fffdf8";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.72, my - r * 0.15);
    ctx.lineTo(mx - r * 0.62, my - r * 0.88);
    ctx.lineTo(mx - r * 0.15, my - r * 0.45);
    ctx.lineTo(mx + r * 0.15, my - r * 0.45);
    ctx.lineTo(mx + r * 0.62, my - r * 0.88);
    ctx.lineTo(mx + r * 0.72, my - r * 0.15);
    ctx.quadraticCurveTo(mx + r * 0.68, my + r * 0.62, mx, my + r * 0.82);
    ctx.quadraticCurveTo(mx - r * 0.68, my + r * 0.62, mx - r * 0.72, my - r * 0.15);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e06d5e";
    ctx.beginPath();
    ctx.arc(mx - r * 0.38, my + r * 0.25, r * 0.13, 0, Math.PI * 2);
    ctx.arc(mx + r * 0.38, my + r * 0.25, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx - r * 0.3, my - r * 0.02, r * 0.16, Math.PI + 0.3, -0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx + r * 0.3, my - r * 0.02, r * 0.16, Math.PI + 0.3, -0.3);
    ctx.stroke();
  } else if (itemKey === "candy") {
    // 红彤苹果糖
    ctx.strokeStyle = "#b88456";
    ctx.lineWidth = Math.max(2.2, s * 0.055);
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.2);
    ctx.lineTo(mx, my + r * 0.92);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.35, s * 0.032);
    ctx.fillStyle = "#e35b62";
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.18, r * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.ellipse(mx - r * 0.22, my - r * 0.34, r * 0.14, r * 0.08, -0.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemKey === "fan") {
    // 和风团扇
    ctx.strokeStyle = "#a8744c";
    ctx.lineWidth = Math.max(2.2, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(mx, my + r * 0.3);
    ctx.lineTo(mx, my + r * 0.92);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.35, s * 0.032);
    ctx.fillStyle = "#fff6ee";
    ctx.beginPath();
    ctx.ellipse(mx, my - r * 0.12, r * 0.68, r * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e37b6c";
    ctx.beginPath();
    ctx.arc(mx - r * 0.15, my - r * 0.15, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemKey === "windchime") {
    // 玻璃风铃
    ctx.fillStyle = "rgba(225, 246, 255, 0.88)";
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.22, r * 0.52, Math.PI, 0);
    ctx.lineTo(mx + r * 0.52, my + r * 0.08);
    ctx.lineTo(mx - r * 0.52, my + r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx, my + r * 0.08);
    ctx.lineTo(mx, my + r * 0.38);
    ctx.stroke();
    ctx.fillStyle = "#f7b2ad";
    roundRectPath(ctx, mx - r * 0.16, my + r * 0.36, r * 0.32, r * 0.56, 2);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "vinyl") {
    // 黑胶单曲碟
    ctx.fillStyle = "#454c59";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.74, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#eb9d7f";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemKey === "musicbox") {
    // 木质八音盒
    ctx.fillStyle = "#d99b72";
    roundRectPath(ctx, mx - r * 0.66, my - r * 0.36, r * 1.32, r * 0.96, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f7da7c";
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.12, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `700 ${Math.round(r * 0.78)}px "Nunito", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("♪", mx + r * 0.06, my - r * 0.62);
  } else if (itemKey === "tape" && itemName.includes("磁带")) {
    // 复古磁带盒
    ctx.fillStyle = "#fff8ee";
    roundRectPath(ctx, mx - r * 0.78, my - r * 0.5, r * 1.56, r * 1.0, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    roundRectPath(ctx, mx - r * 0.58, my - r * 0.3, r * 1.16, r * 0.46, 3);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(mx - r * 0.3, my - r * 0.07, r * 0.14, 0, Math.PI * 2);
    ctx.arc(mx + r * 0.3, my - r * 0.07, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "goggles") {
    // 滑雪护目镜
    ctx.fillStyle = "#fffaf2";
    roundRectPath(ctx, mx - r * 0.84, my - r * 0.42, r * 1.68, r * 0.84, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#7ec4e0";
    roundRectPath(ctx, mx - r * 0.68, my - r * 0.28, r * 1.36, r * 0.56, 7);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.42, my - r * 0.12);
    ctx.lineTo(mx - r * 0.16, my + r * 0.12);
    ctx.stroke();
  } else if (itemKey === "earmuff") {
    // 毛绒小白耳罩
    ctx.strokeStyle = piece.accent;
    ctx.lineWidth = Math.max(2.4, s * 0.055);
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.08, r * 0.58, Math.PI, 0);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.35, s * 0.032);
    ctx.fillStyle = "#fffaf5";
    ctx.beginPath();
    ctx.arc(mx - r * 0.56, my + r * 0.2, r * 0.3, 0, Math.PI * 2);
    ctx.arc(mx + r * 0.56, my + r * 0.2, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "gloves") {
    // 连指保暖手套
    ctx.fillStyle = "#fff6e3";
    roundRectPath(ctx, mx - r * 0.46, my - r * 0.62, r * 0.92, r * 1.18, 12);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx + r * 0.48, my + r * 0.02, r * 0.24, -1.2, 1.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    roundRectPath(ctx, mx - r * 0.5, my + r * 0.34, r * 1.0, r * 0.28, 4);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "socks") {
    // 软绒居家袜
    ctx.fillStyle = "#fff4f5";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.32, my - r * 0.65);
    ctx.lineTo(mx + r * 0.22, my - r * 0.65);
    ctx.lineTo(mx + r * 0.22, my + r * 0.12);
    ctx.quadraticCurveTo(mx + r * 0.68, my + r * 0.2, mx + r * 0.62, my + r * 0.52);
    ctx.quadraticCurveTo(mx + r * 0.52, my + r * 0.72, mx - r * 0.32, my + r * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    roundRectPath(ctx, mx - r * 0.36, my - r * 0.68, r * 0.62, r * 0.22, 3);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "mugset") {
    // 情侣马克杯
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, s * 0.045);
    ctx.beginPath();
    ctx.arc(mx + r * 0.48, my + r * 0.06, r * 0.24, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.35, s * 0.032);
    ctx.fillStyle = "#fff8f5";
    roundRectPath(ctx, mx - r * 0.48, my - r * 0.38, r * 0.96, r * 0.96, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e06d70";
    ctx.font = `700 ${Math.round(r * 0.62)}px "Nunito", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("♥", mx, my + r * 0.12);
  } else if (itemKey === "memoryframe") {
    // 四季相框回忆
    ctx.fillStyle = "#d99b66";
    roundRectPath(ctx, mx - r * 0.74, my - r * 0.58, r * 1.48, r * 1.16, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fffdf5";
    ctx.fillRect(mx - r * 0.54, my - r * 0.38, r * 1.08, r * 0.76);
    ctx.fillStyle = "#8ab87c";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.5, my + r * 0.36);
    ctx.lineTo(mx - r * 0.1, my - r * 0.06);
    ctx.lineTo(mx + r * 0.48, my + r * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f2cf6c";
    ctx.beginPath();
    ctx.arc(mx + r * 0.28, my - r * 0.14, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemKey === "dripper") {
    // 陶瓷手冲滤杯
    ctx.fillStyle = "#fffdf9";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.68, my - r * 0.48);
    ctx.lineTo(mx + r * 0.68, my - r * 0.48);
    ctx.lineTo(mx + r * 0.24, my + r * 0.38);
    ctx.lineTo(mx - r * 0.24, my + r * 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, mx - r * 0.52, my + r * 0.38, r * 1.04, r * 0.18, 4);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "beans") {
    // 烘焙咖啡豆
    ctx.fillStyle = "#7d5238";
    for (const [ox, oy, ang] of [
      [-0.26, -0.06, -0.35],
      [0.26, 0.12, 0.4],
    ]) {
      ctx.save();
      ctx.translate(mx + ox * r, my + oy * r);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.34, r * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.34);
      ctx.quadraticCurveTo(r * 0.12, 0, 0, r * 0.34);
      ctx.stroke();
      ctx.restore();
    }
  } else if (itemKey === "chestnut") {
    // 糖炒栗子
    ctx.fillStyle = "#915838";
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.68);
    ctx.quadraticCurveTo(mx + r * 0.86, my - r * 0.1, mx + r * 0.58, my + r * 0.54);
    ctx.lineTo(mx - r * 0.58, my + r * 0.54);
    ctx.quadraticCurveTo(mx - r * 0.86, my - r * 0.1, mx, my - r * 0.68);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e6c39c";
    roundRectPath(ctx, mx - r * 0.54, my + r * 0.28, r * 1.08, r * 0.3, 5);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "tangerine" || itemKey === "persimmon") {
    // 蜜橘 / 柿子酥
    ctx.fillStyle = itemKey === "persimmon" ? "#eb7d46" : "#f59b42";
    ctx.beginPath();
    ctx.ellipse(mx, my + r * 0.08, r * 0.66, r * 0.54, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#79a868";
    ctx.beginPath();
    ctx.ellipse(mx - r * 0.12, my - r * 0.44, r * 0.22, r * 0.11, -0.4, 0, Math.PI * 2);
    ctx.ellipse(mx + r * 0.14, my - r * 0.44, r * 0.22, r * 0.11, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "candle") {
    // 香薰玻璃烛
    ctx.fillStyle = "#fff8e8";
    roundRectPath(ctx, mx - r * 0.46, my - r * 0.16, r * 0.92, r * 0.84, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffad42";
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.76);
    ctx.quadraticCurveTo(mx + r * 0.28, my - r * 0.34, mx, my - r * 0.22);
    ctx.quadraticCurveTo(mx - r * 0.28, my - r * 0.34, mx, my - r * 0.76);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "buttons") {
    // 木质纽扣
    ctx.fillStyle = "#deb083";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    for (const [ox, oy] of [
      [-0.2, -0.2],
      [0.2, -0.2],
      [-0.2, 0.2],
      [0.2, 0.2],
    ]) {
      ctx.beginPath();
      ctx.arc(mx + ox * r, my + oy * r, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (itemKey === "bell") {
    // 摇铃手摇锤
    ctx.fillStyle = "#f2c85b";
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.05, r * 0.5, Math.PI, 0);
    ctx.lineTo(mx + r * 0.6, my + r * 0.42);
    ctx.lineTo(mx - r * 0.6, my + r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#a67046";
    roundRectPath(ctx, mx - r * 0.14, my - r * 0.82, r * 0.28, r * 0.36, 4);
    ctx.fill();
    ctx.stroke();
  } else if (itemKey === "maple") {
    // 枫叶书签
    ctx.fillStyle = "#e37254";
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.74);
    ctx.lineTo(mx + r * 0.26, my - r * 0.26);
    ctx.lineTo(mx + r * 0.72, my - r * 0.18);
    ctx.lineTo(mx + r * 0.34, my + r * 0.2);
    ctx.lineTo(mx + r * 0.44, my + r * 0.62);
    ctx.lineTo(mx, my + r * 0.38);
    ctx.lineTo(mx - r * 0.44, my + r * 0.62);
    ctx.lineTo(mx - r * 0.34, my + r * 0.2);
    ctx.lineTo(mx - r * 0.72, my - r * 0.18);
    ctx.lineTo(mx - r * 0.26, my - r * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (k === "onigiri") {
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
    ctx.fillStyle = "#e48b79";
    ctx.beginPath();
    ctx.ellipse(mx - r * 0.34, my + r * 0.04, r * 0.13, r * 0.08, 0, 0, Math.PI * 2);
    ctx.moveTo(mx + r * 0.47, my + r * 0.04);
    ctx.ellipse(mx + r * 0.34, my + r * 0.04, r * 0.13, r * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(mx - r * 0.18, my - r * 0.11, r * 0.062, 0, Math.PI * 2);
    ctx.moveTo(mx + r * 0.242, my - r * 0.11);
    ctx.arc(mx + r * 0.18, my - r * 0.11, r * 0.062, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(0.75, r * 0.074);
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.025, r * 0.08, 0, Math.PI);
    ctx.stroke();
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
  } else if (k === "baguette") {
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(-0.35);
    ctx.fillStyle = "#e8ad5a";
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.88, r * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fff2d6";
    for (const ox of [-0.36, 0, 0.36]) {
      ctx.beginPath();
      ctx.moveTo(ox * r - r * 0.1, -r * 0.18);
      ctx.lineTo(ox * r + r * 0.1, r * 0.18);
      ctx.stroke();
    }
    ctx.restore();
  } else if (k === "cinnamon") {
    ctx.fillStyle = "#d9985f";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fff7eb";
    ctx.lineWidth = Math.max(2, s * 0.042);
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.46, 0, Math.PI * 1.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.2, 0.4, Math.PI * 1.8);
    ctx.stroke();
  } else if (k === "macaron") {
    ctx.fillStyle = "#f5a9b8";
    roundRectPath(ctx, mx - r * 0.72, my - r * 0.52, r * 1.44, r * 0.42, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff8ee";
    roundRectPath(ctx, mx - r * 0.76, my - r * 0.12, r * 1.52, r * 0.24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f5a9b8";
    roundRectPath(ctx, mx - r * 0.72, my + r * 0.1, r * 1.44, r * 0.4, 10);
    ctx.fill();
    ctx.stroke();
  } else if (k === "cookies" || k === "tart" || k === "puff") {
    ctx.fillStyle = k === "tart" ? "#ffd966" : k === "puff" ? "#f5cfa0" : "#f2be6b";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (k === "tart") {
      ctx.fillStyle = "#e06d70";
      ctx.beginPath();
      ctx.arc(mx - r * 0.16, my - r * 0.06, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7fa87f";
      ctx.beginPath();
      ctx.arc(mx + r * 0.2, my + r * 0.12, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
    } else if (k === "puff") {
      ctx.fillStyle = "#fffaf0";
      ctx.beginPath();
      ctx.arc(mx, my - r * 0.22, r * 0.36, Math.PI, 0);
      ctx.fill();
    } else {
      ctx.fillStyle = "#8f5e3b";
      for (const [ox, oy] of [
        [-0.25, -0.2],
        [0.22, -0.15],
        [0, 0.24],
        [0.25, 0.2],
      ]) {
        ctx.beginPath();
        ctx.arc(mx + ox * r, my + oy * r, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (k === "cakeknife") {
    ctx.fillStyle = "#e8eff5";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.76, my - r * 0.16);
    ctx.lineTo(mx + r * 0.18, my - r * 0.42);
    ctx.lineTo(mx + r * 0.18, my + r * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#c98b55";
    roundRectPath(ctx, mx + r * 0.18, my - r * 0.2, r * 0.6, r * 0.3, 5);
    ctx.fill();
    ctx.stroke();
  } else if (k === "piping") {
    ctx.fillStyle = "#fffaf2";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.56, my - r * 0.62);
    ctx.lineTo(mx + r * 0.44, my - r * 0.62);
    ctx.lineTo(mx + r * 0.06, my + r * 0.42);
    ctx.lineTo(mx - r * 0.18, my + r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#8ebcd4";
    ctx.fillRect(mx - r * 0.16, my + r * 0.42, r * 0.2, r * 0.24);
    ctx.strokeRect(mx - r * 0.16, my + r * 0.42, r * 0.2, r * 0.24);
  } else if (k === "sausage") {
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
    ctx.fillStyle = itemKey === "goldfish" ? "#eb7b59" : "#76a4c7";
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
  } else if (k === "wand") {
    // 羽毛逗猫棒
    ctx.strokeStyle = "#a67b56";
    ctx.lineWidth = Math.max(2, s * 0.045);
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.65, my + r * 0.65);
    ctx.lineTo(mx + r * 0.2, my - r * 0.2);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.35, s * 0.032);
    ctx.fillStyle = "#fff8f0";
    ctx.beginPath();
    ctx.ellipse(mx + r * 0.42, my - r * 0.44, r * 0.42, r * 0.2, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f2cf6c";
    ctx.beginPath();
    ctx.arc(mx + r * 0.14, my - r * 0.12, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === "catmat") {
    // 猫爪抓抓垫
    ctx.fillStyle = "#d99d62";
    ctx.beginPath();
    ctx.ellipse(mx, my + r * 0.16, r * 0.34, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [ox, oy] of [
      [-0.34, -0.22],
      [-0.11, -0.36],
      [0.14, -0.36],
      [0.36, -0.22],
    ]) {
      ctx.beginPath();
      ctx.arc(mx + ox * r, my + oy * r, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (k === "catnip") {
    // 猫薄荷小抱枕 / 草莓针插
    ctx.fillStyle = "#fff8ee";
    roundRectPath(ctx, mx - r * 0.62, my - r * 0.52, r * 1.24, r * 1.04, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    ctx.beginPath();
    ctx.ellipse(mx - r * 0.12, my, r * 0.24, r * 0.13, -0.5, 0, Math.PI * 2);
    ctx.ellipse(mx + r * 0.14, my + r * 0.04, r * 0.22, r * 0.12, 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "teatin") {
    // 茶叶圆铁罐
    ctx.fillStyle = "#fff9ef";
    roundRectPath(ctx, mx - r * 0.54, my - r * 0.48, r * 1.08, r * 1.06, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    roundRectPath(ctx, mx - r * 0.6, my - r * 0.62, r * 1.2, r * 0.26, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(mx, my + r * 0.08, r * 0.26, r * 0.14, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "watering") {
    // 喷壶 / 细口手冲壶
    ctx.fillStyle = "#fffaf2";
    roundRectPath(ctx, mx - r * 0.44, my - r * 0.26, r * 0.88, r * 0.84, 9);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.44, my + r * 0.1);
    ctx.lineTo(mx - r * 0.86, my - r * 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx + r * 0.44, my + r * 0.14, r * 0.24, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  } else if (k === "pots") {
    // 陶土小花盆
    ctx.fillStyle = "#d9825b";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.54, my - r * 0.06);
    ctx.lineTo(mx + r * 0.54, my - r * 0.06);
    ctx.lineTo(mx + r * 0.38, my + r * 0.64);
    ctx.lineTo(mx - r * 0.38, my + r * 0.64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#79ab6a";
    ctx.beginPath();
    ctx.ellipse(mx - r * 0.22, my - r * 0.34, r * 0.26, r * 0.14, -0.6, 0, Math.PI * 2);
    ctx.ellipse(mx + r * 0.22, my - r * 0.34, r * 0.26, r * 0.14, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === "trowel") {
    // 园艺小铲 / 黄铜勺
    ctx.fillStyle = "#e8eff5";
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.78);
    ctx.quadraticCurveTo(mx + r * 0.52, my - r * 0.24, mx + r * 0.32, my + r * 0.14);
    ctx.lineTo(mx - r * 0.32, my + r * 0.14);
    ctx.quadraticCurveTo(mx - r * 0.52, my - r * 0.24, mx, my - r * 0.78);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#b87d4b";
    roundRectPath(ctx, mx - r * 0.14, my + r * 0.14, r * 0.28, r * 0.62, 5);
    ctx.fill();
    ctx.stroke();
  } else if (k === "seeds") {
    // 种子信封袋
    ctx.fillStyle = "#fff9eb";
    roundRectPath(ctx, mx - r * 0.56, my - r * 0.66, r * 1.12, r * 1.32, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#7fa87f";
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.08, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "shears") {
    // 园艺剪 / 刺绣小剪刀
    ctx.strokeStyle = "#7b8a9e";
    ctx.lineWidth = Math.max(2.2, s * 0.048);
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.26, my + r * 0.18);
    ctx.lineTo(mx + r * 0.36, my - r * 0.64);
    ctx.moveTo(mx + r * 0.26, my + r * 0.18);
    ctx.lineTo(mx - r * 0.36, my - r * 0.64);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.35, s * 0.032);
    ctx.fillStyle = piece.accent;
    ctx.beginPath();
    ctx.arc(mx - r * 0.34, my + r * 0.38, r * 0.24, 0, Math.PI * 2);
    ctx.arc(mx + r * 0.34, my + r * 0.38, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === "soil") {
    // 营养麻布袋
    ctx.fillStyle = "#c9ad8d";
    roundRectPath(ctx, mx - r * 0.58, my - r * 0.3, r * 1.16, r * 0.96, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#dec4a4";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.24, my - r * 0.3);
    ctx.lineTo(mx - r * 0.42, my - r * 0.62);
    ctx.lineTo(mx + r * 0.42, my - r * 0.62);
    ctx.lineTo(mx + r * 0.24, my - r * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (k === "tags") {
    // 木质挂牌 / 香囊吊牌
    ctx.fillStyle = "#fff6e5";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.46, my - r * 0.34);
    ctx.lineTo(mx, my - r * 0.72);
    ctx.lineTo(mx + r * 0.46, my - r * 0.34);
    ctx.lineTo(mx + r * 0.46, my + r * 0.64);
    ctx.lineTo(mx - r * 0.46, my + r * 0.64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.38, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "watercolor") {
    // 水彩颜料盘
    ctx.fillStyle = "#fffdf8";
    roundRectPath(ctx, mx - r * 0.76, my - r * 0.54, r * 1.52, r * 1.08, 6);
    ctx.fill();
    ctx.stroke();
    const cols = ["#e06d70", "#f2cf6c", "#7fa87f", "#6fb3cf", "#b589c9", "#eb9d7f"];
    cols.forEach((c, idx) => {
      const cx = mx - r * 0.44 + (idx % 3) * r * 0.44;
      const cy = my - r * 0.22 + Math.floor(idx / 3) * r * 0.44;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (k === "origami") {
    // 千纸鹤折纸
    ctx.fillStyle = "#fff9ee";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.75, my + r * 0.18);
    ctx.lineTo(mx + r * 0.05, my - r * 0.66);
    ctx.lineTo(mx + r * 0.72, my + r * 0.12);
    ctx.lineTo(mx, my + r * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx + r * 0.05, my - r * 0.66);
    ctx.lineTo(mx, my + r * 0.58);
    ctx.stroke();
  } else if (k === "penbox") {
    // 钢笔尖徽记
    ctx.fillStyle = "#f5d77f";
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.78);
    ctx.lineTo(mx + r * 0.46, my + r * 0.12);
    ctx.lineTo(mx + r * 0.28, my + r * 0.66);
    ctx.lineTo(mx - r * 0.28, my + r * 0.66);
    ctx.lineTo(mx - r * 0.46, my + r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.76);
    ctx.lineTo(mx, my + r * 0.06);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.12, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "washi") {
    // 和纸胶带卷 / 软皮尺
    ctx.fillStyle = piece.accent;
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(mx, my, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (k === "ruler") {
    // 胡桃木尺 / 口琴 / 钥匙板
    ctx.fillStyle = "#fff6e3";
    roundRectPath(ctx, mx - r * 0.8, my - r * 0.34, r * 1.6, r * 0.68, 5);
    ctx.fill();
    ctx.stroke();
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(mx + i * r * 0.26, my - r * 0.32);
      ctx.lineTo(mx + i * r * 0.26, my - r * (i % 2 === 0 ? 0.02 : 0.14));
      ctx.stroke();
    }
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
    } else if (k === "postcard") {
      ctx.fillStyle = "#eb9d7f";
      ctx.fillRect(mx + r * 0.18, my - r * 0.56, r * 0.26, r * 0.22);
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
    if (k === "flashlight") {
      ctx.fillStyle = "#fff3d1";
      roundRectPath(ctx, mx - r * 0.26, my - r * 0.2, r * 0.52, r * 0.88, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffe07d";
      ctx.beginPath();
      ctx.moveTo(mx - r * 0.44, my - r * 0.62);
      ctx.lineTo(mx + r * 0.44, my - r * 0.62);
      ctx.lineTo(mx + r * 0.28, my - r * 0.2);
      ctx.lineTo(mx - r * 0.28, my - r * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = "#ffe48a";
      ctx.beginPath();
      ctx.arc(mx, my, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff9dc";
      ctx.beginPath();
      ctx.arc(mx, my, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (k === "honey") {
    ctx.fillStyle = "#f2b84b";
    roundRectPath(ctx, mx - r * 0.54, my - r * 0.36, r * 1.08, r * 1.06, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff4d1";
    roundRectPath(ctx, mx - r * 0.48, my - r * 0.58, r * 0.96, r * 0.32, 5);
    ctx.fill();
    ctx.stroke();
  } else if (k === "mat" || k === "sleepingbag") {
    // 卷筒野餐垫 / 羽绒睡袋卷
    ctx.fillStyle = "#fff9ef";
    roundRectPath(ctx, mx - r * 0.74, my - r * 0.44, r * 1.48, r * 0.88, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    ctx.fillRect(mx - r * 0.34, my - r * 0.44, r * 0.16, r * 0.88);
    ctx.fillRect(mx + r * 0.18, my - r * 0.44, r * 0.16, r * 0.88);
  } else if (k === "stool") {
    // 折叠露营凳
    ctx.strokeStyle = "#8c6239";
    ctx.lineWidth = Math.max(2.2, s * 0.048);
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.5, my - r * 0.24);
    ctx.lineTo(mx + r * 0.46, my + r * 0.64);
    ctx.moveTo(mx + r * 0.5, my - r * 0.24);
    ctx.lineTo(mx - r * 0.46, my + r * 0.64);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.35, s * 0.032);
    ctx.fillStyle = piece.accent;
    roundRectPath(ctx, mx - r * 0.64, my - r * 0.52, r * 1.28, r * 0.3, 5);
    ctx.fill();
    ctx.stroke();
  } else if (k === "binoculars") {
    // 双筒望远镜
    ctx.fillStyle = "#6c8cab";
    roundRectPath(ctx, mx - r * 0.68, my - r * 0.5, r * 0.54, r * 1.0, 6);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, mx + r * 0.14, my - r * 0.5, r * 0.54, r * 1.0, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(mx - r * 0.16, my - r * 0.14, r * 0.32, r * 0.26);
    ctx.fillStyle = "#d9f2ff";
    ctx.beginPath();
    ctx.arc(mx - r * 0.41, my + r * 0.24, r * 0.16, 0, Math.PI * 2);
    ctx.arc(mx + r * 0.41, my + r * 0.24, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "thermos") {
    // 保温水壶
    ctx.fillStyle = "#fffaf2";
    roundRectPath(ctx, mx - r * 0.4, my - r * 0.46, r * 0.8, r * 1.18, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    roundRectPath(ctx, mx - r * 0.34, my - r * 0.72, r * 0.68, r * 0.3, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(mx - r * 0.4, my + r * 0.04, r * 0.8, r * 0.22);
  } else if (k === "shells") {
    // 海边扇贝壳
    ctx.fillStyle = "#ffe8ec";
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.1, r * 0.66, Math.PI, 0);
    ctx.lineTo(mx + r * 0.26, my + r * 0.58);
    ctx.lineTo(mx - r * 0.26, my + r * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = piece.accent;
    for (const ox of [-0.32, 0, 0.32]) {
      ctx.beginPath();
      ctx.moveTo(mx, my + r * 0.52);
      ctx.lineTo(mx + ox * r, my - r * 0.28);
      ctx.stroke();
    }
  } else if (k === "sunscreen") {
    // 防晒乳软管
    ctx.fillStyle = "#fff9eb";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.48, my - r * 0.62);
    ctx.lineTo(mx + r * 0.48, my - r * 0.62);
    ctx.lineTo(mx + r * 0.32, my + r * 0.42);
    ctx.lineTo(mx - r * 0.32, my + r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f5a638";
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.14, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    roundRectPath(ctx, mx - r * 0.24, my + r * 0.42, r * 0.48, r * 0.24, 3);
    ctx.fill();
    ctx.stroke();
  } else if (k === "sandals") {
    // 海滩人字拖
    ctx.fillStyle = "#fff8ee";
    ctx.beginPath();
    ctx.ellipse(mx, my, r * 0.46, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = piece.accent;
    ctx.lineWidth = Math.max(2.2, s * 0.048);
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.34, my + r * 0.16);
    ctx.lineTo(mx, my - r * 0.34);
    ctx.lineTo(mx + r * 0.34, my + r * 0.16);
    ctx.stroke();
  } else if (k === "buckle") {
    // 黄铜发条钥匙
    ctx.fillStyle = "#f5cf64";
    ctx.beginPath();
    ctx.arc(mx - r * 0.22, my - r * 0.22, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx + r * 0.04, my + r * 0.04);
    ctx.lineTo(mx + r * 0.62, my + r * 0.62);
    ctx.lineTo(mx + r * 0.42, my + r * 0.78);
    ctx.stroke();
  } else if (k === "linen" || k === "towel" || k === "blanket" || k === "fleece") {
    // 折叠衬衫 / 毛巾 / 针织毯
    ctx.fillStyle = "#fffdf8";
    roundRectPath(ctx, mx - r * 0.66, my - r * 0.54, r * 1.32, r * 1.08, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = piece.accent;
    if (k === "linen") {
      // 小衬衫领口
      ctx.beginPath();
      ctx.moveTo(mx - r * 0.36, my - r * 0.52);
      ctx.lineTo(mx, my - r * 0.12);
      ctx.lineTo(mx + r * 0.36, my - r * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // 束带蝴蝶结腰封
      ctx.fillRect(mx - r * 0.66, my - r * 0.12, r * 1.32, r * 0.24);
    }
  } else if (k === "pricesign") {
    // 手写价目牌：小木牌与挂绳
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.46, my - r * 0.4);
    ctx.lineTo(mx, my - r * 0.84);
    ctx.lineTo(mx + r * 0.46, my - r * 0.4);
    ctx.stroke();
    ctx.fillStyle = "#d9a66c";
    roundRectPath(ctx, mx - r * 0.76, my - r * 0.42, r * 1.52, r * 1.12, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fffaf0";
    for (const [offsetY, width] of [[-0.12, 0.9], [0.18, 0.62], [0.46, 0.76]]) {
      ctx.beginPath();
      ctx.moveTo(mx - r * 0.48, my + r * offsetY);
      ctx.lineTo(mx - r * 0.48 + r * width, my + r * offsetY);
      ctx.stroke();
    }
  } else if (k === "bingfen") {
    // 红糖冰粉：玻璃碗、糖水冰块与桂花碎
    ctx.fillStyle = "#e4f1ee";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.84, my - r * 0.28);
    ctx.lineTo(mx + r * 0.84, my - r * 0.28);
    ctx.quadraticCurveTo(mx + r * 0.7, my + r * 0.66, mx, my + r * 0.68);
    ctx.quadraticCurveTo(mx - r * 0.7, my + r * 0.66, mx - r * 0.84, my - r * 0.28);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#a85a2a";
    ctx.beginPath();
    ctx.ellipse(mx, my - r * 0.28, r * 0.72, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 244, 224, 0.75)";
    for (const offsetX of [-0.4, 0.18]) {
      ctx.fillRect(mx + r * offsetX, my - r * 0.38, r * 0.2, r * 0.18);
    }
    ctx.fillStyle = "#ffd45c";
    for (const [offsetX, offsetY] of [[-0.08, -0.2], [0.44, -0.3], [-0.46, -0.16]]) {
      ctx.beginPath();
      ctx.arc(mx + r * offsetX, my + r * offsetY, r * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.3, my + r * 0.84);
    ctx.lineTo(mx + r * 0.3, my + r * 0.84);
    ctx.stroke();
  } else if (k === "soda") {
    // 玻璃瓶老汽水：瓶盖、橘子汽水与气泡
    ctx.fillStyle = "#f7a84a";
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.18, my - r * 0.76);
    ctx.lineTo(mx + r * 0.18, my - r * 0.76);
    ctx.lineTo(mx + r * 0.18, my - r * 0.44);
    ctx.quadraticCurveTo(mx + r * 0.4, my - r * 0.24, mx + r * 0.4, my + r * 0.04);
    ctx.lineTo(mx + r * 0.4, my + r * 0.86);
    ctx.lineTo(mx - r * 0.4, my + r * 0.86);
    ctx.lineTo(mx - r * 0.4, my + r * 0.04);
    ctx.quadraticCurveTo(mx - r * 0.4, my - r * 0.24, mx - r * 0.18, my - r * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#d6534a";
    roundRectPath(ctx, mx - r * 0.24, my - r * 0.92, r * 0.48, r * 0.18, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(mx - r * 0.36, my + r * 0.12, r * 0.72, r * 0.34);
    for (const [offsetX, offsetY] of [[-0.12, -0.2], [0.16, -0.04], [0.04, 0.66]]) {
      ctx.beginPath();
      ctx.arc(mx + r * offsetX, my + r * offsetY, r * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (k === "xiaolongbao") {
    // 小笼包：竹蒸笼与三只带褶的包子
    ctx.fillStyle = "#fff8e8";
    for (const [offsetX, offsetY] of [[-0.44, -0.08], [0.44, -0.08], [0, -0.28]]) {
      const px = mx + r * offsetX;
      const py = my + r * offsetY;
      ctx.beginPath();
      ctx.moveTo(px - r * 0.36, py + r * 0.24);
      ctx.quadraticCurveTo(px - r * 0.34, py - r * 0.24, px, py - r * 0.4);
      ctx.quadraticCurveTo(px + r * 0.34, py - r * 0.24, px + r * 0.36, py + r * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px - r * 0.12, py - r * 0.1);
      ctx.lineTo(px, py - r * 0.34);
      ctx.lineTo(px + r * 0.12, py - r * 0.1);
      ctx.stroke();
    }
    ctx.fillStyle = "#d9a85f";
    roundRectPath(ctx, mx - r * 0.9, my + r * 0.14, r * 1.8, r * 0.62, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.9, my + r * 0.44);
    ctx.lineTo(mx + r * 0.9, my + r * 0.44);
    ctx.stroke();
  } else if (k === "grillsausage") {
    // 烤肠：竹签串起的焦香烤肠与刀花
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.86, my + r * 0.86);
    ctx.lineTo(mx - r * 0.4, my + r * 0.4);
    ctx.stroke();
    ctx.save();
    ctx.translate(mx + r * 0.08, my - r * 0.08);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = "#c9603c";
    roundRectPath(ctx, -r * 0.76, -r * 0.28, r * 1.52, r * 0.56, r * 0.28);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#ffd9a8";
    for (const offsetX of [-0.34, 0.04, 0.42]) {
      ctx.beginPath();
      ctx.moveTo(r * (offsetX - 0.1), -r * 0.14);
      ctx.lineTo(r * (offsetX + 0.08), r * 0.14);
      ctx.stroke();
    }
    ctx.restore();
  } else if (k === "cottoncandy") {
    // 棉花糖：竹签与蓬松糖云
    ctx.beginPath();
    ctx.moveTo(mx, my + r * 0.16);
    ctx.lineTo(mx, my + r * 0.9);
    ctx.stroke();
    ctx.fillStyle = "#f7b4cc";
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const angle = (i * Math.PI * 2) / 7;
      const px = mx + Math.cos(angle) * r * 0.42;
      const py = my - r * 0.26 + Math.sin(angle) * r * 0.34;
      ctx.moveTo(px + r * 0.3, py);
      ctx.arc(px, py, r * 0.3, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my - r * 0.26, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "sparkler") {
    // 仙女棒：细杆与四散火星
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.7, my + r * 0.84);
    ctx.lineTo(mx + r * 0.16, my - r * 0.16);
    ctx.stroke();
    ctx.strokeStyle = "#e69a2e";
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const length = i % 2 === 0 ? 0.66 : 0.46;
      ctx.beginPath();
      ctx.moveTo(mx + r * (0.16 + Math.cos(angle) * 0.2), my + r * (-0.16 + Math.sin(angle) * 0.2));
      ctx.lineTo(
        mx + r * (0.16 + Math.cos(angle) * length),
        my + r * (-0.16 + Math.sin(angle) * length),
      );
      ctx.stroke();
    }
    ctx.fillStyle = "#ffd45c";
    ctx.beginPath();
    ctx.arc(mx + r * 0.16, my - r * 0.16, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "coinbox") {
    // 零钱铁盒：投币口与两枚硬币
    ctx.fillStyle = "#f4cf62";
    for (const offsetX of [-0.3, 0.34]) {
      ctx.beginPath();
      ctx.arc(mx + r * offsetX, my - r * 0.42, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#8fb89a";
    roundRectPath(ctx, mx - r * 0.78, my - r * 0.22, r * 1.56, r * 0.98, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx - r * 0.3, my + r * 0.02);
    ctx.lineTo(mx + r * 0.3, my + r * 0.02);
    ctx.stroke();
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(mx, my + r * 0.42, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else if (k === "paperlantern") {
    // 纸灯笼：提绳、竹骨与流苏
    ctx.beginPath();
    ctx.moveTo(mx, my - r * 0.92);
    ctx.lineTo(mx, my - r * 0.6);
    ctx.moveTo(mx, my + r * 0.6);
    ctx.lineTo(mx, my + r * 0.92);
    ctx.stroke();
    ctx.fillStyle = "#ee8266";
    ctx.beginPath();
    ctx.ellipse(mx, my, r * 0.66, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(mx, my, r * 0.28, r * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#8c5a43";
    for (const offsetY of [-0.68, 0.52]) {
      ctx.fillRect(mx - r * 0.32, my + r * offsetY, r * 0.64, r * 0.16);
    }
  } else {
    // 兜底：精致四叶小花徽记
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

// 为「拾光小物图鉴」在迷你 Canvas 上居中绘制任意物件缩略图
/**
 * 在迷你 Canvas 上居中绘制任意物件缩略图，供「拾光小物图鉴」使用。
 *
 * @param {HTMLCanvasElement} canvas 目标画布
 * @param {object} piece 物件配置对象
 * @param {number} [cssSize=56] 逻辑像素尺寸
 */
export function renderPieceThumbnail(canvas, piece, cssSize = 56) {
  if (!canvas || !piece) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = cssSize * dpr;
  canvas.height = cssSize * dpr;
  canvas.style.width = `${cssSize}px`;
  canvas.style.height = `${cssSize}px`;

  const c = canvas.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, cssSize, cssSize);

  const cells = piece.cells || [[0, 0]];
  let maxX = 0,
    maxY = 0;
  for (const [cx, cy] of cells) {
    if (cx + 1 > maxX) maxX = cx + 1;
    if (cy + 1 > maxY) maxY = cy + 1;
  }
  const pad = 6;
  const cellSize = Math.min((cssSize - pad * 2) / Math.max(1, maxX), (cssSize - pad * 2) / Math.max(1, maxY), 26);
  const ox = (cssSize - maxX * cellSize) / 2;
  const oy = (cssSize - maxY * cellSize) / 2;
  drawPiece(c, piece, cells, ox, oy, cellSize);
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

  const lidP = Math.min(1, p / 0.48);
  const lidEase = 1 - (1 - lidP) ** 3;
  const wrapP = Math.max(0, Math.min(1, (p - 0.23) / 0.46));
  const bowP = Math.max(0, Math.min(1, (p - 0.61) / 0.39));

  ctx.save();
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.clip();
  ctx.globalAlpha = lidEase * 0.9;
  ctx.fillStyle = level.theme.boxBg;
  roundRectPath(ctx, outerX, outerY, outerW, Math.max(1, outerH * lidEase), 22);
  ctx.fill();

  const lidLight = ctx.createLinearGradient(outerX, outerY, outerX + outerW, outerY + outerH);
  lidLight.addColorStop(0, "rgba(255, 250, 228, .75)");
  lidLight.addColorStop(1, "rgba(255, 250, 228, .08)");
  ctx.fillStyle = lidLight;
  roundRectPath(ctx, outerX, outerY, outerW, Math.max(1, outerH * lidEase), 22);
  ctx.fill();

  ctx.strokeStyle = level.theme.boxBorder;
  ctx.lineWidth = 2;
  roundRectPath(ctx, outerX, outerY, outerW, outerH, 22);
  ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.fillStyle = ribbonColor;
  const rw = Math.max(18, cellSize * 0.34);
  const hLen = outerW * wrapP;
  const vLen = outerH * wrapP;
  ctx.fillRect(outerX, outerY + outerH / 2 - rw / 2, hLen, rw);
  ctx.fillRect(outerX + outerW / 2 - rw / 2, outerY, rw, vLen);
  ctx.fillStyle = "rgba(255, 249, 223, 0.55)";
  ctx.fillRect(outerX, outerY + outerH / 2 - rw * 0.32, hLen, 1.5);
  ctx.fillRect(outerX + outerW / 2 - rw * 0.32, outerY, 1.5, vLen);

  if (bowP > 0) {
    const scale = 1 - (1 - bowP) ** 3 + Math.sin(bowP * Math.PI) * 0.27;
    const cx = outerX + outerW / 2;
    const cy = outerY + outerH / 2;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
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
