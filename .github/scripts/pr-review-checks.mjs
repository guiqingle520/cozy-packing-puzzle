import fs from "node:fs";
import path from "node:path";

export const PURE_LOGIC_MODULE_PATHS = Object.freeze([
  "src/geometry.js",
  "src/levels.js",
  "src/daily.js",
  "src/bonus-levels.js",
  "src/rainy-post-office.js",
]);

const PURE_LOGIC_MODULES = new Set(PURE_LOGIC_MODULE_PATHS);

const BROWSER_GLOBAL_PATTERN = /\b(window|document|localStorage|sessionStorage|AudioContext|webkitAudioContext)\b/;
const NON_RUNTIME_ROOT_PREFIXES = new Set([
  ".github",
  "android",
  "docs",
  "node_modules",
  "prototype",
  "src",
  "tests",
  "www",
]);
const RUNTIME_ASSET_EXTENSIONS = new Set([
  ".css",
  ".html",
  ".jpeg",
  ".jpg",
  ".js",
  ".json",
  ".mp3",
  ".ogg",
  ".png",
  ".svg",
  ".wav",
  ".webp",
]);
const KNOWN_ROOT_CONFIG_FILES = new Set([
  "AGENTS.md",
  "README.md",
  "build-www.mjs",
  "capacitor.config.json",
  "index.html",
  "package-lock.json",
  "package.json",
  "styles.css",
]);
const IGNORED_DIFF_PATHS = new Set(["package-lock.json"]);
const MAX_SOURCE_LINES = 800;

/**
 * 解析 Git unified diff 文本，提取变更文件、有效行号与带行号标注的代码块。
 *
 * @param {string} diffText 原始 unified diff 文本
 * @returns {Array<object>} 结构化文件变更列表
 */
export function parseUnifiedDiff(diffText) {
  const lines = String(diffText ?? "").split(/\r?\n/);
  const files = [];
  let currentFile = null;
  let currentHunk = null;
  let newLineNum = 0;

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      const headerMatch = line.match(/^diff --git a\/(.+) b\/(.+)$/);
      currentFile = {
        oldPath: headerMatch ? headerMatch[1] : "",
        path: headerMatch ? headerMatch[2] : "",
        status: "modified",
        isBinary: false,
        additions: 0,
        deletions: 0,
        addedLineNumbers: new Set(),
        hunks: [],
      };
      files.push(currentFile);
      currentHunk = null;
      continue;
    }

    if (!currentFile) {
      continue;
    }

    const hunkMatch = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/);
    if (hunkMatch) {
      newLineNum = Number(hunkMatch[3]);
      currentHunk = {
        header: line,
        lines: [],
      };
      currentFile.hunks.push(currentHunk);
      continue;
    }

    // 仅在进入 hunk 前识别文件元信息头，防止把 hunk 内以 -- / ++ 开头的代码行误判为文件头
    if (!currentHunk) {
      if (line.startsWith("new file mode ")) {
        currentFile.status = "added";
      } else if (line.startsWith("deleted file mode ")) {
        currentFile.status = "deleted";
      } else if (line.startsWith("rename from ")) {
        currentFile.status = "renamed";
        currentFile.oldPath = line.slice("rename from ".length);
      } else if (line.startsWith("rename to ")) {
        currentFile.status = "renamed";
        currentFile.path = line.slice("rename to ".length);
      } else if (line.startsWith("Binary files ") || line === "GIT binary patch") {
        currentFile.isBinary = true;
      } else if (line.startsWith("+++ b/")) {
        currentFile.path = line.slice("+++ b/".length);
      }
      continue;
    }

    if (line.startsWith("+")) {
      currentFile.additions += 1;
      currentFile.addedLineNumbers.add(newLineNum);
      currentHunk.lines.push(`[L${newLineNum}] ${line}`);
      newLineNum += 1;
    } else if (line.startsWith("-")) {
      currentFile.deletions += 1;
      currentHunk.lines.push(`[DEL] ${line}`);
    } else if (line.startsWith(" ")) {
      currentFile.addedLineNumbers.add(newLineNum);
      currentHunk.lines.push(`[L${newLineNum}] ${line}`);
      newLineNum += 1;
    } else if (line.startsWith("\\ No newline at end of file")) {
      currentHunk.lines.push(line);
    }
  }

  return files;
}

/**
 * 判断文件是否为可审查的文本文件（排除二进制与 lockfile）。
 *
 * @param {object} file 解析后的 diff 文件对象
 * @returns {boolean} 是否纳入提示词 diff
 */
export function isReviewableDiffFile(file) {
  if (!file || !file.path || file.isBinary) {
    return false;
  }
  const baseName = path.posix.basename(file.path);
  if (IGNORED_DIFF_PATHS.has(baseName)) {
    return false;
  }
  const ext = path.posix.extname(file.path).toLowerCase();
  return ![".png", ".jpg", ".jpeg", ".webp", ".ico", ".apk", ".keystore", ".jar"].includes(ext);
}

