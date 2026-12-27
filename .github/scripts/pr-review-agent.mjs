import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatDiffForPrompt,
  parseUnifiedDiff,
  runStaticChecks,
} from "./pr-review-checks.mjs";
import {
  buildReviewMessages,
  callOpenAiCompatibleReview,
  formatInlineCommentBody,
  parseReviewResponse,
  renderReviewMarkdown,
} from "./pr-review-llm.mjs";

const DEFAULT_GITHUB_API_URL = "https://api.github.com";
const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4.1-mini";
const TEST_TIMEOUT_MS = 10 * 60 * 1000;
const GITHUB_API_TIMEOUT_MS = 25000;
const GITHUB_API_RETRY_DELAY_MS = 1500;

/**
 * 解析命令行参数。
 *
 * @param {string[]} argv 命令行参数数组（不含 node 与脚本路径）
 * @param {NodeJS.ProcessEnv} [env] 环境变量对象（显式传入便于单元测试）
 * @returns {{ mode: string, base: string, staged: boolean, skipTests: boolean, staticOnly: boolean, help: boolean }} 解析结果
 */
export function parseCliArgs(argv, env = process.env) {
  const options = {
    mode: env.GITHUB_ACTIONS === "true" ? "github" : "local",
    base: "",
    staged: false,
    skipTests: env.SKIP_TESTS === "true",
    staticOnly: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--local") {
      options.mode = "local";
    } else if (arg === "--github") {
      options.mode = "github";
    } else if (arg === "--base" && argv[i + 1]) {
      options.base = argv[i + 1];
      i += 1;
    } else if (arg === "--staged") {
      options.staged = true;
    } else if (arg === "--skip-tests") {
      options.skipTests = true;
    } else if (arg === "--static-only") {
      options.staticOnly = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    }
  }

  return options;
}

/**
 * 打印本地命令行使用说明。
 */
function printHelp() {
  console.log(
    [
      "Cozy Pack 自动 PR 审核智能体",
      "",
      "用法：",
      "  npm run review:pr -- [选项]",
      "  node .github/scripts/pr-review-agent.mjs [选项]",
      "",
      "选项：",
      "  --local         本地命令行模式（默认：非 GitHub Actions 环境）",
      "  --github        GitHub Actions PR 审核模式",
      "  --base <ref>    指定对比基准分支/提交（默认自动探测 origin/main -> main -> HEAD~1）",
      "  --staged        仅审查 git 暂存区变更（本地模式）",
      "  --skip-tests    跳过运行 npm test",
      "  --static-only   仅运行测试与静态检查，不调用大模型接口",
      "  -h, --help      显示此帮助信息",
      "",
      "环境变量（OpenAI 兼容接口）：",
      "  PR_REVIEW_API_KEY   或 OPENAI_API_KEY   API 密钥",
      "  PR_REVIEW_BASE_URL  或 OPENAI_BASE_URL  接口地址（默认 https://api.openai.com/v1）",
      "  PR_REVIEW_MODEL     或 OPENAI_MODEL     模型名称（默认 gpt-4.1-mini）",
    ].join("\n"),
  );
}

/**
 * 安全执行 git 命令并返回标准输出。
 *
 * @param {string[]} args git 参数列表
 * @param {string} [cwd] 执行目录
 * @returns {string} 标准输出文本
 */
function runGit(args, cwd = process.cwd()) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/**
 * 检测给定的 Git ref 是否存在于本地仓库中。
 *
 * @param {string} ref Git 分支或提交引用
 * @param {string} [cwd] 仓库目录
 * @returns {boolean} 是否存在
 */
function hasGitRef(ref, cwd = process.cwd()) {
  try {
    runGit(["rev-parse", "--verify", "--quiet", ref], cwd);
    return true;
  } catch {
    return false;
  }
}

/**
 * 自动探测本地对比基准 ref。
 *
 * @param {string} requestedBase 用户显式指定的 ref
 * @param {string} [cwd] 仓库目录
 * @returns {string} 可用的对比 ref
 */
