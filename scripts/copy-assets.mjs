// Copies large runtime assets from node_modules into public/ so the app can
// self-host them (no CDN needed for computer vision). Runs before dev/build.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const copy = (from, to) => {
  const src = path.join(root, from), dst = path.join(root, to);
  if (existsSync(dst) && statSync(dst).size === statSync(src).size) return;
  mkdirSync(path.dirname(dst), { recursive: true });
  copyFileSync(src, dst);
  console.log(`copied ${from} -> ${to}`);
};

copy("node_modules/@techstark/opencv-js/dist/opencv.js", "public/cv/opencv.js");
copy("node_modules/tesseract.js/dist/worker.min.js", "public/ocr/worker.min.js");
const core = "node_modules/tesseract.js-core";
for (const f of readdirSync(path.join(root, core))) if (/lstm\.wasm\.js$/.test(f)) copy(`${core}/${f}`, `public/ocr/core/${f}`);