/**
 * 将解析后的 diff 格式化为带精确行号标注的提示词文本，并控制总长度。
 *
 * @param {Array<object>} parsedFiles 解析后的文件变更列表
 * @param {{ maxTotalChars?: number, maxFileChars?: number }} [options] 长度限制配置
 * @returns {{ text: string, includedFiles: string[], skippedFiles: string[], truncated: boolean }} 格式化结果
 */
export function formatDiffForPrompt(
  parsedFiles,
  { maxTotalChars = 80000, maxFileChars = 20000 } = {},
) {
  const sections = [];
  const includedFiles = [];
  const skippedFiles = [];
  let totalChars = 0;
  let truncated = false;

  const prioritized = [...parsedFiles].sort((a, b) => getFilePriority(a.path) - getFilePriority(b.path));

  for (const file of prioritized) {
    if (!isReviewableDiffFile(file)) {
      skippedFiles.push(`${file.path}（二进制或锁文件，已跳过）`);
      continue;
    }

    const header = `### 文件: ${file.path} (${file.status}, +${file.additions}/-${file.deletions})`;
    const body = file.hunks
      .map((hunk) => `${hunk.header}\n${hunk.lines.join("\n")}`)
      .join("\n");

    let section = `${header}\n\`\`\`diff\n${body}\n\`\`\``;
    if (section.length > maxFileChars) {
      section = `${section.slice(0, maxFileChars)}\n... [单文件 diff 已截断]\n\`\`\``;
      truncated = true;
    }

    if (totalChars + section.length > maxTotalChars) {
      skippedFiles.push(`${file.path}（超出单次审查上下文预算）`);
      truncated = true;
      continue;
    }

    sections.push(section);
    includedFiles.push(file.path);
    totalChars += section.length + 2;
  }

  return {
    text: sections.join("\n\n"),
    includedFiles,
    skippedFiles,
    truncated,
  };
}

/**
 * 计算文件在审查预算中的优先级，核心代码优先于文档与辅助文件。
 *
 * @param {string} filePath 仓库内相对路径
 * @returns {number} 越小优先级越高
 */
function getFilePriority(filePath) {
  if (filePath.startsWith("src/")) {
    return 0;
  }
  if (filePath === "index.html" || filePath === "styles.css" || filePath === "build-www.mjs") {
    return 1;
  }
  if (filePath.startsWith("android/app/src/")) {
    return 2;
  }
  if (filePath.startsWith("tests/")) {
    return 3;
  }
  if (filePath.startsWith(".github/")) {
    return 4;
  }
  return 5;
}

/**
 * 去除 JS 代码中的注释、字符串与正则字面量内容，减少静态扫描误报。
 *
 * @param {string} source 源代码字符串
 * @returns {string} 保留行结构的纯代码骨架文本
 */
