// Precomputes ArUco DICT_4X4_50 bit grids (6x6 incl. border) so the server can
// draw tracking markers on QR stickers without loading OpenCV.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
let cv = require("@techstark/opencv-js");
if (cv instanceof Promise) cv = await cv; else if (!cv.Mat) await new Promise((r) => (cv.onRuntimeInitialized = r));
const dict = cv.getPredefinedDictionary(cv.DICT_4X4_50);
const out = {};
for (let id = 0; id < 50; id++) {
  const m = new cv.Mat();
  cv.generateImageMarker(dict, id, 6, m, 1);
  out[id] = Array.from({ length: 6 }, (_, y) => Array.from({ length: 6 }, (_, x) => (m.data[y * 6 + x] > 127 ? 1 : 0)).join(""));
  m.delete();
}
writeFileSync(new URL("../lib/aruco-4x4.json", import.meta.url), JSON.stringify(out));
console.log("wrote lib/aruco-4x4.json");
