// 治愈系细腻触觉震动反馈（支持 Web Vibration API，桌面/不支持设备静默降级）
class CozyHaptics {
  constructor() {
    this.enabled = true;
    this.lastTickAt = 0;
  }

  setEnabled(enabled) {
    if (this.enabled === enabled) return;
    if (!enabled) this.pulse(0);
    this.enabled = enabled;
    this.lastTickAt = -Infinity;
  }

  canVibrate() {
    return (
      this.enabled &&
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    );
  }

  pulse(pattern) {
    if (!this.canVibrate()) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // 忽略部分浏览器未交互前的安全限制
    }
  }

  // 拾取物件：极轻触感
  pickup() {
    this.pulse(9);
  }

  // 拖拽跨格：微弱刻度感（带节流避免高频连续震动）
  gridTick() {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastTickAt < 48) return;
    this.lastTickAt = now;
    this.pulse(5);
  }

  // 旋转物件：清脆短震
  rotate() {
    this.pulse(11);
  }

  // 成功落格：温润落定感
  place() {
    this.pulse(16);
  }

  // 冲突或规则未满足：轻柔双颤提醒
  invalid() {
    this.pulse([18, 34, 18]);
  }

  // 彩蛋点击（小橘猫/盆栽/台灯）
  decor(isCat = false) {
    this.pulse(isCat ? [12, 26, 22] : 12);
  }

  // 过关盖箱系丝带
  win() {
    this.pulse([18, 45, 28, 55, 36]);
  }
}

export const haptics = new CozyHaptics();
