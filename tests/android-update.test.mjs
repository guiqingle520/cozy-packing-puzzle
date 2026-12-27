import assert from "node:assert/strict";
import test from "node:test";

import { getAndroidUpdate, showAndroidUpdate } from "../src/android-update.js";

const release = {
  tag_name: "v1.1.10",
  draft: false,
  prerelease: false,
  assets: [{ name: "cozy-pack-v1.1.10-release.apk", state: "uploaded", size: 100 }],
};

test("Android 更新使用数字比较版本，并指向对应的 GitHub Release", () => {
  assert.deepEqual(getAndroidUpdate("1.1.2", release), {
    version: "1.1.10",
    url: "https://github.com/guiqingle520/cozy-packing-puzzle/releases/tag/v1.1.10",
  });
  for (const version of ["1.1.10", "1.1.11", "1.2.0", "2.0.0", undefined]) {
    assert.equal(getAndroidUpdate(version, release), null);
  }
});

test("更新提示仅在原生签名检查通过时请求正式版本", async () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;
  const elements = {
    "android-update-version": {},
    "android-update-link": {},
    "android-update": { classList: { remove: () => { elements.shown = true; } } },
  };
  let fetchCount = 0;
  try {
    globalThis.document = {
      querySelector: () => ({ content: "1.1.2" }),
      getElementById: (id) => elements[id],
    };
    globalThis.fetch = async () => {
      fetchCount++;
      return { ok: true, json: async () => release };
    };
    globalThis.window = {};
    await showAndroidUpdate();
    assert.equal(fetchCount, 0);
    globalThis.window = { Capacitor: { getPlatform: () => "android", Plugins: {} } };
    await showAndroidUpdate();
    assert.equal(fetchCount, 0);
    window.Capacitor.Plugins.CozyUpdate = { isOfficialRelease: async () => ({ eligible: false }) };
    await showAndroidUpdate();
    assert.equal(fetchCount, 0);
    assert.equal(elements.shown, undefined);
    window.Capacitor.Plugins.CozyUpdate = { isOfficialRelease: async () => { throw new Error("unavailable"); } };
    await showAndroidUpdate();
    assert.equal(fetchCount, 0);
    window.Capacitor.Plugins.CozyUpdate = { isOfficialRelease: async () => ({ eligible: true }) };
    await showAndroidUpdate();
    assert.equal(fetchCount, 1);
    assert.equal(elements.shown, true);
    assert.equal(elements["android-update-link"].href, releaseUrl());
  } finally {
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
    globalThis.fetch = originalFetch;
  }
});

function releaseUrl() {
  return "https://github.com/guiqingle520/cozy-packing-puzzle/releases/tag/v1.1.10";
}

test("Android 更新要求正式发布且正式 APK 已经上传", () => {
  const [apk] = release.assets;
  for (const override of [
    { draft: true },
    { prerelease: true },
    { tag_name: "v1.1.10-rc.1" },
    { assets: [] },
    { assets: [{ ...apk, name: "cozy-pack-v1.1.10-release-unsigned.apk" }] },
    { assets: [{ ...apk, state: "new" }] },
    { assets: [{ ...apk, size: 0 }] },
  ]) {
    assert.equal(getAndroidUpdate("1.1.2", { ...release, ...override }), null);
  }
});
