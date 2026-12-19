// Generates the printable test fixture "PT-01" (an original AC-remote-style
// panel) as a PNG plus exact control geometry. Drawn with OpenCV so the
// reference pixels and ground-truth boxes come from one source.
// Run: node scripts/gen-fixture.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const require = createRequire(import.meta.url);
let cv = require("@techstark/opencv-js");
if (cv instanceof Promise) cv = await cv;
else if (!cv.Mat) await new Promise((r) => (cv.onRuntimeInitialized = r));

const W = 1000, H = 1400;
const img = new cv.Mat(H, W, cv.CV_8UC3, new cv.Scalar(255, 255, 255));
const BLACK = new cv.Scalar(23, 24, 26), WHITE = new cv.Scalar(255, 255, 255);
const GREY = new cv.Scalar(226, 224, 218), DARK = new cv.Scalar(44, 46, 50), YEL = new cv.Scalar(255, 199, 44);
const font = cv.FONT_HERSHEY_DUPLEX;

// Deterministic PRNG for the texture border.
let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

// 1. Feature-rich border (gives ORB plenty of distinctive corners).
const B = 56;
for (let y = 0; y < H; y += 14) for (let x = 0; x < W; x += 14) {
  const inBorder = x < B || x >= W - B || y < B || y >= H - B;
  if (inBorder && rnd() > 0.5) cv.rectangle(img, new cv.Point(x, y), new cv.Point(x + 13, y + 13), BLACK, -1);
}
cv.rectangle(img, new cv.Point(B, B), new cv.Point(W - B, H - B), BLACK, 4);

const text = (s, x, y, scale, color = BLACK, thick = 2, center = true) => {
  // OpenCV.js has no getTextSize; Hershey Duplex glyphs average ~19px wide, ~22px tall at scale 1.
  const size = { width: s.length * 19 * scale, height: 22 * scale };
  cv.putText(img, s, new cv.Point(center ? Math.round(x - size.width / 2) : x, Math.round(y + size.height / 2)), font, scale, color, thick, cv.LINE_AA);
};

text("PRESS THIS  TEST FIXTURE PT-01", W / 2, 100, 0.95, BLACK, 2);
text("Not a real product. Print at 100% for camera testing.", W / 2, 136, 0.55, DARK, 1);

// 2. Remote body.
const body = { x: 230, y: 170, w: 540, h: 1060 };
const rr = (x, y, w, h, r, color, thick) => {
  // rounded rectangle via rects + circles
  if (thick < 0) {
    cv.rectangle(img, new cv.Point(x + r, y), new cv.Point(x + w - r, y + h), color, -1);
    cv.rectangle(img, new cv.Point(x, y + r), new cv.Point(x + w, y + h - r), color, -1);
    for (const [cx, cy] of [[x + r, y + r], [x + w - r, y + r], [x + r, y + h - r], [x + w - r, y + h - r]]) cv.circle(img, new cv.Point(cx, cy), r, color, -1, cv.LINE_AA);
  } else {
    cv.line(img, new cv.Point(x + r, y), new cv.Point(x + w - r, y), color, thick, cv.LINE_AA);
    cv.line(img, new cv.Point(x + r, y + h), new cv.Point(x + w - r, y + h), color, thick, cv.LINE_AA);
    cv.line(img, new cv.Point(x, y + r), new cv.Point(x, y + h - r), color, thick, cv.LINE_AA);
    cv.line(img, new cv.Point(x + w, y + r), new cv.Point(x + w, y + h - r), color, thick, cv.LINE_AA);
    cv.ellipse(img, new cv.Point(x + r, y + r), new cv.Size(r, r), 180, 0, 90, color, thick, cv.LINE_AA);
    cv.ellipse(img, new cv.Point(x + w - r, y + r), new cv.Size(r, r), 270, 0, 90, color, thick, cv.LINE_AA);
    cv.ellipse(img, new cv.Point(x + w - r, y + h - r), new cv.Size(r, r), 0, 0, 90, color, thick, cv.LINE_AA);
    cv.ellipse(img, new cv.Point(x + r, y + h - r), new cv.Size(r, r), 90, 0, 90, color, thick, cv.LINE_AA);
  }
};
rr(body.x, body.y, body.w, body.h, 70, GREY, -1);
rr(body.x, body.y, body.w, body.h, 70, BLACK, 5);