function resolveLocalBaseRef(requestedBase, cwd = process.cwd()) {
  if (requestedBase) {
    return requestedBase;
  }
  for (const candidate of ["origin/main", "main", "HEAD~1"]) {
    if (hasGitRef(candidate, cwd)) {
      return candidate;
    }
  }
  return "HEAD";
}

/**
 * 读取仓库内的规范文档，文件不存在时返回空字符串。
 *
 * @param {string} relativePath 相对路径
 * @param {string} [rootDir] 仓库根目录
 * @returns {string} 文件内容
 */
function readOptionalText(relativePath, rootDir = process.cwd()) {
  const absPath = path.join(rootDir, relativePath);
  if (!fs.existsSync(absPath)) {
    return "";
  }
  return fs.readFileSync(absPath, "utf8");
}

/**
 * 运行项目的 `node --test` 套件并提炼通过/失败摘要。
 * 直接通过 `process.execPath` 启动 Node，兼容 Windows 与 POSIX 并避免 npm 包装层开销。
 *
 * @param {{ skip?: boolean, skipReason?: string, cwd?: string, timeoutMs?: number }} [options] 执行选项
 * @returns {{ ok: boolean, skipped: boolean, summary: string, output: string }} 测试结果
 */
export function runUnitTests({
  skip = false,
  skipReason = "按配置跳过",
  cwd = process.cwd(),
  timeoutMs = TEST_TIMEOUT_MS,
} = {}) {
  if (skip) {
    return {
      ok: true,
      skipped: true,
      summary: skipReason,
      output: "",
    };
  }

  const result = spawnSync(process.execPath, ["--test"], {
    cwd,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
  });

  const combinedOutput = `${result.stdout || ""}\n${result.stderr || ""}`.trim();
  const passMatch = combinedOutput.match(/(?:ℹ|#)\s*pass\s+(\d+)/);
  const failMatch = combinedOutput.match(/(?:ℹ|#)\s*fail\s+(\d+)/);
  const passCount = passMatch ? Number(passMatch[1]) : null;
  const failCount = failMatch ? Number(failMatch[1]) : null;

  if (result.error) {
    const isTimeout = result.error.code === "ETIMEDOUT";
    const summary = isTimeout
      ? `测试执行超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`
      : `测试进程启动失败（${result.error.message}）`;
    return { ok: false, skipped: false, summary, output: combinedOutput || result.error.message };
  }

  if (result.status === 0) {
    const summary =
      passCount !== null ? `${passCount} 项测试全部通过` : "命令退出码 0";
    return { ok: true, skipped: false, summary, output: combinedOutput };
  }

  const summary =
    failCount !== null
      ? `${failCount} 项失败 / ${passCount ?? 0} 项通过`
      : `退出码 ${result.status ?? "未知"}`;
  return { ok: false, skipped: false, summary, output: combinedOutput };
}

/**
 * 读取大模型配置（优先 PR_REVIEW_*，兼容 OPENAI_* 环境变量）。
 *
 * @param {NodeJS.ProcessEnv} [env] 环境变量对象
 * @returns {{ apiKey: string, baseUrl: string, model: string }} 模型配置
 */
export function resolveLlmConfig(env = process.env) {
  return {
    apiKey: String(env.PR_REVIEW_API_KEY || env.OPENAI_API_KEY || "").trim(),
    baseUrl: String(env.PR_REVIEW_BASE_URL || env.OPENAI_BASE_URL || DEFAULT_BASE_URL).trim(),
    model: String(env.PR_REVIEW_MODEL || env.OPENAI_MODEL || DEFAULT_MODEL).trim(),
  };
}

/**
 * 封装 GitHub REST API 请求，内置超时保护与瞬态错误重试。
 *
 * @param {{ url: string, token: string, method?: string, body?: object, accept?: string, timeoutMs?: number }} options 请求参数
 * @returns {Promise<{ ok: boolean, status: number, text: string, json: object | null }>} 响应对象
 */
async function githubRequest({
  url,
  token,
  method = "GET",
  body = undefined,
  accept = "application/vnd.github+json",
  timeoutMs = GITHUB_API_TIMEOUT_MS,
}) {
  const headers = {
    Accept: accept,
    "User-Agent": "cozy-pack-pr-review-agent",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const maxAttempts = 2;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();

      const isTransientStatus = response.status === 429 || response.status >= 500;
      if (isTransientStatus && attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, GITHUB_API_RETRY_DELAY_MS));
        continue;
      }

      let json = null;
      if (accept.includes("json")) {
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
      }

      return { ok: response.ok, status: response.status, text, json };
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, GITHUB_API_RETRY_DELAY_MS));
        continue;
      }
    }
  }

  throw lastError;
}

