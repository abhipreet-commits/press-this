// Synthetic "camera photos" of the PT-01 fixture with KNOWN homographies, for
// automated alignment tests and for exercising photo mode without a camera.
// Writes tests/fixtures/*.png and tests/fixtures/cases.json.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { encodePng } from "./png.mjs";

const require = createRequire(import.meta.url);
let cv = require("@techstark/opencv-js");
if (cv instanceof Promise) cv = await cv; else if (!cv.Mat) await new Promise((r) => (cv.onRuntimeInitialized = r));

function decode(buf) {
  let p = 8, w = 0, h = 0; const idat = [];
  while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString("ascii", p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len); if (type === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); } if (type === "IDAT") idat.push(d); p += 12 + len; }
  const raw = inflateSync(Buffer.concat(idat)), stride = w * 3, out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) { if (raw[y * (stride + 1)] !== 0) throw new Error("expected unfiltered PNG"); raw.copy(out, y * stride, y * (stride + 1) + 1, (y + 1) * (stride + 1)); }
  return { w, h, rgb: out };
}

const ref = decode(readFileSync("public/fixture/pt-01.png"));
const src = cv.matFromArray(ref.h, ref.w, cv.CV_8UC3, ref.rgb);

let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
function background(W, H) {
  const m = new cv.Mat(H, W, cv.CV_8UC3, new cv.Scalar(118, 104, 92));
  for (let i = 0; i < 60; i++) cv.rectangle(m, new cv.Point(rnd() * W, rnd() * H), new cv.Point(rnd() * W, rnd() * H), new cv.Scalar(60 + rnd() * 120, 60 + rnd() * 120, 60 + rnd() * 120), -1);
  return m;
}

// Homographies map reference PIXELS (1000x1400) -> photo PIXELS.
const rotScale = (deg, s, tx, ty) => { const a = (deg * Math.PI) / 180; return [s * Math.cos(a), -s * Math.sin(a), tx, s * Math.sin(a), s * Math.cos(a), ty, 0, 0, 1]; };
const cases = [
  { name: "straight", W: 960, H: 1280, H3: rotScale(0, 0.8, 80, 80), kind: "match" },
  { name: "rotated-25", W: 960, H: 1280, H3: rotScale(25, 0.62, 430, 120), kind: "match" },
  { name: "small-far", W: 1280, H: 960, H3: rotScale(-8, 0.42, 400, 220), kind: "match" },
  { name: "perspective", W: 960, H: 1280, H3: [0.75, 0.06, 120, 0.0, 0.7, 140, 0.00022, 0.00006, 1], kind: "match" },
  { name: "dim", W: 960, H: 1280, H3: rotScale(6, 0.7, 150, 120), kind: "match", gain: 0.3 },
  { name: "blurred", W: 960, H: 1280, H3: rotScale(-5, 0.7, 140, 150), kind: "match", blur: 9 },
  { name: "occluded", W: 960, H: 1280, H3: rotScale(3, 0.75, 110, 110), kind: "match", occlude: true },
  { name: "unrelated", W: 960, H: 1280, H3: null, kind: "reject" },
];

const out = [];
for (const c of cases) {
  const bg = background(c.W, c.H);
  if (c.H3) {
    const Hm = cv.matFromArray(3, 3, cv.CV_64F, c.H3);
    const warped = new cv.Mat(), mask = new cv.Mat();
    cv.warpPerspective(src, warped, Hm, new cv.Size(c.W, c.H));
    const white = new cv.Mat(ref.h, ref.w, cv.CV_8UC1, new cv.Scalar(255));
    cv.warpPerspective(white, mask, Hm, new cv.Size(c.W, c.H));
    warped.copyTo(bg, mask);
    warped.delete(); mask.delete(); white.delete(); Hm.delete();
  }
  if (c.gain) bg.convertTo(bg, -1, c.gain, 8);
  if (c.blur) cv.GaussianBlur(bg, bg, new cv.Size(c.blur, c.blur), 0);
  if (c.occlude) cv.rectangle(bg, new cv.Point(0, 0.55 * c.H), new cv.Point(0.45 * c.W, c.H), new cv.Scalar(205, 170, 140), -1); // a "hand"
  writeFileSync(`tests/fixtures/${c.name}.png`, encodePng(bg.data, c.W, c.H));
  out.push({ name: c.name, width: c.W, height: c.H, H: c.H3, kind: c.kind });
  bg.delete();
}
writeFileSync("tests/fixtures/cases.json", JSON.stringify(out, null, 2));
console.log("wrote", out.map((c) => c.name).join(", "));
