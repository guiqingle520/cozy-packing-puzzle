import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_PACKAGE_NAME = "com.cozypack.game";
const DEFAULT_UPDATE_PLUGIN_PATH =
  "android/app/src/main/java/com/cozypack/game/CozyUpdatePlugin.java";
const DEFAULT_GRADLE_PATH = "android/app/build.gradle";
const DEFAULT_GITHUB_API_URL = "https://api.github.com";
const RELEASE_TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;

/**
 * 从 CozyUpdatePlugin.java 中提取正式发布证书的 SHA-256 指纹。
 *
 * @param {string} javaSource Java 源码文本
 * @returns {string} 小写 64 位十六进制指纹
 */
export function parseExpectedCertificateSha256(javaSource) {
  const match = String(javaSource ?? "").match(
    /RELEASE_CERTIFICATE_SHA256\s*=\s*"([0-9a-fA-F]{64})"/,
  );
  if (!match) {
    throw new Error("未能在 CozyUpdatePlugin.java 中找到 RELEASE_CERTIFICATE_SHA256");
  }
  return match[1].toLowerCase();
}

/**
 * 归一化十六进制 SHA-256 指纹（去除冒号与空白并转小写）。
 *
 * @param {string} value 原始指纹字符串
 * @returns {string} 归一化后的指纹
 */
export function normalizeSha256(value) {
  return String(value ?? "").replace(/[:\s]/g, "").toLowerCase();
}

/**
 * 从 apksigner verify --verbose --print-certs 输出中提取签名证书 SHA-256 指纹。
 *
 * @param {string} output apksigner 标准输出
 * @returns {string[]} 去重后的签名证书指纹列表（小写十六进制）
 */
export function parseApksignerCertificateSha256(output) {
  const regex = /certificate\s+SHA-256\s+digest:\s*([0-9a-fA-F:]+)/gi;
  const digests = new Set();
  for (const match of String(output ?? "").matchAll(regex)) {
    const normalized = normalizeSha256(match[1]);
    if (/^[0-9a-f]{64}$/.test(normalized)) {
      digests.add(normalized);
    }
  }
  return [...digests];
}

/**
 * 从 aapt2 dump badging 输出中解析包名、versionCode 与 versionName。
 *
 * @param {string} output aapt2 dump badging 输出
 * @returns {{ packageName: string, versionCode: number, versionName: string }} APK 清单元信息
 */
export function parseAaptBadging(output) {
  const lineMatch = String(output ?? "").match(/^package:\s+([^\r\n]+)$/m);
  if (!lineMatch) {
    throw new Error("未能在 aapt2 dump badging 输出中找到 package 信息");
  }
  const line = lineMatch[1];
  const nameMatch = line.match(/\bname='([^']+)'/);
  const codeMatch = line.match(/\bversionCode='(\d+)'/);
  const versionNameMatch = line.match(/\bversionName='([^']+)'/);
  if (!nameMatch || !codeMatch || !versionNameMatch) {
    throw new Error("aapt2 package 信息缺少 name、versionCode 或 versionName");
  }
  return {
    packageName: nameMatch[1],
    versionCode: Number(codeMatch[1]),
    versionName: versionNameMatch[1],
  };
}

/**
 * 从 Android app/build.gradle 中提取 versionCode。
 *
 * @param {string} gradleSource Gradle 文件内容
 * @returns {number | null} 整数 versionCode，未找到时返回 null
 */
export function parseGradleVersionCode(gradleSource) {
  const match = String(gradleSource ?? "").match(/^\s*versionCode\s+(\d+)\b/m);
  return match ? Number(match[1]) : null;
}

/**
 * 解析稳定发布版语义化 tag（如 v1.1.3）。
 *
 * @param {string} tag Git tag 名称
 * @returns {[number, number, number] | null} 版本号三元组
 */
function parseReleaseTagParts(tag) {
  const match = String(tag ?? "").match(RELEASE_TAG_PATTERN);
  return match ? match.slice(1).map(Number) : null;
}

/**
 * 按语义化版本号比较两个发布版 tag。
 *
 * @param {string} tagA 第一个 tag
 * @param {string} tagB 第二个 tag
 * @returns {number} 小于 0 表示 tagA 较旧，大于 0 表示 tagA 较新
 */
export function compareReleaseTags(tagA, tagB) {
  const partsA = parseReleaseTagParts(tagA) ?? [0, 0, 0];
  const partsB = parseReleaseTagParts(tagB) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    if (partsA[i] !== partsB[i]) {
      return partsA[i] - partsB[i];
    }
  }
  return 0;
}

/**
 * 从候选 tag 列表中选出当前 tag 之前最新的正式发布 tag。
 * 排除当前 tag 本身，以支持同一 tag 的幂等重跑。
 *
 * @param {{ tags?: string[], currentTag?: string }} options 候选 tag 配置
 * @returns {string | null} 上一个正式发布 tag，不存在时返回 null
 */