/**
 * 尝试为触发 `/review` 的 PR 评论点一个 👀 表情回应，失败不阻断主流程。
 *
 * @param {{ apiUrl: string, repository: string, commentId: string, token: string }} options 参数
 */
async function reactToTriggerComment({ apiUrl, repository, commentId, token }) {
  if (!commentId || !token) {
    return;
  }
  try {
    await githubRequest({
      url: `${apiUrl}/repos/${repository}/issues/comments/${commentId}/reactions`,
      token,
      method: "POST",
      body: { content: "eyes" },
    });
  } catch {
    // 表情回应仅作状态提示，失败忽略
  }
}

/**
 * 执行核心审查流程：测试 -> 静态检查 -> 大模型审查 -> 汇总结果。
 *
 * @param {object} options 审查上下文
 * @returns {Promise<{ reportMarkdown: string, aiReview: object | null, staticFindings: Array<object>, testResult: object }>} 审查产出
 */
async function executeReviewPipeline({
  prTitle,
  prBody,
  diffText,
  rootDir = process.cwd(),
  skipTests = false,
  skipTestsReason = "按配置跳过",
  skipStaticChecks = false,
  staticOnly = false,
  foldInlineIntoSummary = false,
}) {
  const parsedFiles = parseUnifiedDiff(diffText);
  const testResult = runUnitTests({
    skip: skipTests,
    skipReason: skipTestsReason,
    cwd: rootDir,
  });
  const staticFindings = skipStaticChecks ? [] : runStaticChecks({ parsedFiles, rootDir });
  const formattedDiff = formatDiffForPrompt(parsedFiles);

  const llmConfig = resolveLlmConfig();
  let aiReview = null;
  let usedModel = llmConfig.model;
  let llmWarning = "";

  if (staticOnly) {
    llmWarning = "当前以 `--static-only` 模式运行，已跳过大模型审查。";
  } else if (!formattedDiff.text.trim()) {
    llmWarning = "本次变更没有可审查的文本代码 diff（可能仅包含二进制文件或锁文件）。";
  } else if (!llmConfig.apiKey) {
    llmWarning =
      "未配置 `PR_REVIEW_API_KEY`（或 `OPENAI_API_KEY`），本次仅输出自动化测试与静态检查结果。配置后即可开启 AI 深度评审。";
  } else {
    try {
      const codingStandards = readOptionalText("docs/CODING_STANDARDS.md", rootDir);
      const agentsGuide = readOptionalText("AGENTS.md", rootDir);
      const messages = buildReviewMessages({
        prTitle,
        prBody,
        diffText: formattedDiff.text,
        staticFindings,
        testResult,
        codingStandards,
        agentsGuide,
      });

      const llmResponse = await callOpenAiCompatibleReview({
        baseUrl: llmConfig.baseUrl,
        apiKey: llmConfig.apiKey,
        model: llmConfig.model,
        messages,
      });
      usedModel = llmResponse.model;
      aiReview = parseReviewResponse(llmResponse.content, parsedFiles);
    } catch (error) {
      llmWarning = `调用大模型审查失败（已降级输出静态与测试报告）：${error.message}`;
    }
  }

  const reportMarkdown = renderReviewMarkdown({
    prTitle,
    testResult,
    staticFindings,
    aiReview,
    foldedInlineIssues: foldInlineIntoSummary && aiReview ? aiReview.inlineComments : [],
    skippedFiles: formattedDiff.skippedFiles,
    truncated: formattedDiff.truncated,
    model: usedModel,
    llmWarning,
  });

  return {
    reportMarkdown,
    aiReview,
    staticFindings,
    testResult,
    formattedDiff,
    usedModel,
    llmWarning,
  };
}

