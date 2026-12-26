// 治愈系 Web Audio API 合成音频引擎（零外部音频依赖：交互音效 + 生成式八音盒 BGM + 场景环境白噪音）
class CozyAudio {
  constructor() {
    this.ctx = null;
    this.sfxMuted = false;
    this.bgmEnabled = true;

    // BGM & 环境音节点
    this.bgmMaster = null;
    this.bgmDelay = null;
    this.ambientGain = null;
    this.ambientFilter = null;
    this.ambientLfo = null;
    this.ambientLfoGain = null;
    this.noiseSource = null;
    this.noiseBuffer = null;

    this.bgmRunning = false;
    this.bgmTimer = null;
    this.chordStep = 0;
    this.noteStep = 0;
    this.currentScene = "breeze";

    this._bindVisibility();
  }

  // 兼容旧属性 audio.muted
  get muted() {
    return this.sfxMuted;
  }

  set muted(val) {
    this.sfxMuted = Boolean(val);
  }

  _bindVisibility() {
    if (typeof document === "undefined") return;
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this._stopBgmLoopOnly();
        if (this.ctx.state === "running") {
          this.ctx.suspend().catch(() => {});
        }
      } else {
        if ((!this.sfxMuted || this.bgmEnabled) && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        if (this.bgmEnabled) {
          this.startBgm();
        }
      }
    });
  }

  _initContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this._setupBgmBus();
    }
    if (this.ctx.state === "suspended" && (typeof document === "undefined" || !document.hidden)) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  ensure() {
    const ctx = this._initContext();
    if (this.bgmEnabled && ctx && !this.bgmRunning) {
      this.startBgm();
    }
    if (this.sfxMuted) return null;
    return ctx;
  }

  _setupBgmBus() {
    const ctx = this.ctx;
    if (!ctx || this.bgmMaster) return;

    // 八音盒主总线 + 温暖柔和空间回声
    this.bgmMaster = ctx.createGain();
    this.bgmMaster.gain.setValueAtTime(this.bgmEnabled ? 0.85 : 0.0001, ctx.currentTime);

    const dryFilter = ctx.createBiquadFilter();
    dryFilter.type = "lowpass";
    dryFilter.frequency.setValueAtTime(3200, ctx.currentTime);

    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.36, ctx.currentTime);
    const fb = ctx.createGain();
    fb.gain.setValueAtTime(0.26, ctx.currentTime);
    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = "lowpass";
    wetFilter.frequency.setValueAtTime(1750, ctx.currentTime);
    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.28, ctx.currentTime);

    this.bgmMaster.connect(dryFilter);
    dryFilter.connect(ctx.destination);

    this.bgmMaster.connect(delay);
    delay.connect(wetFilter);
    wetFilter.connect(fb);
    fb.connect(delay);
    wetFilter.connect(wetGain);
    wetGain.connect(ctx.destination);
    this.bgmDelay = delay;
  }

  _createPinkNoiseBuffer(ctx) {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Paul Kellet 粉红噪声滤波近似：比白噪音温润柔和得多
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.035;
      b6 = white * 0.115926;
    }
    // 首尾交叉淡化消除循环接缝
    const fade = Math.floor(ctx.sampleRate * 0.15);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[length - fade + i] * (1 - t);
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  _ensureAmbientNodes() {
    const ctx = this.ctx;
    if (!ctx || this.noiseSource) return;

    const buf = this._createPinkNoiseBuffer(ctx);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(420, ctx.currentTime);
    filter.Q.setValueAtTime(0.7, ctx.currentTime);

    const ambGain = ctx.createGain();
    ambGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(0.16, ctx.currentTime);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(60, ctx.currentTime);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    src.connect(filter);
    filter.connect(ambGain);
    ambGain.connect(this.bgmMaster);

    src.start();
    lfo.start();

    this.noiseSource = src;
    this.ambientFilter = filter;
    this.ambientGain = ambGain;
    this.ambientLfo = lfo;
    this.ambientLfoGain = lfoGain;

    this._applySceneParams(this.currentScene);
  }

  // 根据关卡自动推断场景环境白噪音预设
  resolveSceneFromLevel(level) {
    if (!level) return "breeze";
    if (level.ambient) return level.ambient;
    const id = level.id;
    const title = `${level.title || ""}${level.intro || ""}`;
    const hasCat = Array.isArray(level.blocked) && level.blocked.some((b) => b.kind === "cat_head");
    if (id === 3 || title.includes("雨")) return "rain";
    if (hasCat || id === 4 || id === 16) return "purr";
    if (id === 7 || id === 8 || id === 13 || title.includes("海") || title.includes("星")) return "night";
    if (id === 9 || id === 10 || id === 12 || id === 15 || title.includes("暖") || title.includes("雪") || title.includes("咖啡")) {
      return "hearth";
    }
    return "breeze";
  }

  setSceneAmbient(levelOrScene) {
    const scene =
      typeof levelOrScene === "string"
        ? levelOrScene
        : this.resolveSceneFromLevel(levelOrScene);
    this.currentScene = scene;
    if (this.ctx && this.ambientFilter) {
      this._applySceneParams(scene);
    }
  }

  _applySceneParams(scene) {
    const ctx = this.ctx;
    if (!ctx || !this.ambientFilter || !this.ambientGain) return;
    const now = ctx.currentTime;
    const presets = {
      // 细雨窗台：清润雨声
      rain: { type: "bandpass", freq: 1050, q: 0.65, gain: 0.24, lfoFreq: 0.11, lfoDepth: 140 },
      // 猫咪打盹：轻柔呼噜呼吸感
      purr: { type: "lowpass", freq: 185, q: 1.4, gain: 0.34, lfoFreq: 0.32, lfoDepth: 65 },
      // 星空/海风夏夜：缓慢呼吸的晚风与潮声
      night: { type: "lowpass", freq: 420, q: 0.8, gain: 0.20, lfoFreq: 0.13, lfoDepth: 175 },
      // 暖炉/手冲咖啡/雪屋：温暖室内微响
      hearth: { type: "lowpass", freq: 310, q: 0.9, gain: 0.22, lfoFreq: 0.20, lfoDepth: 75 },
      // 晴日微风：极轻柔的清晨空气底噪
      breeze: { type: "bandpass", freq: 560, q: 0.6, gain: 0.11, lfoFreq: 0.15, lfoDepth: 90 },
    };
    const p = presets[scene] || presets.breeze;
    // 切换滤波器类型时先快速压低增益再平滑拉起，避免产生咔哒声
    if (this.ambientFilter.type !== p.type) {
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setTargetAtTime(0.0001, now, 0.03);
      this.ambientFilter.type = p.type;
    }
    this.ambientFilter.frequency.setTargetAtTime(p.freq, now, 0.45);
    this.ambientFilter.Q.setTargetAtTime(p.q, now, 0.45);
    this.ambientLfo.frequency.setTargetAtTime(p.lfoFreq, now, 0.45);
    this.ambientLfoGain.gain.setTargetAtTime(p.lfoDepth, now, 0.45);
    this.ambientGain.gain.setTargetAtTime(this.bgmEnabled ? p.gain : 0.0001, now + 0.05, 0.5);
  }

  startBgm() {
    this.bgmEnabled = true;
    const ctx = this._initContext();
    if (!ctx) return;
    this._ensureAmbientNodes();
    const now = ctx.currentTime;
    this.bgmMaster.gain.setTargetAtTime(0.85, now, 0.35);
    this._applySceneParams(this.currentScene);

    if (this.bgmRunning) return;
    this.bgmRunning = true;
    this._scheduleNextMusicBoxStep(260);
  }

  _stopBgmLoopOnly() {
    this.bgmRunning = false;
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  /**
   * 停止八音盒旋律调度并柔和淡出背景音总线。
   */
  stopBgm() {
    this._stopBgmLoopOnly();
    if (this.ctx && this.bgmMaster) {
      const now = this.ctx.currentTime;
      this.bgmMaster.gain.cancelScheduledValues(now);
      this.bgmMaster.gain.setTargetAtTime(0.0001, now, 0.25);
      if (this.ambientGain) {
        this.ambientGain.gain.cancelScheduledValues(now);
        this.ambientGain.gain.setTargetAtTime(0.0001, now, 0.25);
      }
    }
  }

  toggleBgm() {
    this.bgmEnabled = !this.bgmEnabled;
    if (this.bgmEnabled) {
      this.startBgm();
    } else {
      this.stopBgm();
    }
    return this.bgmEnabled;
  }

  toggleMute() {
    this.sfxMuted = !this.sfxMuted;
    if (!this.sfxMuted) this._initContext();
    return this.sfxMuted;
  }

  // 合成一颗温暖晶莹的八音盒音齿拨弦音
  _playMusicBoxTine(freq, startTime, velocity = 0.042, duration = 1.75) {
    const ctx = this.ctx;
    if (!ctx || !this.bgmMaster || !this.bgmEnabled) return;

    // 基音
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(velocity, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(velocity * 0.35, startTime + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.bgmMaster);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);

    // 极轻的八音盒金属泛音瞬态（3 倍频短促衰减）
    const tine = ctx.createOscillator();
    const tineGain = ctx.createGain();
    tine.type = "sine";
    tine.frequency.setValueAtTime(freq * 3, startTime);
    tineGain.gain.setValueAtTime(0.0001, startTime);
    tineGain.gain.linearRampToValueAtTime(velocity * 0.16, startTime + 0.005);
    tineGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.09);

    tine.connect(tineGain);
    tineGain.connect(this.bgmMaster);
    tine.start(startTime);
    tine.stop(startTime + 0.11);
  }

  _scheduleNextMusicBoxStep(delayMs = 800) {
    if (!this.bgmRunning) return;
    this.bgmTimer = setTimeout(() => {
      if (!this.bgmRunning || !this.ctx || !this.bgmEnabled) return;
      if (this.ctx.state === "running") {
        this._tickMusicBox();
      }
      // 柔和呼吸感节拍：720ms ~ 1280ms 之间自然浮动，留出充足宁静空白
      const isRest = Math.random() < 0.22;
      const nextMs = isRest ? 1250 + Math.random() * 450 : 680 + Math.random() * 340;
      this._scheduleNextMusicBoxStep(nextMs);
    }, delayMs);
  }

  _tickMusicBox() {
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.03;

    // 温暖治愈的 Cmaj9 -> Am9 -> Fmaj9 -> G6 五声八音盒和弦池
    const chords = [
      { bass: 261.63, notes: [523.25, 587.33, 659.25, 783.99, 987.77, 1046.5] }, // Cmaj9
      { bass: 220.00, notes: [440.00, 523.25, 587.33, 659.25, 783.99, 987.77] }, // Am9
      { bass: 349.23, notes: [440.00, 523.25, 659.25, 698.46, 880.00, 1046.5] }, // Fmaj9
      { bass: 392.00, notes: [493.88, 587.33, 659.25, 783.99, 880.00, 1174.66] }, // G6/9
    ];

    const chord = chords[this.chordStep % chords.length];
    const isDownbeat = this.noteStep % 6 === 0;

    if (isDownbeat) {
      // 小节首拍轻柔低音根音衬底
      this._playMusicBoxTine(chord.bass, now, 0.028, 2.2);
    }

    // 挑选一粒旋律主音
    const melodyIdx = Math.floor(Math.random() * chord.notes.length);
    const mainFreq = chord.notes[melodyIdx];
    this._playMusicBoxTine(mainFreq, now + (isDownbeat ? 0.08 : 0), 0.036, 1.75);

    // 偶发双音琶音装饰（八音盒特有的轻盈滚奏感）
    if (Math.random() < 0.28) {
      const graceFreq = chord.notes[(melodyIdx + 2) % chord.notes.length];
      this._playMusicBoxTine(graceFreq, now + 0.22, 0.025, 1.45);
    }

    // 场景细微彩蛋环境泛音（雨天偶发水滴声 / 暖炉偶发微弱柴火轻响）
    if (this.currentScene === "rain" && Math.random() < 0.18) {
      this._playRaindrop(now + 0.35);
    } else if (this.currentScene === "hearth" && Math.random() < 0.14) {
      this._playHearthSpark(now + 0.3);
    }

    this.noteStep++;
    if (this.noteStep % 6 === 0) {
      this.chordStep = (this.chordStep + 1) % chords.length;
    }
  }

  _playRaindrop(t) {
    const ctx = this.ctx;
    if (!ctx || !this.bgmMaster) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    const f = 1100 + Math.random() * 550;
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * 1.32, t + 0.045);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.014, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(g);
    g.connect(this.bgmMaster);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  _playHearthSpark(t) {
    const ctx = this.ctx;
    if (!ctx || !this.bgmMaster) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240 + Math.random() * 120, t);
    osc.frequency.exponentialRampToValueAtTime(85, t + 0.03);
    g.gain.setValueAtTime(0.012, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    osc.connect(g);
    g.connect(this.bgmMaster);
    osc.start(t);
    osc.stop(t + 0.04);
  }

  // ================= 交互音效 =================

  playPickup() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playRotate() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playPlace(filledRatio = 0.5) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pentatonic = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
    const idx = Math.min(pentatonic.length - 1, Math.floor(filledRatio * pentatonic.length));
    const baseFreq = pentatonic[idx];

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq * 1.15, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.05);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);

    const tap = ctx.createOscillator();
    const tapGain = ctx.createGain();
    tap.type = "triangle";
    tap.frequency.setValueAtTime(190 + Math.random() * 25, now);
    tap.frequency.exponentialRampToValueAtTime(95, now + 0.04);
    tapGain.gain.setValueAtTime(0.08, now);
    tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    tap.connect(tapGain);
    tapGain.connect(ctx.destination);
    tap.start(now);
    tap.stop(now + 0.06);
  }

  playInvalid() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.linearRampToValueAtTime(170, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playHint() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    [659.25, 880.0].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.08, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.38);
    });
  }

  playUndo() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playWin() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }

  playMeow() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.28);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playPop() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.07);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playRibbon() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392.0, 523.25, 659.25].forEach((freq, i) => {
      const t = now + i * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  playRuleOk() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880.0].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}

export const audio = new CozyAudio();
