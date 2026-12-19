// Generates the illustrated demo washer panel AND its control geometry from one
// source of truth, so highlight boxes are exact by construction.
// Run: node scripts/gen-demo.mjs
import { writeFileSync } from "node:fs";

const W = 1600, H = 720;
const n = (v, d) => +(v / d).toFixed(4);
const box = (x, y, w, h) => ({ x: n(x, W), y: n(y, H), w: n(w, W), h: n(h, H) });
const pt = (x, y) => ({ x: n(x, W), y: n(y, H) });
const rad = (deg) => (deg * Math.PI) / 180;
const FONT = `font-family="Helvetica Neue, Helvetica, Arial, sans-serif"`;

// ---- Dial ---------------------------------------------------------------
const DC = { x: 560, y: 285 };
const PROGRAMS = [
  ["Cotton", -140], ["Eco 40-60", -105], ["Synthetics", -70], ["Delicates", -35],
  ["Wool", 35], ["Quick Wash", 70], ["Rinse + Spin", 105], ["Spin", 140],
];
const R_DOT = 136, R_TXT = 152;
const dialSettings = PROGRAMS.map(([value, a]) => {
  const dx = Math.sin(rad(a)), dy = -Math.cos(rad(a));
  return { value, a, dot: { x: DC.x + R_DOT * dx, y: DC.y + R_DOT * dy }, txt: { x: DC.x + R_TXT * dx, y: DC.y + R_TXT * dy }, left: a < 0 };
});

// ---- Buttons under the display -------------------------------------------
const BX = [880, 965, 1050, 1135, 1220], BY = 330, BW = 70, BH = 62;
const BUTTONS = [
  { id: "temp", label: "Temp", lines: ["Temp"], icon: "therm" },
  { id: "spin", label: "Spin", lines: ["Spin"], icon: "spin" },
  { id: "rinse", label: "Extra Rinse", lines: ["Extra", "Rinse"], icon: "drops" },
  { id: "delay", label: "Delay Start", lines: ["Delay", "Start"], icon: "clock" },
  { id: "lock", label: "Child Lock", lines: ["Child Lock", "hold 3 s"], icon: "lock" },
];

