import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "www");

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const item of ["index.html", "styles.css", "src"]) {
  const src = path.join(root, item);
  const dst = path.join(outDir, item);
  fs.cpSync(src, dst, { recursive: true });
}

console.log("Synced web assets to www/");