function stripJsNonCodePreserveLines(source) {
  const text = String(source ?? "");
  let out = "";
  let i = 0;
  let lastTokenChar = ";";
  const templateBraceStack = [];

  const scanTemplateSegment = () => {
    while (i < text.length) {
      if (text[i] === "\\") {
        out += text[i + 1] === "\n" ? " \n" : "  ";
        i += 2;
        continue;
      }
      if (text[i] === "`") {
        out += " ";
        i += 1;
        lastTokenChar = ")";
        return;
      }
      if (text[i] === "$" && text[i + 1] === "{") {
        // 保留模板插值表达式内的代码骨架，防止漏检 `${window.innerWidth}` 等违规调用
        out += "  ";
        i += 2;
        templateBraceStack.push(1);
        lastTokenChar = "(";
        return;
      }
      out += text[i] === "\n" ? "\n" : " ";
      i += 1;
    }
  };

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1] || "";

    // 模板字符串插值表达式的花括号配对
    if (templateBraceStack.length > 0) {
      if (ch === "{") {
        templateBraceStack[templateBraceStack.length - 1] += 1;
        out += ch;
        lastTokenChar = ch;
        i += 1;
        continue;
      }
      if (ch === "}") {
        templateBraceStack[templateBraceStack.length - 1] -= 1;
        if (templateBraceStack[templateBraceStack.length - 1] === 0) {
          templateBraceStack.pop();
          out += " ";
          i += 1;
          scanTemplateSegment();
          continue;
        }
        out += ch;
        lastTokenChar = ch;
        i += 1;
        continue;
      }
    }

    // 单行注释
    if (ch === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }

    // 块注释
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < text.length) {
        if (text[i] === "*" && text[i + 1] === "/") {
          out += "  ";
          i += 2;
          break;
        }
        out += text[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      continue;
    }

    // 正则字面量（仅在运算符/分隔符后出现 `/` 时按正则跳过，避免把除法当正则）
    if (ch === "/" && "(=,:[!&|?;{}+\n".includes(lastTokenChar)) {
      out += " ";
      i += 1;
      let inCharClass = false;
      while (i < text.length && text[i] !== "\n") {
        if (text[i] === "\\") {
          out += "  ";
          i += 2;
          continue;
        }
        if (text[i] === "[") {
          inCharClass = true;
        } else if (text[i] === "]") {
          inCharClass = false;
        } else if (text[i] === "/" && !inCharClass) {
          out += " ";
          i += 1;
          break;
        }
        out += " ";
        i += 1;
      }
      lastTokenChar = ")";
      continue;
    }

    // 普通字符串字面量
    if (ch === "\"" || ch === "'") {
      const quote = ch;
      out += " ";
      i += 1;
      while (i < text.length) {
        if (text[i] === "\\") {
          out += text[i + 1] === "\n" ? " \n" : "  ";
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          out += " ";
          i += 1;
          break;
        }
        out += text[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      lastTokenChar = ")";
      continue;
    }

    // 模板字面量（保留 `${...}` 内部表达式，仅清空纯文本段）
    if (ch === "`") {
      out += " ";
      i += 1;
      scanTemplateSegment();
      continue;
    }

    out += ch;
    if (!/[ \t\r]/.test(ch)) {
      lastTokenChar = ch;
    }
    i += 1;
  }

  return out;
}

/**
 * 对单份文件内容执行 Cozy Pack 静态规范与格式检查。
 *
 * @param {{ filePath: string, content: string, changedLines?: Set<number> | null }} options 文件检查参数
 * @returns {Array<{ path: string, line: number, severity: string, rule: string, message: string }>} 发现的问题列表
 */
export function checkFileStandards({ filePath, content, changedLines = null }) {
  const findings = [];
  const ext = path.posix.extname(filePath).toLowerCase();
  const isTextCode = [
    ".css",
    ".gradle",
    ".html",
    ".java",
    ".js",
    ".json",
    ".md",
    ".mjs",
    ".xml",
    ".yml",
    ".yaml",
  ].includes(ext);

  if (!isTextCode) {
    return findings;
  }

  const normalizedPath = filePath.replace(/\\/g, "/");
  const isBatchWrapper = normalizedPath === "android/gradlew.bat";

  if (content.charCodeAt(0) === 0xfeff) {
    findings.push({
      path: normalizedPath,
      line: 1,
      severity: "warning",
      rule: "editorconfig-bom",
      message: "文件包含 UTF-8 BOM，不符合 .editorconfig 的无 BOM 约定。",
    });
  }

  if (!isBatchWrapper && content.includes("\r\n")) {
    const crlfLine = content.slice(0, content.indexOf("\r\n")).split("\n").length;
    findings.push({
      path: normalizedPath,
      line: crlfLine,
      severity: "warning",
      rule: "editorconfig-eol",
      message: "检测到 CRLF 换行符，请统一改为 LF（见 .editorconfig）。",
    });
  }

  if (content.length > 0 && !content.endsWith("\n")) {
    const lastLine = content.split(/\r?\n/).length;
    findings.push({
      path: normalizedPath,
      line: lastLine,
      severity: "suggestion",
      rule: "editorconfig-final-newline",
      message: "文件末尾缺少空行（insert_final_newline = true）。",
    });
  }

  const lines = content.split(/\r?\n/);
  const shouldCheckLine = (lineNumber) => !changedLines || changedLines.has(lineNumber);

  let reportedTrailingWs = 0;
  let reportedTabs = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    if (!shouldCheckLine(lineNumber)) {
      continue;
    }
    const line = lines[i];

    if (ext !== ".md" && /[ \t]+$/.test(line) && reportedTrailingWs < 3) {
      reportedTrailingWs += 1;
      findings.push({
        path: normalizedPath,
        line: lineNumber,
        severity: "suggestion",
        rule: "editorconfig-trailing-whitespace",
        message: "存在行尾空白字符，建议按 .editorconfig 清理。",
      });
    }

    if (/^\t+/.test(line) && reportedTabs < 3) {
      reportedTabs += 1;
      findings.push({
        path: normalizedPath,
        line: lineNumber,
        severity: "warning",
        rule: "editorconfig-indent-tabs",
        message: "检测到 Tab 缩进，请改用空格缩进（JS/CSS/HTML 2 空格，Java/Gradle 4 空格）。",
      });
    }
  }

  if (ext === ".js" || ext === ".mjs") {
    checkJavaScriptStandards({
      filePath: normalizedPath,
      content,
      lines,
      shouldCheckLine,
      findings,
    });
  }

  return findings;
}