export function selectPreviousReleaseTag({ tags = [], currentTag = "" } = {}) {
  const normalizedCurrent = String(currentTag ?? "").trim();
  const candidates = tags.filter((tag) => {
    if (typeof tag !== "string") {
      return false;
    }
    const trimmed = tag.trim();
    if (!RELEASE_TAG_PATTERN.test(trimmed)) {
      return false;
    }
    return trimmed !== normalizedCurrent;
  });

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => compareReleaseTags(b, a));
  return candidates[0];
}

/**
 * 从 GitHub Releases API 响应中提取正式发布的 tag 列表。
 *
 * @param {Array<object>} releases Releases API 返回数组
 * @returns {string[]} 非草稿、非预发布的稳定版本 tag 列表
 */
export function extractOfficialReleaseTags(releases) {
  if (!Array.isArray(releases)) {
    return [];
  }
  return releases
    .filter((release) => release && !release.draft && !release.prerelease)
    .map((release) => release.tag_name)
    .filter((tag) => typeof tag === "string" && RELEASE_TAG_PATTERN.test(tag));
}

/**
 * 校验正式 APK 的签名证书指纹、applicationId 与版本信息。
 *
 * @param {object} options 校验参数
 * @param {string} options.expectedCertSha256 预期正式证书 SHA-256 指纹
 * @param {string} options.apksignerOutput apksigner verify --verbose --print-certs 输出
 * @param {string} options.badgingOutput aapt2 dump badging 输出
 * @param {boolean} [options.isTag=false] 是否为版本 tag 构建
 * @param {string} [options.currentTag=""] 当前 tag 名称（如 v1.1.4）
 * @param {number | null} [options.previousVersionCode=null] 上一正式发布版本的 versionCode
 * @param {string} [options.expectedPackageName="com.cozypack.game"] 预期 applicationId
 * @returns {{ ok: boolean, errors: string[], summary: object }} 校验结果
 */
