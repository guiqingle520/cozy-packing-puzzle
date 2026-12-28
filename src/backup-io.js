import { MAX_BACKUP_BYTES } from "./backup.js";

const REVOKE_URL_DELAY_MS = 1000;
const EXPORT_MIME_TYPE = "application/json;charset=utf-8";

/**
 * 检测当前运行环境是否可用 Capacitor Android 原生备份插件。
 *
 * @param {object} [win] 可选全局 window 替身（便于 Node 测试）
 * @returns {boolean} 是否走 Android 原生 SAF/分享通道
 */
export function isNativeAndroidBackupAvailable(win = globalThis.window) {
  const plugin = win?.Capacitor?.Plugins?.CozyBackup;
  return (
    win?.Capacitor?.getPlatform?.() === "android" &&
    typeof plugin?.exportBackup === "function" &&
    typeof plugin?.pickBackup === "function"
  );
}

/**
 * 导出收藏备份 JSON 文件：Android 走系统 SAF/分享面板，Web 走 Blob 下载。
 *
 * @param {{ fileName: string, content: string }} payload 导出文件名与 JSON 内容
 * @param {object} [env] 可选宿主环境替身
 * @param {object} [env.win] window 替身
 * @param {object} [env.doc] document 替身
 * @returns {Promise<{ status: string, error?: string }>} 导出结果状态
 */
export async function exportBackupFile(
  { fileName, content },
  { win = globalThis.window, doc = globalThis.document } = {},
) {
  if (isNativeAndroidBackupAvailable(win)) {
    try {
      const result = await win.Capacitor.Plugins.CozyBackup.exportBackup({ fileName, content });
      if (result?.status === "cancelled") {
        return { status: "cancelled" };
      }
      if (result?.status === "exported" || result?.status === "shared") {
        return { status: result.status };
      }
      return {
        status: "error",
        error: typeof result?.error === "string" && result.error ? result.error : "备份导出失败，请重试。",
      };
    } catch {
      return { status: "error", error: "备份导出失败，请重试。" };
    }
  }

  if (typeof win?.URL?.createObjectURL !== "function" || typeof doc?.createElement !== "function") {
    return { status: "error", error: "当前浏览器不支持文件下载。" };
  }

  try {
    const blob = new Blob([content], { type: EXPORT_MIME_TYPE });
    const url = win.URL.createObjectURL(blob);
    const link = doc.createElement("a");
    link.href = url;
    link.download = fileName;
    link.style.display = "none";
    doc.body?.appendChild(link);
    link.click();
    link.remove();

    const schedule = typeof win.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
    schedule(() => {
      win.URL.revokeObjectURL(url);
    }, REVOKE_URL_DELAY_MS);
    return { status: "exported" };
  } catch {
    return { status: "error", error: "备份导出失败，请重试。" };
  }
}

/**
 * 通过 Android 原生文件选择器读取备份 JSON 文本。
 *
 * @param {object} [env] 可选宿主环境替身
 * @param {object} [env.win] window 替身
 * @returns {Promise<{ status: string, fileName?: string, content?: string, error?: string }>} 读取结果
 */
export async function pickNativeBackupFile({ win = globalThis.window } = {}) {
  if (!isNativeAndroidBackupAvailable(win)) {
    return { status: "error", error: "当前环境不支持原生文件选择。" };
  }
  try {
    const result = await win.Capacitor.Plugins.CozyBackup.pickBackup();
    if (result?.status === "cancelled") {
      return { status: "cancelled" };
    }
    if (result?.status === "picked" && typeof result.content === "string") {
      return {
        status: "picked",
        fileName: typeof result.fileName === "string" ? result.fileName : "",
        content: result.content,
      };
    }
    return {
      status: "error",
      error: typeof result?.error === "string" && result.error ? result.error : "读取备份文件失败，请重试。",
    };
  } catch {
    return { status: "error", error: "读取备份文件失败，请重试。" };
  }
}

/**
 * 校验并读取 Web `<input type="file">` 选中的备份文件。
 *
 * @param {File | null | undefined} file 选中的文件对象
 * @param {object} [options] 读取选项
 * @param {number} [options.maxBytes=MAX_BACKUP_BYTES] 允许的最大文件字节数
 * @returns {Promise<{ status: string, fileName?: string, content?: string, error?: string }>} 读取结果
 */
export async function readWebBackupFile(file, { maxBytes = MAX_BACKUP_BYTES } = {}) {
  if (!file) {
    return { status: "cancelled" };
  }
  if (typeof file.size === "number" && file.size > maxBytes) {
    return {
      status: "error",
      error: "文件体积超出备份上限（最大 1 MB），请确认选择了正确的备份文件。",
    };
  }
  try {
    const content = await file.text();
    return {
      status: "picked",
      fileName: typeof file.name === "string" ? file.name : "",
      content,
    };
  } catch {
    return { status: "error", error: "读取备份文件失败，请重试。" };
  }
}
