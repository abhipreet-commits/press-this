// Fuses CV shape candidates (physical controls) with OCR words (labels) and
// recognises the equipment category from visible text. Pure functions: testable.
import type { Box, Control, MachineKind } from "./types";
import type { Word } from "./ocr-client";

export interface Candidate extends Box { round?: boolean }
export type IdentityStatus = "registered_match" | "category_only" | "unknown";

const center = (b: Box) => [b.x + b.w / 2, b.y + b.h / 2] as const;
const inside = (p: readonly [number, number], b: Box, pad = 0) => p[0] >= b.x - pad * b.w && p[0] <= b.x + b.w * (1 + pad) && p[1] >= b.y - pad * b.h && p[1] <= b.y + b.h * (1 + pad);
const clean = (t: string) => t.replace(/[^A-Za-z0-9°+\-./ ]/g, "").trim();

/** A shape becomes a control; text inside it (or just below/above) becomes its label. */
export function fuseControls(cands: Candidate[], words: Word[], minConf = 55): Control[] {
  const good = words.filter((w) => w.conf >= minConf && clean(w.text).length >= 1);
  const used = new Set<number>();
  const out: Control[] = [];
  // Small shapes first so a label inside a button is not claimed by a big enclosing panel.
  const sorted = [...cands].sort((a, b) => a.w * a.h - b.w * b.h);
  for (const c of sorted) {
    const mine = good.map((w, i) => ({ w, i })).filter(({ w, i }) => !used.has(i) && inside(center(w.box), c, 0.05));
    let label = mine.sort((a, b) => a.w.box.x - b.w.box.x).map(({ w }) => clean(w.text)).join(" ").trim();
    if (!label) {
      // Printed label just below or above the control, horizontally overlapping it.
      const near = good.map((w, i) => ({ w, i })).filter(({ w, i }) => {
        if (used.has(i)) return false;
        const [wx, wy] = center(w.box);
        const below = wy > c.y + c.h && wy < c.y + c.h + c.h * 0.9;
        const above = wy < c.y && wy > c.y - c.h * 0.7;
        return (below || above) && wx > c.x - c.w * 0.2 && wx < c.x + c.w * 1.2;
      });
      if (near.length) {
        near.forEach(({ i }) => used.add(i));
        label = near.map(({ w }) => clean(w.text)).join(" ");
      }
    } else mine.forEach(({ i }) => used.add(i));
    const digits = (label.match(/\d/g) ?? []).length;
    const area = c.w * c.h;
    const kind = area > 0.04 && (digits >= 2 || !label) && c.w / c.h > 1.4 ? "display" : "button";
    out.push({ id: "", label: label.slice(0, 40), kind, box: { x: c.x, y: c.y, w: c.w, h: c.h }, function: "", status: "ai" });
  }
  // Drop big unlabeled shapes that merely enclose labelled controls (the panel outline).
  const labelled = out.filter((c) => c.label);
  const final = out.filter((c) => c.label || c.kind === "display" || !labelled.some((l) => inside(center(l.box), c.box) && c.box.w * c.box.h > 4 * l.box.w * l.box.h));
  const ids = new Set<string>();
  return final
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
    .map((c, n) => {
      let id = (c.label || `${c.kind}-${n + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || `control-${n + 1}`;
      for (let k = 2; ids.has(id); k++) id = `${id}-${k}`;
      ids.add(id);
      return { ...c, id, label: c.label || (c.kind === "display" ? "Display" : `Button ${n + 1}`) };
    });
}

const CATEGORY_WORDS: Record<Exclude<MachineKind, "other">, string[]> = {
  ac_remote: ["TEMP", "MODE", "FAN", "SWING", "COOL", "HEAT", "DRY", "TIMER", "SLEEP", "TURBO", "°C"],
  washer: ["SPIN", "RINSE", "COTTON", "WASH", "DELICATE", "WOOL", "SYNTHETIC", "ECO", "PROGRAM", "DELAY"],
  tv_remote: ["VOL", "CH", "INPUT", "SOURCE", "MUTE", "MENU", "HOME", "OK", "NETFLIX", "EXIT"],
  microwave: ["DEFROST", "+30", "STOP", "CANCEL", "CLOCK", "REHEAT", "POPCORN", "POWER LEVEL", "KITCHEN TIMER"],
};
const CATEGORY_LABEL: Record<string, string> = { ac_remote: "Air-conditioner remote", washer: "Washing machine", tv_remote: "TV remote", microwave: "Microwave" };

/** Category from visible printed words. Never claims a make or model. */
export function recogniseCategory(words: Word[]): { kind: MachineKind; label: string; evidence: string[]; status: IdentityStatus } {
  const text = words.filter((w) => w.conf >= 50).map((w) => w.text.toUpperCase());
  let best: { kind: MachineKind; hits: string[] } = { kind: "other", hits: [] };
  for (const [kind, keys] of Object.entries(CATEGORY_WORDS)) {
    const hits = keys.filter((k) => text.some((t) => t.includes(k)));
    if (hits.length > best.hits.length) best = { kind: kind as MachineKind, hits };
  }
  if (best.hits.length >= 2) return { kind: best.kind, label: CATEGORY_LABEL[best.kind], evidence: best.hits, status: "category_only" };
  return { kind: "other", label: "Unknown equipment", evidence: best.hits, status: "unknown" };
}

/** Which detected control best matches a plain request, by label words. Unverified by design. */
const INTENT_LABELS: Array<{ re: RegExp; labels: string[] }> = [
  { re: /cool|cold|thanda|ठंड|garmi|गर्मी|frío|kam|lower|down/i, labels: ["TEMP -", "TEMP-", "TEMP DOWN", "DOWN", "COOL", "MODE"] },
  { re: /warm|hot|garam|गरम|heat|calor|up|raise|higher/i, labels: ["TEMP +", "TEMP+", "TEMP UP", "UP", "HEAT"] },
  { re: /on|off|power|chalu|band|start|बंद|चालू|encender|apagar/i, labels: ["POWER", "ON/OFF", "ON", "START"] },
  { re: /fan|hawa|हवा|air|ventil/i, labels: ["FAN", "SPEED"] },
  { re: /timer|later|ghante|घंटे|delay|horas/i, labels: ["TIMER", "DELAY"] },
  { re: /swing|direction|louver|louvre/i, labels: ["SWING"] },
  { re: /quick|jaldi|जल्दी|fast|rápido/i, labels: ["QUICK", "RAPID", "SPEED", "TURBO"] },
  { re: /spin/i, labels: ["SPIN"] },
  { re: /rinse/i, labels: ["RINSE"] },
  { re: /mode|setting/i, labels: ["MODE"] },
];

export function pointToControl(controls: Control[], text: string): Control | null {
  const up = (s: string) => s.toUpperCase().replace(/\s+/g, " ");
  // Exact label mentioned
  const named = [...controls].sort((a, b) => b.label.length - a.label.length).find((c) => c.label.length > 1 && up(` ${text} `).includes(` ${up(c.label)} `));
  if (named) return named;
  for (const rule of INTENT_LABELS) {
    if (!rule.re.test(text)) continue;
    for (const l of rule.labels) {
      const c = controls.find((x) => up(x.label).replace(/\s/g, "") === l.replace(/\s/g, "")) ?? controls.find((x) => up(x.label).includes(l));
      if (c) return c;
    }
  }
  return null;
}

/**
 * Controls from shapes + per-shape OCR. Keeps every confidently labelled shape;
 * keeps only a few of the largest unlabelled shapes (likely icon buttons or a display).
 */
export function controlsFromShapes(cands: Candidate[], labels: Array<{ text: string; conf: number }>, minConf = 72): Control[] {
  const labelled: Array<{ c: Candidate; label: string }> = [];
  const unlabelled: Candidate[] = [];
  cands.forEach((c, i) => {
    const t = clean(labels[i]?.text ?? "");
    const core = t.replace(/[^A-Za-z0-9]/g, "");
    const short = /^(ON|OFF|UP|OK|CH|TV|AV)$/i.test(core);
    if ((labels[i]?.conf ?? 0) >= minConf && (core.length >= 3 || short || /[+\-]/.test(t))) labelled.push({ c, label: t });
    else if (c.w * c.h > 0.005) unlabelled.push(c);
  });
  const keepUnl = unlabelled.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 4);
  const words: Word[] = labelled.map(({ c, label }) => ({ text: label, conf: 99, box: { x: c.x + c.w * 0.3, y: c.y + c.h * 0.4, w: c.w * 0.4, h: c.h * 0.2 } }));
  return fuseControls([...labelled.map((l) => l.c), ...keepUnl], words);
}

/** Printed words for category recognition, from per-shape labels. */
export function labelsAsWords(labels: Array<{ text: string; conf: number }>): Word[] {
  return labels.filter((l) => l.text).map((l) => ({ text: l.text, conf: l.conf, box: { x: 0, y: 0, w: 0, h: 0 } }));
}