export function verifyReleaseMetadata({
  expectedCertSha256,
  apksignerOutput,
  badgingOutput,
  isTag = false,
  currentTag = "",
  previousVersionCode = null,
  expectedPackageName = DEFAULT_PACKAGE_NAME,
}) {
  const errors = [];
  const normalizedExpected = normalizeSha256(expectedCertSha256);
  const actualDigests = parseApksignerCertificateSha256(apksignerOutput);

  if (!/^[0-9a-f]{64}$/.test(normalizedExpected)) {
    errors.push("预期签名证书 SHA-256 指纹格式无效。");
  }
  if (actualDigests.length === 0) {
    errors.push("未能从 apksigner 输出中读取签名证书 SHA-256 指纹。");
  } else if (actualDigests.length > 1) {
    errors.push(`检测到 ${actualDigests.length} 个不同的签名证书，预期仅 1 个正式证书。`);
  } else if (actualDigests[0] !== normalizedExpected) {
    errors.push(
      `签名证书 SHA-256 不匹配：实际 ${actualDigests[0]}，预期 ${normalizedExpected}。`,
    );
  }

  let metadata = { packageName: "", versionCode: null, versionName: "" };
  try {
    metadata = parseAaptBadging(badgingOutput);
  } catch (error) {
    errors.push(error.message);
  }

  if (metadata.packageName && metadata.packageName !== expectedPackageName) {
    errors.push(
      `applicationId 不匹配：实际 ${metadata.packageName}，预期 ${expectedPackageName}。`,
    );
  }

  if (isTag) {
    const trimmedTag = String(currentTag ?? "").trim();
    const tagMatch = trimmedTag.match(RELEASE_TAG_PATTERN);
    if (!tagMatch) {
      errors.push(`当前 tag 格式无效：${trimmedTag}（预期形如 v1.2.3）。`);
    } else if (metadata.versionName) {
      const expectedVersionName = trimmedTag.slice(1);
      if (metadata.versionName !== expectedVersionName) {
        errors.push(
          `APK versionName (${metadata.versionName}) 与 tag (${trimmedTag}) 不一致，预期 ${expectedVersionName}。`,
        );
      }
    }

    if (
      previousVersionCode !== null &&
      previousVersionCode !== undefined &&
      metadata.versionCode !== null &&
      metadata.versionCode <= previousVersionCode
    ) {
      errors.push(
        `APK versionCode (${metadata.versionCode}) 未大于上一正式版本 (${previousVersionCode})。`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      packageName: metadata.packageName,
      versionCode: metadata.versionCode,
      versionName: metadata.versionName,
      certificateSha256: actualDigests[0] ?? null,
      expectedCertificateSha256: normalizedExpected,
      isTag,
      currentTag: isTag ? currentTag : null,
      previousVersionCode,
    },
  };
}

/**
 * 读取指定 git tag 对应的 android/app/build.gradle 中的 versionCode。
 *
 * @param {string} tag Git tag 名称
 * @returns {number | null} versionCode 或 null
 */
function readVersionCodeFromGitTag(tag) {
  try {
    const gradleSource = execFileSync("git", ["show", `${tag}:${DEFAULT_GRADLE_PATH}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return parseGradleVersionCode(gradleSource);
  } catch {
    return null;
  }
}

/**
 * 优先从 GitHub Releases API 查询上一正式发布 tag，不可用时回退到本地 git tags。
 *
 * @param {{ currentTag: string, repository?: string, token?: string, apiUrl?: string }} options 查询参数
 * @returns {Promise<{ source: string, previousTag: string | null, previousVersionCode: number | null }>} 上一版本信息
 */
async function resolvePreviousReleaseVersion({
  currentTag,
  repository = "",
  token = "",
  apiUrl = DEFAULT_GITHUB_API_URL,
}) {
  if (repository) {
    try {
      const headers = {
        Accept: "application/vnd.github+json",
        "User-Agent": "cozy-pack-release-verifier",
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const url = `${apiUrl.replace(/\/$/, "")}/repos/${repository}/releases?per_page=100`;
      const response = await fetch(url, { headers });
      if (response.ok) {
        const releases = await response.json();
        const releaseTags = extractOfficialReleaseTags(releases);
        const previousTag = selectPreviousReleaseTag({ tags: releaseTags, currentTag });
        if (previousTag) {
          const previousVersionCode = readVersionCodeFromGitTag(previousTag);
          if (previousVersionCode !== null) {
            return { source: "github-release", previousTag, previousVersionCode };
          }
          console.log(
            `::warning::GitHub Release tag ${previousTag} 无法读取 ${DEFAULT_GRADLE_PATH} 中的 versionCode，回退至 git tags。`,
          );
        }
      } else {
        console.log(
          `::warning::查询 GitHub Releases API 失败（HTTP ${response.status}），回退至 git tags。`,
        );
      }
    } catch (error) {
      console.log(`::warning::查询 GitHub Releases API 异常（${error.message}），回退至 git tags。`);
    }
  }

  let gitTags = [];
  try {
    const rawTags = execFileSync("git", ["tag", "--list", "v*"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    gitTags = rawTags
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return { source: "none", previousTag: null, previousVersionCode: null };
  }

  const previousTag = selectPreviousReleaseTag({ tags: gitTags, currentTag });
  if (!previousTag) {
    return { source: "none", previousTag: null, previousVersionCode: null };
  }

  return {
    source: "git-tag",
    previousTag,
    previousVersionCode: readVersionCodeFromGitTag(previousTag),
  };
}

async function runCli() {
  const apkPath = process.env.APK_PATH;
  const apksignerPath = process.env.APKSIGNER_PATH;
  const aapt2Path = process.env.AAPT2_PATH;
  const updatePluginPath = process.env.UPDATE_PLUGIN_PATH || DEFAULT_UPDATE_PLUGIN_PATH;
  const isTag = process.env.IS_TAG === "true";
  const currentTag = process.env.TAG_NAME || "";

  if (!apkPath || !apksignerPath || !aapt2Path) {
    console.error("::error::缺少必需环境变量：APK_PATH、APKSIGNER_PATH、AAPT2_PATH。");
    process.exit(1);
  }

  const javaSource = fs.readFileSync(updatePluginPath, "utf8");
  const expectedCertSha256 = parseExpectedCertificateSha256(javaSource);

  const apksignerOutput = execFileSync(
    apksignerPath,
    ["verify", "--verbose", "--print-certs", apkPath],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  console.log(apksignerOutput.trim());

  const badgingOutput = execFileSync(aapt2Path, ["dump", "badging", apkPath], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  let previousInfo = { source: "skipped", previousTag: null, previousVersionCode: null };
  if (isTag) {
    previousInfo = await resolvePreviousReleaseVersion({
      currentTag,
      repository: process.env.GITHUB_REPOSITORY || "",
      token: process.env.GITHUB_TOKEN || "",
      apiUrl: process.env.GITHUB_API_URL || DEFAULT_GITHUB_API_URL,
    });
  }

  const result = verifyReleaseMetadata({
    expectedCertSha256,
    apksignerOutput,
    badgingOutput,
    isTag,
    currentTag,
    previousVersionCode: previousInfo.previousVersionCode,
  });

  console.log("APK 校验摘要：");
  console.log(`  packageName: ${result.summary.packageName}`);
  console.log(`  versionName: ${result.summary.versionName}`);
  console.log(`  versionCode: ${result.summary.versionCode}`);
  console.log(`  certificateSha256: ${result.summary.certificateSha256}`);
  console.log(`  previousSource: ${previousInfo.source}`);
  if (previousInfo.previousTag) {
    console.log(
      `  previousRelease: ${previousInfo.previousTag} (versionCode ${previousInfo.previousVersionCode})`,
    );
  }

  if (!result.ok) {
    for (const message of result.errors) {
      console.error(`::error::${message}`);
    }
    process.exit(1);
  }

  console.log("正式 APK 签名身份与版本校验通过。");
}

const currentFilePath = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === currentFilePath) {
  runCli().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
