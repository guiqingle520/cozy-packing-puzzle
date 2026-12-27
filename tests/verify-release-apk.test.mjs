import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import {
  extractOfficialReleaseTags,
  parseAaptBadging,
  parseApksignerCertificateSha256,
  parseExpectedCertificateSha256,
  parseGradleVersionCode,
  selectPreviousReleaseTag,
  verifyReleaseMetadata,
} from "../.github/scripts/verify-release-apk.mjs";

const EXPECTED_CERT =
  "b2c83b02b6c2ef74e76e2179f4bc3b49df57912165ff8a8cb8d53f114cf4adb0";
const WRONG_CERT =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const SAMPLE_APKSIGNER_OK = `
Verifies
Verified using v2 scheme (APK Signature Scheme v2): true
Signer #1 certificate SHA-256 digest: ${EXPECTED_CERT}
`;

const SAMPLE_BADGING_OK =
  "package: name='com.cozypack.game' versionCode='6' versionName='1.1.4' platformBuildVersionName='15'\n" +
  "sdkVersion:'24'\n";

test("从 CozyUpdatePlugin.java 读取预期签名证书指纹", () => {
  const javaSource = fs.readFileSync(
    "android/app/src/main/java/com/cozypack/game/CozyUpdatePlugin.java",
    "utf8",
  );
  assert.equal(parseExpectedCertificateSha256(javaSource), EXPECTED_CERT);
});

test("解析 apksigner 输出支持大写与冒号分隔格式", () => {
  const upperWithColons = EXPECTED_CERT.toUpperCase().match(/.{2}/g).join(":");
  const output = `Signer #1 certificate SHA-256 digest: ${upperWithColons}\n`;
  assert.deepEqual(parseApksignerCertificateSha256(output), [EXPECTED_CERT]);
  assert.deepEqual(parseApksignerCertificateSha256("Verifies\n"), []);
});

test("解析 aapt2 dump badging 与 Gradle versionCode", () => {
  assert.deepEqual(parseAaptBadging(SAMPLE_BADGING_OK), {
    packageName: "com.cozypack.game",
    versionCode: 6,
    versionName: "1.1.4",
  });
  assert.throws(() => parseAaptBadging("application-label:'Cozy Pack'"));
  assert.equal(parseGradleVersionCode("    defaultConfig {\n        versionCode 5\n    }"), 5);
  assert.equal(parseGradleVersionCode("versionName \"1.1.3\""), null);
});

test("筛选上一正式发布 tag 时过滤草稿、预发布并排除当前 tag", () => {
  const releases = [
    { tag_name: "v1.1.4", draft: false, prerelease: false },
    { tag_name: "v1.1.5-rc.1", draft: false, prerelease: true },
    { tag_name: "v1.2.0", draft: true, prerelease: false },
    { tag_name: "v1.1.3", draft: false, prerelease: false },
    { tag_name: "v1.1.10", draft: false, prerelease: false },
  ];
  const officialTags = extractOfficialReleaseTags(releases);
  assert.deepEqual(officialTags, ["v1.1.4", "v1.1.3", "v1.1.10"]);
  assert.equal(selectPreviousReleaseTag({ tags: officialTags, currentTag: "v1.1.10" }), "v1.1.4");
  assert.equal(selectPreviousReleaseTag({ tags: officialTags, currentTag: "v1.1.4" }), "v1.1.10");
  assert.equal(selectPreviousReleaseTag({ tags: ["v1.1.3"], currentTag: "v1.1.3" }), null);
});

test("正式 APK 校验：正常发布与同一 tag 幂等重跑通过", () => {
  const releaseResult = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput: SAMPLE_APKSIGNER_OK,
    badgingOutput: SAMPLE_BADGING_OK,
    isTag: true,
    currentTag: "v1.1.4",
    previousVersionCode: 5,
  });
  assert.equal(releaseResult.ok, true);
  assert.deepEqual(releaseResult.errors, []);

  // 同一 tag 重跑 v1.1.3 (versionCode 5) 对比上一正式版 v1.1.2 (versionCode 4)
  const rerunResult = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput: SAMPLE_APKSIGNER_OK,
    badgingOutput: "package: name='com.cozypack.game' versionCode='5' versionName='1.1.3'\n",
    isTag: true,
    currentTag: "v1.1.3",
    previousVersionCode: 4,
  });
  assert.equal(rerunResult.ok, true);
});

test("正式 APK 校验：证书错误、包名错误、版本不一致或未递增均失败", () => {
  const wrongCert = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput: `Signer #1 certificate SHA-256 digest: ${WRONG_CERT}\n`,
    badgingOutput: SAMPLE_BADGING_OK,
    isTag: true,
    currentTag: "v1.1.4",
    previousVersionCode: 5,
  });
  assert.equal(wrongCert.ok, false);
  assert.match(wrongCert.errors.join("\n"), /签名证书 SHA-256 不匹配/);

  const multiCert = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput:
      `Signer #1 certificate SHA-256 digest: ${EXPECTED_CERT}\n` +
      `Signer #2 certificate SHA-256 digest: ${WRONG_CERT}\n`,
    badgingOutput: SAMPLE_BADGING_OK,
  });
  assert.equal(multiCert.ok, false);
  assert.match(multiCert.errors.join("\n"), /2 个不同的签名证书/);

  const wrongPackage = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput: SAMPLE_APKSIGNER_OK,
    badgingOutput: "package: name='com.example.other' versionCode='6' versionName='1.1.4'\n",
    isTag: true,
    currentTag: "v1.1.4",
    previousVersionCode: 5,
  });
  assert.equal(wrongPackage.ok, false);
  assert.match(wrongPackage.errors.join("\n"), /applicationId 不匹配/);

  const versionMismatch = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput: SAMPLE_APKSIGNER_OK,
    badgingOutput: "package: name='com.cozypack.game' versionCode='6' versionName='1.1.3'\n",
    isTag: true,
    currentTag: "v1.1.4",
    previousVersionCode: 5,
  });
  assert.equal(versionMismatch.ok, false);
  assert.match(versionMismatch.errors.join("\n"), /versionName/);

  const codeNotIncremented = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput: SAMPLE_APKSIGNER_OK,
    badgingOutput: "package: name='com.cozypack.game' versionCode='5' versionName='1.1.4'\n",
    isTag: true,
    currentTag: "v1.1.4",
    previousVersionCode: 5,
  });
  assert.equal(codeNotIncremented.ok, false);
  assert.match(codeNotIncremented.errors.join("\n"), /versionCode/);
});

test("非 tag 签名构建只校验签名指纹与 applicationId", () => {
  const result = verifyReleaseMetadata({
    expectedCertSha256: EXPECTED_CERT,
    apksignerOutput: SAMPLE_APKSIGNER_OK,
    badgingOutput: "package: name='com.cozypack.game' versionCode='5' versionName='1.1.3'\n",
    isTag: false,
    currentTag: "main",
    previousVersionCode: 5,
  });
  assert.equal(result.ok, true);
});