/**
 * 检查 JS/MJS 文件中的项目专项编码规范与模块边界约束。
 *
 * @param {object} options 检查参数
 */
function checkJavaScriptStandards({ filePath, content, lines, shouldCheckLine, findings }) {
  const codeLines = stripJsNonCodePreserveLines(content).split(/\r?\n/);

  for (let i = 0; i < codeLines.length; i++) {
    const lineNumber = i + 1;
    if (!shouldCheckLine(lineNumber)) {
      continue;
    }
    const line = codeLines[i];

    if (/^\s*import\s+\*\s+as\s+/.test(line)) {
      findings.push({
        path: filePath,
        line: lineNumber,
        severity: "warning",
        rule: "no-wildcard-import",
        message: "禁止使用 `import *` 通配导入，请改用具名导入（见 docs/CODING_STANDARDS.md 第 5 节）。",
      });
    }

    if (/^\s*export\s+let\s+/.test(line)) {
      findings.push({
        path: filePath,
        line: lineNumber,
        severity: "warning",
        rule: "no-mutable-export",
        message: "禁止导出可变绑定 `export let`，请改为只读常量、函数或状态访问器。",
      });
    }

    if (/\b(const|let|var)\s+self\s*=\s*this\b/.test(line)) {
      findings.push({
        path: filePath,
        line: lineNumber,
        severity: "warning",
        rule: "no-self-this",
        message: "禁止 `const self = this`，请统一使用箭头函数。",
      });
    }

    if (PURE_LOGIC_MODULES.has(filePath)) {
      const globalMatch = line.match(BROWSER_GLOBAL_PATTERN);
      if (globalMatch) {
        findings.push({
          path: filePath,
          line: lineNumber,
          severity: "critical",
          rule: "pure-module-boundary",
          message: `纯逻辑模块 ${filePath} 不应依赖浏览器全局对象 \`${globalMatch[1]}\`，需保持可在 Node.js 中独立运行。`,
        });
      }
    }
  }

  if (filePath.startsWith("src/") && lines.length > MAX_SOURCE_LINES) {
    findings.push({
      path: filePath,
      line: 1,
      severity: "suggestion",
      rule: "file-size-guideline",
      message: `文件当前共 ${lines.length} 行（超过 ${MAX_SOURCE_LINES} 行参考阈值），如继续扩展可评估按职责拆分子模块。`,
    });
  }
}

/**
 * 针对一组变更文件运行完整静态检查（含 build-www.mjs 资源同步检查）。
 *
 * @param {{ parsedFiles: Array<object>, rootDir?: string, readFile?: (absPath: string) => string }} options 检查参数
 * @returns {Array<{ path: string, line: number, severity: string, rule: string, message: string }>} 汇总发现列表
 */
export function runStaticChecks({
  parsedFiles,
  rootDir = process.cwd(),
  readFile = (absPath) => fs.readFileSync(absPath, "utf8"),
}) {
  const findings = [];
  const changedPaths = new Set(parsedFiles.map((file) => file.path));

  for (const file of parsedFiles) {
    if (file.status === "deleted" || file.isBinary) {
      continue;
    }

    const absPath = path.join(rootDir, file.path);
    if (!fs.existsSync(absPath)) {
      continue;
    }

    try {
      const content = readFile(absPath);
      const changedLines = file.addedLineNumbers.size > 0 ? file.addedLineNumbers : null;
      findings.push(
        ...checkFileStandards({
          filePath: file.path,
          content,
          changedLines,
        }),
      );
    } catch {
      // 无法按 UTF-8 读取的文件直接跳过，不阻断整体审查
    }

    if (file.status === "added" && needsBuildWwwSyncCheck(file.path) && !changedPaths.has("build-www.mjs")) {
      findings.push({
        path: file.path,
        line: 1,
        severity: "warning",
        rule: "build-www-sync",
        message: "新增了根目录运行时文件或资源目录，请确认是否需要同步更新 build-www.mjs 以打包到 Android Web 资源中。",
      });
    }
  }

  return findings;
}

/**
 * 判断新增文件路径是否属于可能遗漏在 build-www.mjs 外的根目录运行时资源。
 *
 * @param {string} filePath 相对路径
 * @returns {boolean} 是否需要提示检查 build-www.mjs
 */
function needsBuildWwwSyncCheck(filePath) {
  const normalized = filePath.replace(/\\/g, "/");
  if (normalized.startsWith(".") || KNOWN_ROOT_CONFIG_FILES.has(normalized)) {
    return false;
  }

  const segments = normalized.split("/");
  if (segments.length > 1 && NON_RUNTIME_ROOT_PREFIXES.has(segments[0])) {
    return false;
  }

  const ext = path.posix.extname(normalized).toLowerCase();
  return RUNTIME_ASSET_EXTENSIONS.has(ext);
}