/**
 * 向 GitHub PR 提交 COMMENT 类型评审（行内批注 + 总结正文）；若行内位置被拒则自动降级为纯汇总评审。
 *
 * @param {object} options 提交参数
 */
async function postGitHubReview({
  apiUrl,
  repository,
  prNumber,
  headSha,
  token,
  pipelineResult,
  prTitle,
}) {
  const endpoint = `${apiUrl}/repos/${repository}/pulls/${prNumber}/reviews`;
  const inlineComments = (pipelineResult.aiReview?.inlineComments || []).map((issue) => ({
    path: issue.path,
    line: issue.line,
    side: "RIGHT",
    body: formatInlineCommentBody(issue),
  }));

  const payload = {
    commit_id: headSha,
    event: "COMMENT",
    body: pipelineResult.reportMarkdown,
    comments: inlineComments,
  };

  const firstAttempt = await githubRequest({
    url: endpoint,
    token,
    method: "POST",
    body: payload,
  });

  if (firstAttempt.ok) {
    console.log(
      `已成功向 PR #${prNumber} 提交审核意见（含 ${inlineComments.length} 条行内批注）。`,
    );
    return;
  }

  if (firstAttempt.status === 403) {
    console.warn(
      `::warning::当前 GITHUB_TOKEN 无权向 PR #${prNumber} 写入评论（通常出现在 Fork PR 的自动触发场景），审核报告已写入 Actions Summary。`,
    );
    return;
  }

  // 若因个别行号不匹配导致 422，将所有行内问题折叠进正文重试，确保评论必定发出
  if (firstAttempt.status === 422 && inlineComments.length > 0) {
    console.warn(
      `::warning::PR #${prNumber} 行内批注位置校验失败（HTTP 422），自动降级为汇总评论模式重试。`,
    );
    const fallbackBody = renderReviewMarkdown({
      prTitle,
      testResult: pipelineResult.testResult,
      staticFindings: pipelineResult.staticFindings,
      aiReview: pipelineResult.aiReview,
      foldedInlineIssues: pipelineResult.aiReview?.inlineComments || [],
      skippedFiles: pipelineResult.formattedDiff.skippedFiles,
      truncated: pipelineResult.formattedDiff.truncated,
      model: pipelineResult.usedModel,
      llmWarning: pipelineResult.llmWarning,
    });

    const fallbackAttempt = await githubRequest({
      url: endpoint,
      token,
      method: "POST",
      body: {
        commit_id: headSha,
        event: "COMMENT",
        body: fallbackBody,
      },
    });

    if (fallbackAttempt.ok) {
      console.log(`已通过汇总评论模式向 PR #${prNumber} 提交审核意见。`);
      return;
    }

    throw new Error(
      `降级提交 PR 审核仍失败（HTTP ${fallbackAttempt.status}）：${fallbackAttempt.text.slice(0, 300)}`,
    );
  }

  throw new Error(
    `提交 GitHub PR 审核失败（HTTP ${firstAttempt.status}）：${firstAttempt.text.slice(0, 300)}`,
  );
}

/**
 * GitHub Actions 模式主流程。
 *
 * @param {{ skipTests: boolean, staticOnly: boolean }} cliOptions CLI 配置
 */