const icon = (kind, cx, cy, col = "#2b2e33") => {
  const s = `stroke="${col}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  switch (kind) {
    case "therm": return `<g ${s}><path d="M${cx - 4} ${cy + 6} V${cy - 14} a4 4 0 0 1 8 0 V${cy + 6}"/><circle cx="${cx}" cy="${cy + 11}" r="7"/><path d="M${cx + 9} ${cy - 10} h5 M${cx + 9} ${cy - 3} h5"/></g>`;
    case "spin": return `<g ${s}><path d="M${cx + 12} ${cy} a12 12 0 1 1 -4 -9"/><path d="M${cx + 9} ${cy - 15} l-1 7 7 0"/><circle cx="${cx}" cy="${cy}" r="3" fill="${col}"/></g>`;
    case "drops": return `<g ${s}><path d="M${cx - 7} ${cy - 13} c-6 8 -9 12 -9 16 a9 9 0 0 0 18 0 c0 -4 -3 -8 -9 -16z"/><path d="M${cx + 10} ${cy - 8} c-4 5 -5 7 -5 9 a5 5 0 0 0 10 0 c0 -2 -1 -4 -5 -9z"/></g>`;
    case "clock": return `<g ${s}><circle cx="${cx}" cy="${cy}" r="14"/><path d="M${cx} ${cy - 8} V${cy} l6 4"/></g>`;
    case "lock": return `<g ${s}><rect x="${cx - 11}" y="${cy - 3}" width="22" height="17" rx="3"/><path d="M${cx - 7} ${cy - 3} v-5 a7 7 0 0 1 14 0 v5"/></g>`;
    case "power": return `<g stroke="${col}" stroke-width="4.5" fill="none" stroke-linecap="round"><path d="M${cx - 11} ${cy - 10} a16 16 0 1 0 22 0"/><path d="M${cx} ${cy - 19} v15"/></g>`;
    case "play": return `<g fill="${col}"><path d="M${cx - 18} ${cy - 15} l20 15 -20 15z"/><rect x="${cx + 7}" y="${cy - 15}" width="5" height="30" rx="1.5"/><rect x="${cx + 16}" y="${cy - 15}" width="5" height="30" rx="1.5"/></g>`;
  }
};

const ridges = Array.from({ length: 48 }, (_, i) => {
  const a = rad(i * 7.5);
  const r1 = 80, r2 = 90;
  return `<line x1="${(DC.x + r1 * Math.sin(a)).toFixed(1)}" y1="${(DC.y - r1 * Math.cos(a)).toFixed(1)}" x2="${(DC.x + r2 * Math.sin(a)).toFixed(1)}" y2="${(DC.y - r2 * Math.cos(a)).toFixed(1)}"/>`;
}).join("");

const pointerA = rad(-140); // dial currently on Cotton
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs>
  <linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfdfc"/><stop offset="1" stop-color="#e9e8e4"/></linearGradient>
  <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f8f6"/><stop offset=".55" stop-color="#efeeeb"/><stop offset="1" stop-color="#e2e1dd"/></linearGradient>
  <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#c9ccd1"/><stop offset=".6" stop-color="#f3f4f6"/><stop offset="1" stop-color="#9097a0"/></linearGradient>
  <radialGradient id="knob" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#e4e6e9"/><stop offset="1" stop-color="#b9bdc3"/></radialGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3e44"/><stop offset="1" stop-color="#1c1e22"/></linearGradient>
  <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="btn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dcdde0"/></linearGradient>
  <linearGradient id="drawer" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f6f4"/><stop offset="1" stop-color="#e0dfdb"/></linearGradient>
  <radialGradient id="door" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#5b6670"/><stop offset=".7" stop-color="#2a3138"/><stop offset="1" stop-color="#161a1e"/></radialGradient>
  <radialGradient id="startg" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d2d4d8"/></radialGradient>
  <filter id="sh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000" flood-opacity=".22"/></filter>
  <filter id="sh2" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#000" flood-opacity=".25"/></filter>
  <filter id="glow"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<rect width="${W}" height="${H}" fill="#e4e2dc"/>
<rect x="20" y="16" width="${W - 40}" height="${H}" rx="38" fill="url(#body)" stroke="#d3d1cb" stroke-width="2"/>
<!-- door peeking below the panel -->
<circle cx="800" cy="1060" r="470" fill="url(#chrome)" filter="url(#sh2)"/>
<circle cx="800" cy="1060" r="438" fill="#c9cdd2"/>
<circle cx="800" cy="1060" r="420" fill="url(#door)"/>
<path d="M480 720 A420 420 0 0 1 1120 720" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="26"/>
<!-- control panel -->
<rect x="40" y="48" width="${W - 80}" height="470" rx="30" fill="url(#panel)" stroke="#d6d4cf" stroke-width="2" filter="url(#sh)"/>
<rect x="44" y="50" width="${W - 88}" height="10" rx="5" fill="#fff" opacity=".8"/>
<text x="80" y="92" ${FONT} font-size="17" letter-spacing="4" fill="#8b8f95" font-weight="600">DEMO WASHER · W800</text>
<!-- detergent drawer -->
<rect x="62" y="112" width="200" height="370" rx="20" fill="url(#drawer)" stroke="#cfcdc8" stroke-width="2" filter="url(#sh)"/>
<rect x="92" y="400" width="140" height="44" rx="22" fill="#d9d8d4" stroke="#c4c2bd"/>
<text x="162" y="428" ${FONT} font-size="17" text-anchor="middle" fill="#7a7e84" letter-spacing="2">PUSH</text>
<text x="104" y="160" ${FONT} font-size="26" font-weight="700" fill="#8b8f95">I</text>
<text x="150" y="160" ${FONT} font-size="26" font-weight="700" fill="#8b8f95">II</text>
<g fill="none" stroke="#8b8f95" stroke-width="2.5"><circle cx="218" cy="151" r="5"/><circle cx="218" cy="141" r="5"/><circle cx="228" cy="151" r="5"/><circle cx="208" cy="151" r="5"/><circle cx="218" cy="161" r="5"/></g>
<!-- programme dial -->
<text x="${DC.x}" y="104" ${FONT} font-size="17" text-anchor="middle" letter-spacing="5" fill="#6d7177" font-weight="700">PROGRAM</text>
${dialSettings.map((s) => `<circle cx="${s.dot.x.toFixed(1)}" cy="${s.dot.y.toFixed(1)}" r="5" fill="#9aa0a7"/>
<text x="${(s.txt.x + (s.left ? -10 : 10)).toFixed(1)}" y="${(s.txt.y + 8).toFixed(1)}" ${FONT} font-size="23" font-weight="600" fill="#2b2e33" text-anchor="${s.left ? "end" : "start"}">${s.value.replace("Eco 40-60", "Eco 40–60")}</text>`).join("\n")}
<circle cx="${DC.x}" cy="${DC.y}" r="116" fill="url(#chrome)" filter="url(#sh2)"/>
<circle cx="${DC.x}" cy="${DC.y}" r="104" fill="#c3c7cc"/>
<circle cx="${DC.x}" cy="${DC.y}" r="96" fill="url(#knob)"/>
<g stroke="#a9aeb5" stroke-width="2">${ridges}</g>
<circle cx="${DC.x}" cy="${DC.y}" r="70" fill="url(#knob)" stroke="#d0d3d7"/>
<line x1="${(DC.x + 30 * Math.sin(pointerA)).toFixed(1)}" y1="${(DC.y - 30 * Math.cos(pointerA)).toFixed(1)}" x2="${(DC.x + 64 * Math.sin(pointerA)).toFixed(1)}" y2="${(DC.y - 64 * Math.cos(pointerA)).toFixed(1)}" stroke="#2b2e33" stroke-width="7" stroke-linecap="round"/>
<!-- display fascia -->
<rect x="880" y="96" width="410" height="206" rx="22" fill="url(#glass)" filter="url(#sh)"/>
<rect x="880" y="96" width="410" height="206" rx="22" fill="url(#gloss)"/>
<g filter="url(#glow)" fill="#ffb238" ${FONT}>
  <text x="915" y="225" font-size="104" font-weight="300" letter-spacing="-2">40°</text>
  <text x="1112" y="170" font-size="40" font-weight="400">1200</text>
  <text x="1114" y="196" font-size="16" letter-spacing="3" fill="#c98a2c">RPM</text>
  <text x="1112" y="262" font-size="30" font-weight="400">0h</text>
  <text x="1160" y="262" font-size="16" letter-spacing="2" fill="#c98a2c">DELAY</text>
</g>
<g stroke="#5a4520" stroke-width="2.5" fill="none" opacity=".9"><path d="M1238 158 c-5 7 -7 10 -7 13 a7 7 0 0 0 14 0 c0 -3 -2 -6 -7 -13z"/></g>
<line x1="1100" y1="120" x2="1100" y2="278" stroke="#4a4e55" stroke-width="2"/>
<!-- option buttons -->
${BUTTONS.map((b, i) => {
  const x = BX[i], cx = x + BW / 2, cy = BY + BH / 2;
  return `<rect x="${x}" y="${BY}" width="${BW}" height="${BH}" rx="18" fill="url(#btn)" stroke="#c6c8cc" stroke-width="2" filter="url(#sh)"/>
${icon(b.icon, cx, cy)}
${b.lines.map((l, j) => `<text x="${cx}" y="${BY + BH + 30 + j * 21}" ${FONT} font-size="${j === 1 && b.id === "lock" ? 16 : 19}" font-weight="${j === 1 && b.id === "lock" ? 500 : 600}" text-anchor="middle" fill="${j === 1 && b.id === "lock" ? "#6d7177" : "#2b2e33"}">${l}</text>`).join("")}`;
}).join("\n")}
<line x1="1330" y1="96" x2="1330" y2="470" stroke="#d3d1cb" stroke-width="2"/>
<!-- power -->
<circle cx="1440" cy="160" r="50" fill="url(#chrome)" filter="url(#sh2)"/>
<circle cx="1440" cy="160" r="42" fill="url(#startg)"/>
${icon("power", 1440, 164, "#2b2e33")}
<text x="1440" y="242" ${FONT} font-size="21" font-weight="600" text-anchor="middle" fill="#2b2e33">Power</text>
<!-- start / pause -->
<circle cx="1440" cy="358" r="66" fill="url(#chrome)" filter="url(#sh2)"/>
<circle cx="1440" cy="358" r="56" fill="url(#startg)"/>
<circle cx="1440" cy="358" r="56" fill="none" stroke="#7fb8a4" stroke-width="3" opacity=".6"/>
${icon("play", 1437, 358, "#2b2e33")}
<text x="1440" y="458" ${FONT} font-size="21" font-weight="600" text-anchor="middle" fill="#2b2e33">Start/Pause</text>
</svg>`;

// ---- Geometry (normalised) ------------------------------------------------
const pad = 8;
const geometry = {
  width: W,
  height: H,
  program: box(DC.x - 122, DC.y - 122, 244, 244),
  programPoints: Object.fromEntries(dialSettings.map((s) => [s.value, pt(s.dot.x, s.dot.y)])),
  display: box(880, 96, 410, 206),
  buttons: Object.fromEntries(BUTTONS.map((b, i) => [b.id, box(BX[i] - pad, BY - pad, BW + pad * 2, BH + pad * 2)])),
  power: box(1440 - 58, 160 - 58, 116, 116),
  start: box(1440 - 74, 358 - 74, 148, 148),
};

writeFileSync(new URL("../public/demo/washer.svg", import.meta.url), svg);
writeFileSync(new URL("../lib/demo-geometry.json", import.meta.url), JSON.stringify(geometry, null, 2));
console.log("wrote public/demo/washer.svg and lib/demo-geometry.json");