// 3. Display.
const disp = { x: 290, y: 225, w: 420, h: 190 };
rr(disp.x, disp.y, disp.w, disp.h, 18, DARK, -1);
text("24", 430, 318, 4.2, YEL, 9);
text("C", 560, 285, 1.6, YEL, 3);
cv.circle(img, new cv.Point(540, 262), 8, YEL, 3, cv.LINE_AA);
text("COOL", 640, 270, 0.9, YEL, 2);
text("FAN 2", 640, 330, 0.8, YEL, 2);

// 4. Buttons.
const controls = [];
const add = (id, label, kind, box, extra = {}) => controls.push({ id, label, kind, box: { x: box.x / W, y: box.y / H, w: box.w / W, h: box.h / H }, ...extra });
add("display", "Display", "display", disp);

// Power: round button
const pc = { x: 500, y: 505, r: 58 };
cv.circle(img, new cv.Point(pc.x, pc.y), pc.r, new cv.Scalar(200, 40, 34), -1, cv.LINE_AA);
cv.circle(img, new cv.Point(pc.x, pc.y), pc.r, BLACK, 5, cv.LINE_AA);
text("POWER", pc.x, pc.y, 0.75, WHITE, 2);
add("power", "POWER", "button", { x: pc.x - pc.r - 6, y: pc.y - pc.r - 6, w: pc.r * 2 + 12, h: pc.r * 2 + 12 }, { role: "power" });

const grid = [
  [["mode", "MODE"], ["fan", "FAN"]],
  [["temp-up", "TEMP +"], ["temp-down", "TEMP -"]],
  [["swing", "SWING"], ["timer", "TIMER"]],
  [["sleep", "SLEEP"], ["turbo", "TURBO"]],
];
const bw = 200, bh = 104, gx = [282, 518], gy0 = 610, gstep = 142;
grid.forEach((row, r) => row.forEach(([id, label], c) => {
  const x = gx[c], y = gy0 + r * gstep;
  rr(x, y, bw, bh, 26, WHITE, -1);
  rr(x, y, bw, bh, 26, BLACK, 5);
  text(label, x + bw / 2, y + bh / 2, 0.95, BLACK, 2);
  add(id, label, "button", { x: x - 6, y: y - 6, w: bw + 12, h: bh + 12 });
}));

// 5. ArUco marker (DICT_4X4_50, id 7) for marker-assisted tracking.
const MID = 7, MS = 132, mx = 790, my = 1180;
const dict = cv.getPredefinedDictionary(cv.DICT_4X4_50);
const marker = new cv.Mat();
cv.generateImageMarker(dict, MID, MS, marker, 1);
const mrgb = new cv.Mat();
cv.cvtColor(marker, mrgb, cv.COLOR_GRAY2RGB);
mrgb.copyTo(img.roi(new cv.Rect(mx, my, MS, MS)));
text("ID 7", mx + MS / 2, my - 18, 0.5, DARK, 1);

// 6. Encode PNG (RGB).
const rgb = img.data; // OpenCV drew in the order we gave scalars; treat as RGB
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  rgb.subarray(y * W * 3, (y + 1) * W * 3).forEach((v, i) => (raw[y * (W * 3 + 1) + 1 + i] = v));
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);

writeFileSync(new URL("../public/fixture/pt-01.png", import.meta.url), png);
writeFileSync(
  new URL("../lib/fixture-geometry.json", import.meta.url),
  JSON.stringify({ width: W, height: H, marker: { id: MID, corners: [mx, my, mx + MS, my, mx + MS, my + MS, mx, my + MS].map((v, i) => +(v / (i % 2 ? H : W)).toFixed(5)) }, controls }, null, 2),
);
console.log(`wrote public/fixture/pt-01.png (${png.length} bytes) and lib/fixture-geometry.json (${controls.length} controls)`);