async function runGitHubMode(cliOptions) {
  const token = process.env.GITHUB_TOKEN || "";
  const repository = process.env.GITHUB_REPOSITORY || "";
  const apiUrl = (process.env.GITHUB_API_URL || DEFAULT_GITHUB_API_URL).replace(/\/+$/, "");
  const prNumber = process.env.PR_NUMBER || "";
  const commentId = process.env.TRIGGER_COMMENT_ID || "";

  if (!token || !repository || !prNumber) {
    throw new Error("GitHub 模式缺少必需环境变量：GITHUB_TOKEN、GITHUB_REPOSITORY 或 PR_NUMBER。");
  }

  await reactToTriggerComment({ apiUrl, repository, commentId, token });

  const prRes = await githubRequest({
    url: `${apiUrl}/repos/${repository}/pulls/${prNumber}`,
    token,
  });
  if (!prRes.ok || !prRes.json) {
    throw new Error(`获取 PR #${prNumber} 信息失败（HTTP ${prRes.status}）：${prRes.text.slice(0, 300)}`);
  }

  const pr = prRes.json;
  const prTitle = `#${prNumber} ${pr.title || ""}`.trim();
  const prBody = pr.body || "";
  const headSha = pr.head?.sha || "";
  const baseSha = pr.base?.sha || "";

  // 优先从 GitHub API 获取完整 PR diff，避免浅克隆导致本地 git diff 缺基线
  const diffRes = await githubRequest({
    url: `${apiUrl}/repos/${repository}/pulls/${prNumber}`,
    token,
    accept: "application/vnd.github.v3.diff",
  });

  let diffText = "";
  if (diffRes.ok) {
    diffText = diffRes.text;
  } else if (baseSha && headSha) {
    diffText = runGit(["diff", "--unified=3", `${baseSha}...${headSha}`]);
  } else {
    throw new Error(`无法获取 PR #${prNumber} 的 diff（HTTP ${diffRes.status}）。`);
  }

  const skipTestsReason = process.env.SKIP_TESTS_REASON || "按工作流配置跳过";
  const skipStaticChecks = process.env.SKIP_STATIC_CHECKS === "true";
  const pipelineResult = await executeReviewPipeline({
    prTitle,
    prBody,
    diffText,
    skipTests: cliOptions.skipTests,
    skipTestsReason,
    skipStaticChecks,
    staticOnly: cliOptions.staticOnly,
    foldInlineIntoSummary: false,
  });

  await postGitHubReview({
    apiUrl,
    repository,
    prNumber,
    headSha,
    token,
    pipelineResult,
    prTitle,
  });

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${pipelineResult.reportMarkdown}\n`);
  }
}

/**
 * 本地命令行模式主流程。
 *
 * @param {{ base: string, staged: boolean, skipTests: boolean, staticOnly: boolean }} cliOptions CLI 配置
 */
async function runLocalMode(cliOptions) {
  const currentBranch = runGit(["rev-parse", "--abbrev-ref", "HEAD"]).trim();
  let diffText = "";
  let scopeTitle = "";

  if (cliOptions.staged) {
    diffText = runGit(["diff", "--cached", "--unified=3"]);
    scopeTitle = `本地暂存区（分支 ${currentBranch}）`;
  } else {
    const baseRef = resolveLocalBaseRef(cliOptions.base);
    diffText = runGit(["diff", "--unified=3", baseRef]);
    scopeTitle = `本地分支 ${currentBranch}（对比 ${baseRef}，含工作区未提交修改）`;
  }

  if (!diffText.trim()) {
    console.log(`未检测到代码变更（${scopeTitle}）。`);
    return;
  }

  const pipelineResult = await executeReviewPipeline({
    prTitle: scopeTitle,
    prBody: "",
    diffText,
    skipTests: cliOptions.skipTests,
    skipTestsReason: "通过 --skip-tests 跳过",
    staticOnly: cliOptions.staticOnly,
    foldInlineIntoSummary: true,
  });

  console.log(pipelineResult.reportMarkdown);
}

async function main() {
  const cliOptions = parseCliArgs(process.argv.slice(2));
  if (cliOptions.help) {
    printHelp();
    return;
  }

  if (cliOptions.mode === "github") {
    await runGitHubMode(cliOptions);
  } else {
    await runLocalMode(cliOptions);
  }
}

const currentFilePath = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === currentFilePath) {
  main().catch((error) => {
    console.error(`::error::PR 审核智能体运行失败：${error.message}`);
    process.exit(1);
  });
}
