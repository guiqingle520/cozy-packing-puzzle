import { roundRectPath } from "./art.js";

const WIN_WAVE_TIMES = [0.28, 0.59, 0.78];
const TAU = Math.PI * 2;
const PAPER = "#fffaf0";
const CREAM = "#fff4cc";
const PEACH = "#eb9d7f";
const MATCHA = "#7fa87f";
const BUTTER = "#f2cf6c";
const SKY = "#8ebcd4";
const CORAL = "#cd7966";
const CONFETTI = [PEACH, MATCHA, BUTTER, SKY, "#ccabcb", "#f7ddab"];

const WEATHER = {
  cozy_day: {
    light: "rgba(243, 196, 123, 0.15)", count: 26,
    kinds: ["petal", "dot", "seed", "dot", "petal", "dot"],
    colors: ["#e9a39d", "#d6a968", "#bda482", "#e1b580", "#edb5ad", "#c4a175"],
  },
  rain: {
    light: "rgba(131, 168, 192, 0.17)", count: 38,
    kinds: ["rain", "mist", "rain", "rain", "waterRing", "rain"],
    colors: ["#779fb9", SKY, "#8badbf", SKY, "#739fb8", "#8aaec1"],
  },
  cat: {
    light: "rgba(246, 191, 102, 0.18)", count: 27,
    kinds: ["dot", "dot", "firefly", "dot", "dot", "dot", "paw", "dot", "heart"],
    colors: ["#d7a86e", BUTTER, "#dda965", "#e5bd83", PEACH, "#d7ad75", "#ca9b79", "#d7b278", PEACH],
  },
  night: {
    light: "rgba(131, 145, 183, 0.17)", count: 27,
    kinds: ["firefly", "star", "firefly", "dot", "firefly", "star"],
    colors: ["#d9ae58", "#c9a25d", BUTTER, "#9eabc8", "#d3aa5f", "#aab3d0"],
  },
  autumn_warm: {
    light: "rgba(237, 163, 87, 0.17)", count: 29,
    kinds: ["maple", "dot", "steam", "ginkgo", "dot", "dot"],
    colors: ["#c97751", "#d1a66a", "#bb9776", "#daad59", "#d0945d", "#dea660"],
  },
  winter: {
    light: "rgba(144, 181, 207, 0.17)", count: 30,
    kinds: ["snow", "dot", "star", "dot", "snow", "dot"],
    colors: ["#91b1c3", "#a0bac9", "#94afc0", "#b2c7d2", "#a6bdcd", "#a9bacb"],
  },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const random = (min, max) => min + (max - min) * Math.random();
const pointIsValid = (x, y) => Number.isFinite(x) && Number.isFinite(y);
const hasBoard = (rect, size) => rect && pointIsValid(rect.x, rect.y) &&
  pointIsValid(rect.w, rect.h) && rect.w > 0 && rect.h > 0 && Number.isFinite(size) && size > 0;

function weatherFor(level) {
  const explicit = (level?.weather || level?.theme?.weather || "").toString().trim().toLowerCase();
  if (Object.hasOwn(WEATHER, explicit)) return explicit;
  const text = [level?.title, level?.chapter, level?.theme?.label].join(" ");
  const hints = `${explicit} ${text}`;
  const id = Number(level?.id);
  if (id === 3 || /雨|rain|drizzle/.test(hints)) return "rain";
  if (id === 4 || id === 16 || /猫|\bcat\b/.test(hints) ||
      (Array.isArray(level?.blocked) && level.blocked.some(cell => /^(cat_head|cat)$/.test(cell?.kind ?? cell)))) return "cat";
  if (id === 15 || /冬|雪|winter|snow/.test(hints)) return "winter";
  if ([9, 10, 12].includes(id) || /秋|暖炉|咖啡|autumn|coffee/.test(hints)) return "autumn_warm";
  if (id === 7 || id === 13 || /星空|夏|夜|祭|night|firefl/.test(hints)) return "night";
  return "cozy_day";
}

function gridCells(cells) {
  const valid = [];
  if (!Array.isArray(cells)) return valid;
  for (const cell of cells) {
    const x = Array.isArray(cell) ? cell[0] : cell?.x;
    const y = Array.isArray(cell) ? cell[1] : cell?.y;
    if (pointIsValid(x, y)) valid.push([x, y]);
  }
  return valid;
}

function centroid(cells) {
  let x = 0;
  let y = 0;
  for (const [gx, gy] of cells) {
    x += gx;
    y += gy;
  }
  return [x / cells.length, y / cells.length];
}

function cellCenter([x, y], board, size) {
  return [board.x + (x + 0.5) * size, board.y + (y + 0.5) * size];
}

const spring = () => ({ value: 0, velocity: 0 });

// The closed-form damped spring keeps its feel at different frame rates.
function advanceSpring(state, target, dt, decay, frequency) {
  const delta = state.value - target;
  const sine = Math.sin(frequency * dt);
  const cosine = Math.cos(frequency * dt);
  const falloff = Math.exp(-decay * dt);
  const slope = (state.velocity + decay * delta) / frequency;
  const displacement = delta * cosine + slope * sine;
  state.value = target + falloff * displacement;
  state.velocity = falloff * (frequency * (slope * cosine - delta * sine) - decay * displacement);
  if (Math.abs(state.value - target) < 0.0006 && Math.abs(state.velocity) < 0.024) {
    state.value = target;
    state.velocity = 0;
  }
}

function strike(state, value) {
  state.value = value;
  state.velocity = 0;
}

// Shapes share a small local coordinate space so ambient and event particles
// use the same hand-drawn silhouettes at different sizes.
function drawShape(ctx, kind, size) {
  const s = size;
  ctx.beginPath();
  switch (kind) {
    case "stickerStar":
    case "star":
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.17, -s * 0.2, s * 0.85, 0);
      ctx.quadraticCurveTo(s * 0.17, s * 0.15, 0, s);
      ctx.quadraticCurveTo(-s * 0.17, s * 0.18, -s * 0.85, 0);
      ctx.quadraticCurveTo(-s * 0.17, -s * 0.16, 0, -s);
      break;
    case "heart":
      ctx.moveTo(0, s * 0.8);
      ctx.bezierCurveTo(-s * 1.75, -s * 0.25, -s * 0.72, -s * 1.4, 0, -s * 0.37);
      ctx.bezierCurveTo(s * 0.72, -s * 1.4, s * 1.75, -s * 0.25, 0, s * 0.8);
      break;
    case "petal":
      ctx.moveTo(-s, 0);
      ctx.bezierCurveTo(-s * 0.3, -s, s * 0.7, -s, s * 0.95, -s * 0.35);
      ctx.lineTo(s * 0.68, -s * 0.14);
      ctx.quadraticCurveTo(s * 0.86, -s * 0.14, s, s * 0.08);
      ctx.quadraticCurveTo(s * 0.57, s * 0.87, -s, 0);
      break;
    case "leaf":
      ctx.moveTo(-s, s * 0.6);
      ctx.quadraticCurveTo(-s * 0.65, -s * 0.8, s, -s * 0.63);
      ctx.quadraticCurveTo(s * 0.72, s, -s, s * 0.6);
      break;
    case "maple":
      ctx.moveTo(-s * 0.13, s);
      ctx.lineTo(-s * 0.15, s * 0.52);
      ctx.lineTo(-s, s * 0.16);
      ctx.lineTo(-s * 0.65, -s * 0.02);
      ctx.lineTo(-s * 0.84, -s * 0.65);
      ctx.lineTo(-s * 0.32, -s * 0.43);
      ctx.lineTo(0, -s);
      ctx.lineTo(s * 0.31, -s * 0.43);
      ctx.lineTo(s * 0.83, -s * 0.68);
      ctx.lineTo(s * 0.65, -s * 0.03);
      ctx.lineTo(s, s * 0.15);
      ctx.lineTo(s * 0.12, s * 0.53);
      ctx.lineTo(s * 0.06, s);
      break;
    case "ginkgo":
      ctx.moveTo(s * 0.12, s);
      ctx.lineTo(-s * 0.05, s * 0.33);
      ctx.quadraticCurveTo(-s * 1.35, -s * 0.12, -s, -s * 0.55);
      ctx.quadraticCurveTo(-s * 0.54, -s * 1.08, 0, -s * 0.76);
      ctx.quadraticCurveTo(s * 0.58, -s * 1.07, s, -s * 0.49);
      ctx.quadraticCurveTo(s * 1.25, -s * 0.06, s * 0.1, s * 0.33);
      ctx.lineTo(s * 0.25, s);
      break;
    case "drop":
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 2, s * 1.65, -s * 2, s * 1.65, 0, -s);
      break;
    case "paw":
      ctx.ellipse(0, s * 0.26, s * 0.65, s * 0.5, -0.08, 0, TAU);
      for (const [x, y] of [[-0.72, -0.34], [-0.26, -0.7], [0.26, -0.72], [0.72, -0.36]]) {
        ctx.moveTo((x + 0.2) * s, y * s);
        ctx.ellipse(x * s, y * s, s * 0.2, s * 0.27, x * 0.35, 0, TAU);
      }
      break;
    case "note":
      ctx.font = `600 ${s * 2.4}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("♪", 0, 0);
      return;
    case "snow":
      ctx.lineWidth = 0.85;
      for (let i = 0; i < 6; i++) {
        const angle = i * TAU / 6;
        const x = Math.cos(angle) * s;
        const y = Math.sin(angle) * s;
        ctx.moveTo(0, 0);
        ctx.lineTo(x, y);
        ctx.moveTo(x * 0.58 - y * 0.25, y * 0.58 + x * 0.25);
        ctx.lineTo(x * 0.58, y * 0.58);
        ctx.lineTo(x * 0.58 + y * 0.25, y * 0.58 - x * 0.25);
      }
      ctx.stroke();
      return;
    case "steam":
      ctx.lineWidth = 1.2;
      ctx.moveTo(-s * 0.35, s * 1.35);
      ctx.bezierCurveTo(-s * 1.1, s * 0.45, s * 1.05, s * 0.15, s * 0.25, -s * 0.65);
      ctx.quadraticCurveTo(-s * 0.32, -s * 1.22, s * 0.4, -s * 1.6);
      ctx.stroke();
      return;
    case "seed":
      ctx.lineWidth = 0.75;
      ctx.moveTo(-s * 0.24, s * 0.9);
      ctx.lineTo(s * 0.13, -s * 0.16);
      ctx.lineTo(-s * 0.63, -s * 0.65);
      ctx.moveTo(s * 0.13, -s * 0.16);
      ctx.lineTo(s * 0.17, -s * 0.99);
      ctx.moveTo(s * 0.13, -s * 0.16);
      ctx.lineTo(s * 0.9, -s * 0.67);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-s * 0.3, s, s * 0.17, s * 0.31, 0.35, 0, TAU);
      break;
    case "ribbon":
      ctx.moveTo(-s, -s * 0.4);
      ctx.quadraticCurveTo(-s * 0.2, -s * 0.78, s, -s * 0.21);
      ctx.lineTo(s * 0.86, s * 0.49);
      ctx.quadraticCurveTo(0, s * 0.13, -s, s * 0.38);
      break;
    default:
      ctx.arc(0, 0, s, 0, TAU);
  }
  ctx.closePath();
  ctx.fill();
  if (kind === "stickerStar") {
    ctx.strokeStyle = "#a96836";
    ctx.lineWidth = Math.max(1.2, s * 0.15);
    ctx.lineJoin = "round";
    ctx.stroke();
  }
}

function paintParticle(ctx, kind, x, y, size, color, alpha, angle = 0, flip = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (flip !== 1) ctx.scale(1, flip);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  drawShape(ctx, kind, size);
  ctx.restore();
}

function glow(ctx, x, y, radius, color, alpha = 1) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "rgba(255, 250, 240, 0)");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function atmosphere(profile, count) {
  return Array.from({ length: count }, (_, i) => {
    const j = i % profile.kinds.length;
    const kind = profile.kinds[j];
    const particle = {
      kind, x: Math.random(), y: Math.random(), phase: random(0, TAU),
      angle: random(-0.6, 0.6), turn: random(-0.65, 0.65),
      vx: random(-9, 13), vy: random(5, 19), size: random(2.4, 5.6),
      alpha: random(0.23, 0.51), color: profile.colors[j],
    };
    if (kind === "rain") {
      particle.vx = random(-53, -31);
      particle.vy = random(99, 150);
      particle.size = random(7, 16);
    } else if (kind === "mist") {
      particle.size = random(4, 8);
    } else if (kind === "waterRing") {
      particle.y = random(0.77, 0.97);
      particle.vx = 0;
      particle.vy = 0;
    } else if (kind === "steam" || kind === "firefly") {
      particle.vy = random(-14, -4);
    } else if (kind === "dot") {
      particle.size = random(0.8, 2.1);
    } else if (kind === "maple" || kind === "ginkgo") {
      particle.size = random(4.5, 7.2);
    }
    return particle;
  });
}

export class CozyVfx {
  constructor() {
    this.motion = globalThis.window?.matchMedia?.("(prefers-reduced-motion: reduce)");
    this.reduceMotion = false;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.clock = 0;
    this.weather = "cozy_day";
    this.ambient = atmosphere(WEATHER.cozy_day, WEATHER.cozy_day.count);
    this.pieces = new Map();
    this.particles = [];
    this.ripples = [];
    this.hints = [];
    this.links = new Map();
    this.transition = 0;
    this.win = null;
    this.shootingStar = null;
    this.shootingDelay = 4.8;
  }

  get reducedMotion() {
    return this.reduceMotion || Boolean(this.motion?.matches);
  }

  clearDecorativeMotion() {
    this.particles.length = 0;
    this.shootingStar = null;
    if (this.win) this.win.wave = WIN_WAVE_TIMES.length;
    for (const state of this.pieces.values()) {
      state.slide = null;
      state.tiltTarget = 0;
      for (const key of ["xScale", "yScale", "angle", "shake", "tilt", "lift"]) {
        state[key].value = 0;
        state[key].velocity = 0;
      }
    }
  }

  resize(viewW, viewH, dpr = 1) {
    if (Number.isFinite(viewW) && viewW > 0) this.width = viewW;
    if (Number.isFinite(viewH) && viewH > 0) this.height = viewH;
    if (Number.isFinite(dpr) && dpr > 0) this.dpr = dpr;
    // Ambient positions are fractional, so resize preserves their distribution.
  }

  setLevel(level, options = {}) {
    const weather = weatherFor(level);
    if (weather !== this.weather) {
      this.weather = weather;
      this.ambient = atmosphere(WEATHER[weather], WEATHER[weather].count);
    }
    this.pieces.clear();
    this.particles.length = 0;
    this.ripples.length = 0;
    this.hints.length = 0;
    this.links.clear();
    this.win = null;
    this.shootingStar = null;
    this.shootingDelay = 4.8;
    this.transition = options?.animateTransition === false ? 0 : 0.42;
  }

  update(dt, time) {
    const step = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this.clock = Number.isFinite(time) ? time : this.clock + step;
    if (!step) return;
    const reduced = this.reducedMotion;
    this.transition = Math.max(0, this.transition - step);

    for (const state of this.pieces.values()) {
      if (state.slide) {
        state.slide.age += step;
        if (state.slide.age >= state.slide.duration || reduced) state.slide = null;
      }
      state.tiltTarget *= Math.exp(-step * 10);
      advanceSpring(state.tilt, reduced ? 0 : state.tiltTarget, step, 21, 24);
      advanceSpring(state.lift, state.dragging ? (reduced ? 0.19 : 1) : 0, step, 23, 24);
      advanceSpring(state.angle, 0, step, 28, 25);
      advanceSpring(state.xScale, 0, step, 19, 24);
      advanceSpring(state.yScale, 0, step, 19, 24);
      advanceSpring(state.shake, 0, step, 15, 49);
      state.glow = Math.max(0, state.glow - step * 2.35);
    }

    // Positions and sizes stay in Canvas CSS pixels, including on HiDPI displays.
    const w = this.width || 640;
    const h = this.height || 480;
    const drift = reduced ? 0 : step;
    for (const p of this.ambient) {
      if (p.kind === "waterRing") continue;
      p.x += (p.vx + Math.sin(this.clock * 1.3 + p.phase) * 7) * drift / w;
      p.y += p.vy * drift / h;
      p.angle += p.turn * drift;
      const marginX = 24 / w;
      const marginY = 24 / h;
      if (p.x > 1 + marginX) p.x = -marginX;
      if (p.x < -marginX) p.x = 1 + marginX;
      if (p.y > 1 + marginY) p.y = -marginY;
      if (p.y < -marginY) p.y = 1 + marginY;
    }
    if (this.weather === "night" && !reduced) {
      if (this.shootingStar) {
        this.shootingStar.age += step;
        if (this.shootingStar.age >= 0.92) this.shootingStar = null;
      } else {
        this.shootingDelay -= step;
        if (this.shootingDelay <= 0) {
          this.shootingStar = { x: random(0.3, 0.78), y: random(0.1, 0.43), age: 0 };
          this.shootingDelay = random(5.5, 10);
        }
      }
    }

    if (this.win) this.advanceWin(step);
    for (const p of this.particles) {
      p.age += step;
      const resistance = Math.exp(-p.drag * step);
      p.vx *= resistance;
      p.vy = p.vy * resistance + p.gravity * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.angle += p.turn * step;
      p.spin += p.flipRate * step;
    }
    this.particles = this.particles.filter(p => p.age < p.life);
    this.ripples = this.ripples.filter(ring => (ring.age += step) < ring.life);
    this.hints = this.hints.filter(hint => (hint.age += step) < hint.life);
    for (const [key, link] of this.links) {
      link.age += step;
      if (link.age >= link.life) this.links.delete(key);
    }
  }

  drawBackground(ctx, viewW, viewH, time) {
    if (!ctx) return;
    const w = Number.isFinite(viewW) && viewW > 0 ? viewW : this.width;
    const h = Number.isFinite(viewH) && viewH > 0 ? viewH : this.height;
    if (!w || !h) return;
    const t = Number.isFinite(time) ? time : this.clock;
    const reduced = this.reducedMotion;
    const cool = this.weather === "rain" || this.weather === "night" || this.weather === "winter";
    ctx.save();
    glow(ctx, w * (cool ? 0.81 : 0.18), h * 0.14, Math.max(w, h) * 0.94, WEATHER[this.weather].light);
    if (this.weather === "night") glow(ctx, w * 0.25, h * 0.78, w * 0.7, "rgba(243, 192, 105, 0.12)");
    if (this.weather === "rain") glow(ctx, w * 0.37, h * 0.88, Math.max(w, h) * 0.58, "rgba(186, 205, 211, 0.12)");
    ctx.restore();

    const count = reduced ? Math.ceil(this.ambient.length * 0.38) : this.ambient.length;
    for (let i = 0; i < count; i++) this.drawAmbient(ctx, this.ambient[i], w, h, t);
    if (this.shootingStar && !reduced) this.drawShootingStar(ctx, w, h);
  }

  drawAmbient(ctx, p, w, h, time) {
    const x = p.x * w;
    const y = p.y * h;
    const reduced = this.reducedMotion;
    const pulse = reduced ? 0.72 : 0.58 + 0.42 * Math.sin(time * 1.75 + p.phase);
    const alpha = p.alpha * (reduced ? 0.69 : 1);
    if (p.kind === "rain" || p.kind === "waterRing") {
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = p.color;
      ctx.beginPath();
      if (p.kind === "rain") {
        ctx.globalAlpha = alpha * 0.72;
        ctx.lineWidth = 1;
        ctx.moveTo(x, y);
        ctx.lineTo(x + p.size * (p.vx / -p.vy), y - p.size);
      } else {
        const cycle = time * 0.48 + p.phase;
        const phase = reduced ? 0.52 : cycle - Math.floor(cycle);
        const r = 2 + 12 * phase;
        ctx.globalAlpha = alpha * Math.sin(Math.PI * phase) * 0.61;
        ctx.lineWidth = 0.9;
        ctx.ellipse(x, y, r, r * 0.35, 0, 0, TAU);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (p.kind === "firefly" || p.kind === "mist") {
      const firefly = p.kind === "firefly";
      ctx.save();
      glow(ctx, x, y, p.size * 2.6, firefly ? CREAM : p.color, alpha * pulse * 0.65);
      ctx.restore();
      if (firefly) paintParticle(ctx, "dot", x, y, p.size * 0.36, p.color, alpha * pulse);
      return;
    }
    const glint = p.kind === "star" || p.kind === "paw" || p.kind === "heart" || p.kind === "steam";
    paintParticle(ctx, p.kind, x, y, p.size, p.color, alpha * (glint ? pulse : 1), p.angle);
  }

  drawShootingStar(ctx, w, h) {
    const { x, y, age } = this.shootingStar;
    const phase = age / 0.92;
    const px = (x + phase * 0.2) * w;
    const py = (y + phase * 0.11) * h;
    const tailX = px - Math.min(56, w * 0.13);
    const tailY = py - Math.min(24, h * 0.06);
    const alpha = Math.sin(Math.PI * phase) * 0.64;
    ctx.save();
    ctx.globalAlpha = alpha;
    const gradient = ctx.createLinearGradient(tailX, tailY, px, py);
    gradient.addColorStop(0, "rgba(255, 244, 204, 0)");
    gradient.addColorStop(1, BUTTER);
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.restore();
    paintParticle(ctx, "star", px, py, 3.2, BUTTER, alpha);
  }

  drawBoardUnderlay(ctx, boardRect, cellSize, time) {
    if (!ctx || !hasBoard(boardRect, cellSize)) return;
    const { x, y, w, h } = boardRect;
    const t = Number.isFinite(time) ? time : this.clock;
    const pulse = this.reducedMotion ? 0.85 : 0.81 + 0.19 * Math.sin(t * 1.5);
    ctx.save();
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.translate(cx, cy);
    ctx.scale((w / 2 + cellSize * 0.9) / (h / 2 + cellSize * 0.8), 1);
    glow(ctx, 0, 0, h / 2 + cellSize * 0.8, "rgba(239, 183, 92, 0.21)", pulse);
    ctx.restore();

  }

  drawBoardOverlay(ctx, boardRect, cellSize, time) {
    if (!ctx) return;
    const t = Number.isFinite(time) ? time : this.clock;
    if (hasBoard(boardRect, cellSize)) {
      this.drawShimmer(ctx, boardRect, cellSize);
      this.drawLinks(ctx, boardRect, cellSize);
      this.drawHints(ctx, boardRect, cellSize);
    }
    this.drawRipples(ctx, boardRect, cellSize);
    for (const p of this.particles) {
      const progress = p.age / p.life;
      const alpha = Math.min(1, (1 - progress) * 2.5) * p.alpha;
      const flip = p.kind === "ribbon" ? Math.cos(p.spin) : 1;
      const color = flip < 0 ? p.backColor : p.color;
      paintParticle(ctx, p.kind, p.x, p.y, p.size * (1 - progress * 0.26), color, alpha, p.angle, flip);
    }
    this.drawCurtain(ctx, boardRect, t);
  }

  drawRipples(ctx, board, size) {
    ctx.save();
    for (const ripple of this.ripples) {
      if (ripple.age < 0) continue;
      const p = ripple.age / ripple.life;
      ctx.globalAlpha = (1 - p) ** 1.7 * ripple.alpha;
      ctx.strokeStyle = ripple.color;
      ctx.lineWidth = 1.25 + (1 - p) * 1.45;
      if (ripple.kind === "landing") {
        if (!hasBoard(board, size)) continue;
        const [x, y] = cellCenter(ripple.cell, board, size);
        const side = size * (this.reducedMotion ? 0.91 : 0.79 + (1 - (1 - p) ** 3) * 0.23);
        roundRectPath(ctx, x - side / 2, y - side / 2, side, side, size * 0.16);
        ctx.fillStyle = CREAM;
        ctx.globalAlpha *= 0.26;
        ctx.fill();
        ctx.globalAlpha = (1 - p) ** 1.7 * ripple.alpha;
      } else {
        const r = ripple.radius * (0.23 + p * 0.77);
        ctx.beginPath();
        ctx.ellipse(ripple.x, ripple.y, r, r * 0.77, -0.11, 0, TAU);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHints(ctx, board, size) {
    const reduced = this.reducedMotion;
    for (const hint of this.hints) {
      const phase = hint.age / hint.life;
      const fade = Math.min(1, phase * 9, (1 - phase) * 4);
      for (const [i, cell] of hint.cells.entries()) {
        const [x, y] = cellCenter(cell, board, size);
        const angle = i * 2.4 + (reduced ? 0.5 : phase * TAU * 1.1);
        const dx = Math.cos(angle) * size * 0.39;
        const dy = Math.sin(angle) * size * 0.39;
        paintParticle(ctx, "star", x + dx, y + dy, 4, hint.color, fade * 0.94, angle * 0.22);
        if (!reduced) paintParticle(ctx, "dot", x - dx, y - dy, 1.8, CREAM, fade * 0.87);
      }
    }
  }

  drawLinks(ctx, board, size) {
    const reduced = this.reducedMotion;
    for (const link of this.links.values()) {
      const phase = link.age / link.life;
      const fade = Math.min(1, phase * 12, (1 - phase) * 2.4);
      const [ax, ay] = cellCenter(link.a, board, size);
      const warn = link.status === "warn";
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineWidth = 1.7;
      ctx.setLineDash([4, 5]);
      ctx.lineDashOffset = reduced ? 0 : -link.age * 14;
      if (warn || !link.b) {
        if (!warn) glow(ctx, ax, ay, size * 0.63, CREAM, fade * 0.38);
        ctx.globalAlpha = fade * 0.84;
        ctx.strokeStyle = warn ? CORAL : BUTTER;
        for (const cell of link.cells) {
          const [x, y] = cellCenter(cell, board, size);
          const r = size * (0.39 + phase * 0.13);
          roundRectPath(ctx, x - r, y - r, r * 2, r * 2, size * 0.16);
          ctx.stroke();
        }
        if (warn) {
          ctx.fillStyle = CORAL;
          ctx.font = "700 14px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("!", ax + size * 0.36, ay - size * 0.36);
        }
        ctx.restore();
        continue;
      }
      const [bx, by] = cellCenter(link.b, board, size);
      const distance = Math.hypot(bx - ax, by - ay) || 1;
      const bow = clamp(distance * 0.32, size * 0.23, size * 0.78);
      const direction = bx < ax ? -1 : 1;
      const mx = (ax + bx) / 2 + (by - ay) / distance * bow * direction;
      const my = (ay + by) / 2 - (bx - ax) / distance * bow * direction;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx, my, bx, by);
      ctx.globalAlpha = fade * 0.42;
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 8;
      ctx.setLineDash([]);
      ctx.stroke();
      ctx.globalAlpha = fade * 0.9;
      const gradient = ctx.createLinearGradient(ax, ay, bx, by);
      gradient.addColorStop(0, MATCHA);
      gradient.addColorStop(0.5, BUTTER);
      gradient.addColorStop(1, MATCHA);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 2.3;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
      for (let i = 0; i < (reduced ? 1 : 3); i++) {
        const p = reduced ? 0.5 : (phase * 0.72 + i * 0.31) % 1;
        const x = (1 - p) ** 2 * ax + 2 * (1 - p) * p * mx + p ** 2 * bx;
        const y = (1 - p) ** 2 * ay + 2 * (1 - p) * p * my + p ** 2 * by;
        paintParticle(ctx, i === 1 ? "heart" : "star", x, y - 3, 4, i === 1 ? PEACH : BUTTER, fade);
      }
    }
  }

  drawShimmer(ctx, board, size) {
    if (!this.win) return;
    const p = (this.win.age - 0.47) / 0.75;
    if (p <= 0 || p >= 1) return;
    const pad = Math.max(12, size * 0.24);
    const x = board.x - pad;
    const y = board.y - pad;
    const w = board.w + pad * 2;
    const h = board.h + pad * 2;
    const reduced = this.reducedMotion;
    const center = x + w * (reduced ? 0.5 : -0.37 + p * 1.73);
    const band = w * (reduced ? 0.49 : 0.24);
    ctx.save();
    ctx.globalAlpha = Math.sin(Math.PI * p) * (reduced ? 0.34 : 0.85);
    const gradient = ctx.createLinearGradient(center - band, y + h * 0.29, center + band, y);
    gradient.addColorStop(0, "rgba(255, 244, 204, 0)");
    gradient.addColorStop(0.38, "rgba(243, 202, 106, 0.28)");
    gradient.addColorStop(0.51, "rgba(255, 249, 220, 0.66)");
    gradient.addColorStop(1, "rgba(255, 244, 204, 0)");
    ctx.fillStyle = gradient;
    roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, 22);
    ctx.fill();
    ctx.restore();
  }

  drawCurtain(ctx, board, time) {
    if (!this.transition) return;
    const w = this.width || (board?.x + board?.w) || 0;
    const h = this.height || (board?.y + board?.h) || 0;
    if (w <= 0 || h <= 0) return;
    const p = 1 - this.transition / 0.42;
    ctx.save();
    if (this.reducedMotion) {
      ctx.fillStyle = PAPER;
      ctx.globalAlpha = 0.29 * (1 - p) ** 2;
    } else {
      const cx = hasBoard(board, 1) ? board.x + board.w / 2 : w / 2;
      const cy = hasBoard(board, 1) ? board.y + board.h / 2 : h / 2;
      const edge = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
      const radius = Math.max(1, edge * (0.12 + 1.18 * (1 - (1 - p) ** 1.7)));
      const veil = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      veil.addColorStop(0, "rgba(255, 250, 240, 0)");
      veil.addColorStop(0.46, "rgba(255, 250, 240, 0.11)");
      veil.addColorStop(1, PAPER);
      ctx.fillStyle = veil;
      ctx.globalAlpha = (1 - p) ** 1.4 * (0.91 + Math.sin(time * 2) * 0.02);
    }
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  pieceState(pieceId) {
    if (pieceId == null || pieceId === "") return null;
    if (!this.pieces.has(pieceId)) {
      this.pieces.set(pieceId, {
        xScale: spring(), yScale: spring(), angle: spring(), shake: spring(),
        tilt: spring(), lift: spring(), tiltTarget: 0, dragging: false, slide: null,
        x: null, y: null, trailTime: 0, glow: 0, color: CREAM,
      });
    }
    return this.pieces.get(pieceId);
  }

  getPieceTransform(pieceId) {
    const state = this.pieces.get(pieceId);
    if (!state) return { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, angleRad: 0, glowAlpha: 0, glowColor: CREAM };
    const lift = state.lift.value;
    const slide = this.reducedMotion ? null : state.slide;
    const remaining = slide ? (1 - slide.age / slide.duration) ** 3 : 0;
    const zoom = 1 + (slide ? (slide.scale - 1) * remaining : 0);
    return {
      offsetX: state.shake.value + (slide?.dx ?? 0) * remaining,
      offsetY: -3.4 * lift + (slide?.dy ?? 0) * remaining,
      scaleX: zoom * (1 + state.xScale.value + lift * 0.045),
      scaleY: zoom * (1 + state.yScale.value + lift * 0.045),
      angleRad: state.angle.value + clamp(state.tilt.value, -0.13, 0.13),
      glowAlpha: state.glow,
      glowColor: state.color,
    };
  }

  onDragStart(pieceId, x, y) {
    const state = this.pieceState(pieceId);
    if (!state) return;
    state.dragging = true;
    state.slide = null;
    state.x = Number.isFinite(x) ? x : null;
    state.y = Number.isFinite(y) ? y : null;
    state.trailTime = 0;
    state.tiltTarget = 0;
    strike(state.shake, 0);
    if (!this.reducedMotion) {
      strike(state.xScale, -0.055);
      strike(state.yScale, 0.11);
      this.burst(x, y, [CREAM, BUTTER], ["dot", "star"], 5, {
        speed: 35, spread: 8, lift: 22, size: 2.8, life: 0.36,
      });
    }
  }

  onDragMove(pieceId, x, y, dt) {
    if (!pointIsValid(x, y)) return;
    const state = this.pieces.get(pieceId);
    if (!state?.dragging) return;
    if (pointIsValid(state.x, state.y)) {
      const elapsed = Number.isFinite(dt) && dt > 0 ? clamp(dt, 1 / 240, 0.12) : 1 / 60;
      const dx = x - state.x;
      const dy = y - state.y;
      const distance = Math.hypot(dx, dy);
      state.tiltTarget = clamp((dx + dy * 0.23) / elapsed * 0.00024, -0.13, 0.13);
      const reduced = this.reducedMotion;
      state.trailTime += elapsed;
      if (!reduced && distance >= 4 && distance / elapsed > 140 && state.trailTime >= 0.04) {
        state.trailTime = 0;
        const count = clamp(Math.ceil(distance / 19), 1, 3);
        for (let i = 1; i <= count; i++) {
          const p = i / (count + 1);
          this.addParticle(state.x + dx * p, state.y + dy * p, {
            kind: i % 2 ? "star" : "dot", color: i % 2 ? BUTTER : CREAM,
            vx: clamp(-dx * 0.4, -24, 24), vy: random(-19, -7), life: random(0.24, 0.4),
            size: random(1.3, 3.1), gravity: 22, alpha: 0.69,
          });
        }
      }
    }
    state.x = x;
    state.y = y;
  }

  onDragEnd(pieceId) {
    const state = this.pieces.get(pieceId);
    if (!state) return;
    state.dragging = false;
    state.tiltTarget = 0;
  }

  easePieceTo(pieceId, dx, dy, scale) {
    if (this.reducedMotion) return;
    const state = this.pieceState(pieceId);
    const duration = clamp(0.14 + Math.hypot(dx, dy) * 0.0007, 0.14, 0.33);
    state.slide = { dx, dy, scale, age: 0, duration };
  }

  clearPieceMotion(pieceId) {
    this.pieces.delete(pieceId);
  }

  onPieceRotated(pieceId, deltaSteps = 1) {
    const state = this.pieceState(pieceId);
    if (!state || !Number.isFinite(deltaSteps) || deltaSteps === 0) return;
    const reduced = this.reducedMotion;
    strike(state.angle, reduced ? 0 : state.angle.value - deltaSteps * Math.PI / 2);
    strike(state.xScale, reduced ? 0.019 : 0.07);
    strike(state.yScale, reduced ? 0.019 : 0.07);
    if (!pointIsValid(state.x, state.y)) return;
    const direction = Math.sign(deltaSteps);
    const count = reduced ? 2 : 6;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.8 + direction * (i / count) * Math.PI * 1.15;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      this.addParticle(state.x + x * 17, state.y + y * 17, {
        kind: i % 2 ? "dot" : "star", color: i % 2 ? PEACH : BUTTER,
        vx: -y * 39 * direction, vy: x * 39 * direction, gravity: 0,
        size: random(1.3, 3.2), life: random(0.29, 0.44), alpha: 0.76,
      });
    }
  }

  onPiecePlaced(pieceId, worldCells, boardRect, cellSize, accentColor = PEACH, filledRatio = 0.5) {
    const state = this.pieceState(pieceId);
    const reduced = this.reducedMotion;
    const color = accentColor || PEACH;
    if (state) {
      this.onDragEnd(pieceId);
      strike(state.lift, 0);
      strike(state.xScale, reduced ? 0.039 : 0.14);
      strike(state.yScale, reduced ? -0.03 : -0.14);
      state.glow = reduced ? 0.26 : 0.55;
      state.color = color;
    }
    const cells = gridCells(worldCells);
    if (!cells.length || !hasBoard(boardRect, cellSize)) return;
    const [x, y] = cellCenter(centroid(cells), boardRect, cellSize);
    if (state) Object.assign(state, { x, y });
    cells.forEach((cell, index) => {
      const delay = reduced ? 0 : 0.04 + index * 0.034;
      this.ripples.push({ kind: "landing", cell, color, age: -delay, life: 0.49, alpha: reduced ? 0.53 : 0.94 });
    });
    const progress = Number.isFinite(filledRatio) ? clamp(filledRatio, 0, 1) : 0.5;
    if (reduced) return;
    this.addParticle(x, y - cellSize * 0.3, {
      kind: "stickerStar", color: "#ffcf65", vx: 0, vy: -75, gravity: 24,
      life: 0.49, size: clamp(cellSize * 0.15, 6, 13), alpha: 0.99,
    });
    this.burst(x, y, [color, BUTTER, CREAM], ["star", "dot", "leaf"], 4 + Math.round(progress * 8), {
      speed: 45 + progress * 46, spread: cellSize * (0.22 + progress * 0.23),
      lift: 32 + progress * 26, size: 3.5 + progress * 1.5,
    });
  }

  onPieceReturned(pieceId, x, y) {
    const state = this.pieceState(pieceId);
    if (!state) return;
    this.onDragEnd(pieceId);
    if (pointIsValid(x, y)) Object.assign(state, { x, y });
    strike(state.xScale, this.reducedMotion ? 0.019 : 0.065);
    strike(state.yScale, this.reducedMotion ? -0.016 : -0.06);
  }

  onPieceInvalid(pieceId, x, y) {
    const state = this.pieceState(pieceId);
    const reduced = this.reducedMotion;
    if (state) {
      state.shake.value = 0;
      state.shake.velocity = reduced ? 0 : 240;
      state.glow = 0.32;
      state.color = PEACH;
      if (pointIsValid(x, y)) Object.assign(state, { x, y });
    }
  }

  onDecorInteract(kind, px, py, cellSize = 60, accentColor = PEACH) {
    if (!pointIsValid(px, py)) return;
    const size = Number.isFinite(cellSize) && cellSize > 0 ? cellSize : 60;
    const color = accentColor || PEACH;
    const reduced = this.reducedMotion;
    const spread = size * 0.21;
    if (kind === "cat" || kind === "cat_head" || kind === "cat_body") {
      this.burst(px, py, [PEACH, "#d78c86", BUTTER, color], ["heart", "paw", "star", "heart"], 13, {
        spread, lift: 42, speed: 54, gravity: 29, size: 5, life: 0.92,
      });
    } else if (kind === "lamp") {
      for (let i = 0; i < (reduced ? 1 : 2); i++) {
        this.ripples.push({ kind: "light", x: px, y: py, radius: size * (0.64 + i * 0.28),
          color: i ? CREAM : BUTTER, age: 0, life: 0.64 + i * 0.22, alpha: 0.73 - i * 0.18 });
      }
      this.burst(px, py, [BUTTER, CREAM, color], ["dot", "star", "dot"], 13, {
        spread, lift: 47, speed: 44, gravity: 17, life: 0.86,
      });
    } else if (kind === "plant" || kind === "watering") {
      this.burst(px, py, [MATCHA, "#9eb887", BUTTER, SKY, color], ["leaf", "leaf", "star", "drop", "dot"], 14, {
        spread, lift: 38, speed: 62, gravity: 35, size: 4.6, life: 0.8,
      });
    } else {
      const shapes = kind === "music" ? ["note", "star", "dot", "ribbon"] : ["star", "ribbon", "dot", "star"];
      this.burst(px, py, [color, BUTTER, SKY, MATCHA], shapes, 12, {
        spread, lift: 33, speed: 64, gravity: 67, size: 3.8, life: 0.71,
      });
    }
  }

  onHint(worldCells, boardRect, cellSize, accentColor = BUTTER) {
    if (!hasBoard(boardRect, cellSize)) return;
    const cells = gridCells(worldCells);
    if (!cells.length) return;
    this.hints = [{ cells, age: 0, life: 1.32, color: accentColor || BUTTER }];
  }

  onRuleStateChange(ruleKey, prevStatus, nextStatus, cellsA, cellsB, boardRect, cellSize) {
    if (prevStatus === nextStatus) return;
    this.links.delete(ruleKey);
    if ((nextStatus !== "ok" && nextStatus !== "warn") || !hasBoard(boardRect, cellSize)) return;
    const a = gridCells(cellsA);
    const b = gridCells(cellsB);
    const cells = a.concat(b);
    if (!cells.length) return;
    const from = centroid(a.length ? a : b);
    const to = a.length && b.length ? centroid(b) : null;
    const distinct = to && (from[0] !== to[0] || from[1] !== to[1]);
    const warn = nextStatus === "warn";
    this.links.set(ruleKey, { status: nextStatus, a: from, b: distinct ? to : null,
      cells, age: 0, life: warn ? 0.72 : 1.12 });
    if (warn) return;
    const origin = distinct ? [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] : from;
    const [x, y] = cellCenter(origin, boardRect, cellSize);
    this.burst(x, y, [BUTTER, PEACH, MATCHA, CREAM], ["star", "heart", "dot"], distinct ? 12 : 6, {
      speed: 67, lift: 41, gravity: 39, life: 0.72,
    });
  }

  onLevelWin(boardRect, theme) {
    if (!hasBoard(boardRect, 1) || this.win) return;
    this.win = { board: { ...boardRect }, age: 0, wave: 0,
      colors: [theme?.ribbon || PEACH, ...CONFETTI] };
    this.advanceWin(0);
  }

  advanceWin(dt) {
    const win = this.win;
    win.age += dt;
    if (this.reducedMotion) {
      win.wave = WIN_WAVE_TIMES.length;
      return;
    }
    const { x, y, w, h } = win.board;
    while (win.wave < WIN_WAVE_TIMES.length && win.age >= WIN_WAVE_TIMES[win.wave]) {
      const wave = win.wave++;
      const cx = x + w * [0.18, 0.83, 0.53][wave];
      const cy = y + h * [0.65, 0.58, 0.36][wave];
      const impulse = clamp(Math.min(w, h) / 2, 95, 185);
      this.burst(cx, cy, win.colors, ["ribbon", "petal", "ribbon", "leaf"], 19, {
        speed: impulse, spread: 23, lift: impulse * 0.88, gravity: 157,
        drag: 1.02, size: 5.6, life: 1.69,
      });
      this.burst(cx, cy, [BUTTER, CREAM, "#ffcb60"], ["stickerStar", "star", "dot"], 9, {
        speed: impulse * 0.69, spread: 18, lift: impulse * 0.73, gravity: 56,
        size: 6, life: 1.04,
      });
    }
  }

  burst(x, y, colors, kinds, count, {
    speed = 69, spread = 9, lift = 29, gravity = 86, drag = 2.25, size = 3.5, life = 0.61, alpha = 0.92,
  } = {}) {
    if (!pointIsValid(x, y)) return;
    const reduced = this.reducedMotion;
    const density = reduced ? Math.ceil(count * 0.35) : count;
    const motion = reduced ? 0.46 : 1;
    for (let i = 0; i < density; i++) {
      const angle = TAU * (i + Math.random()) / density;
      const impulse = speed * motion * random(0.36, 1.34);
      this.addParticle(x + random(-spread, spread), y + random(-spread * 0.4, spread * 0.4), {
        kind: kinds[i % kinds.length], color: colors[Math.floor(Math.random() * colors.length)],
        vx: Math.cos(angle) * impulse, vy: Math.sin(angle) * impulse - lift * motion,
        gravity: gravity * motion, drag, life: life * random(0.7, 1.21), size: size * random(0.57, 1.23),
        alpha: alpha * (reduced ? 0.72 : 1),
      });
    }
  }

  addParticle(x, y, { kind, color, vx, vy, gravity, drag = 2.8, life, size, alpha }) {
    this.particles.push({
      x, y, kind, color, backColor: color === CREAM ? BUTTER : CREAM, vx, vy, gravity, drag,
      life, size, alpha, age: 0, angle: random(-Math.PI, Math.PI), spin: random(0, TAU),
      turn: random(-3.1, 3.1), flipRate: this.reducedMotion ? 0 : random(6, 13),
    });
    if (this.particles.length > 240) this.particles.shift();
  }
}

export const vfx = new CozyVfx();
