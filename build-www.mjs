import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "www");
const androidBuild = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf8");
const androidVersion = androidBuild.match(/^\s*versionName\s+["'](\d+\.\d+\.\d+)["']/m)?.[1];
if (!androidVersion) throw new Error("Expected an Android versionName in major.minor.patch format");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const item of ["index.html", "styles.css", "src"]) {
  const src = path.join(root, item);
  const dst = path.join(outDir, item);
  fs.cpSync(src, dst, { recursive: true });
}

const indexPath = path.join(outDir, "index.html");
const html = fs.readFileSync(indexPath, "utf8");
fs.writeFileSync(indexPath, html.replace("</head>", `  <meta name="cozy-android-version" content="${androidVersion}" />\n</head>`));

console.log("Synced web assets to www/");
