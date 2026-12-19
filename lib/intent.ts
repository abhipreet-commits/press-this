// Deterministic, offline intent matching against a machine's OWNER-VERIFIED
// tasks. Used when no AI key is configured, and first (for free) when one is.
import { guessLang, ui } from "./i18n";
import type { Interpretation, Lang, PlanStep, PublicMachine, Machine } from "./types";

type M = Machine | PublicMachine;

export const REPORT_RE = /\b(noise|noisy|loud|leak|leaking|broken|smoke|burning|spark|smell|stink|won'?t start|not working|doesn'?t work|error|kharab|awaaz|aawaz|dhuaan|band ho gay|chal nahi|ruido|roto|averiad|no funciona)\b|आवाज|खराब|धुआ|बदबू|टूट/i;
const EXPLAIN_RE = /what does|what is|what's|kya karta|kya karti|kya hai|kis liye|क्या करता|क्या करती|क्या है|para qué|qué hace|que hace/i;

export type LocalResult = { kind: "interp"; it: Interpretation; matched: string } | { kind: "report" } | { kind: "none"; language: Lang };

export function matchLocal(m: M, text: string, forced?: Lang): LocalResult {
  const lang = forced ?? guessLang(text);
  const t = ` ${text.toLowerCase()} `;
  if (REPORT_RE.test(text)) return { kind: "report" };

  // Owner restrictions mentioned by number ("90 degrees", "16 par").
  const nums = (text.match(/\d{1,4}/g) ?? []).map(Number);
  for (const r of m.restrictions) {
    const n = Number(r.value.replace(/[^\d]/g, ""));
    if (n && nums.includes(n)) {
      return { kind: "interp", matched: `restriction:${r.id}`, it: { language: lang, outcome: "restricted", message: ui("restrictedMsg", lang, { value: r.value }), suggestion: "", steps: [] } };
    }
  }

  // "What does X do?" -> answer from the owner's verified description.
  if (EXPLAIN_RE.test(text)) {
    const c = [...m.controls].sort((a, b) => b.label.length - a.label.length).find((x) => t.includes(x.label.toLowerCase()));
    if (c) return { kind: "interp", matched: `explain:${c.id}`, it: { language: lang, outcome: "explain", message: `${c.label}: ${c.function || "No description yet."}`, suggestion: "", steps: [{ action: "press", control_id: c.id, target: "" }] } };
  }

  // Explicit temperature on a machine with a linear temperature value.
  const tempCtl = m.controls.find((c) => c.stateKey === "temp" && c.linear);
  const deg = /(\d{2})\s*(°|degree|deg|डिग्री|grados|c\b)/i.exec(text) ?? (tempCtl ? /\b(1[6-9]|2\d|30)\b/.exec(text) : null);
  if (tempCtl && deg) {
    const target = `${deg[1]}°C`;
    if ((tempCtl.settings ?? []).some((s) => s.value === target)) {
      const steps: PlanStep[] = [];
      const power = m.controls.find((c) => c.role === "power");
      if (power) steps.push({ action: "press", control_id: power.id, target: "" });
      steps.push({ action: "repeat", control_id: tempCtl.id, target });
      return { kind: "interp", matched: `temperature:${target}`, it: { language: lang, outcome: "plan", message: target, suggestion: "", steps } };
    }
  }

  // Best-scoring owner-verified task.
  let best: { score: number; i: number } = { score: 0, i: -1 };
  m.recipes.forEach((r, i) => {
    const words = [...(r.keywords ?? []), ...Object.values(r.title).map((x) => String(x).toLowerCase())];
    const score = words.reduce((s, w) => s + (w && t.includes(w.toLowerCase()) ? Math.min(3, w.length / 3) : 0), 0);
    if (score > best.score) best = { score, i };
  });
  if (best.i >= 0) {
    const r = m.recipes[best.i];
    return { kind: "interp", matched: `task:${r.id}`, it: { language: lang, outcome: "plan", message: r.title[lang] ?? r.title.en, suggestion: "", steps: r.steps } };
  }
  return { kind: "none", language: lang };
}
