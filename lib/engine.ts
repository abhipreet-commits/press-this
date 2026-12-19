// Deterministic validation + state simulation + instruction writing.
// The AI proposes a plan; this file decides whether it is valid for THIS machine,
// works out exact press counts when the state is known, and writes the text.
// Pure TypeScript: runs on the server and in the browser (offline).

import { tpl } from "./i18n";
import type { ActionType, Control, GuideStep, Lang, Machine, PlanStep, PublicMachine, Restriction } from "./types";

type M = Machine | PublicMachine;

export type CompileError =
  | { reason: "unknown_control"; controlId: string }
  | { reason: "bad_action"; controlId: string; action: ActionType }
  | { reason: "bad_setting"; controlId: string; target: string; allowed: string[] }
  | { reason: "lost_setting"; controlId: string }
  | { reason: "restricted"; restriction: Restriction }
  | { reason: "empty" };

export type CompileResult = { ok: true; steps: GuideStep[] } | { ok: false; error: CompileError };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9+]/g, "");

/** Actions a control supports, derived from its verified properties. */
export function actionsFor(c: Control): ActionType[] {
  if (c.kind === "dial") return ["turn"];
  if (c.kind === "display") return ["check"];
  const a: ActionType[] = ["press"];
  if (c.settings && c.settings.length > 1) a.push("repeat");
  if (c.holdSeconds) a.push("hold");
  return a;
}

function matchSetting(values: string[], target: string): string | undefined {
  const t = norm(target);
  if (!t) return undefined;
  return values.find((v) => norm(v) === t) ?? values.find((v) => norm(v).startsWith(t) || t.startsWith(norm(v)));
}

/** Options a cycling control currently offers, given what we know. */
function optionsFor(c: Control, state: Record<string, string | undefined>): string[] {
  const all = (c.settings ?? []).map((s) => s.value);
  if (!c.dependsOn) return all;
  const dep = state[c.dependsOn.control];
  if (dep === undefined) return all;
  const entry = c.dependsOn.map[dep];
  return entry ? entry.options : all;
}

export function allSettingValues(m: M): string[] {
  return m.controls.flatMap((c) => (c.settings ?? []).map((s) => s.value));
}

const keyOf = (c: Control) => c.stateKey ?? c.id;

export function compilePlan(m: M, plan: PlanStep[], lang: Lang, known: Record<string, string> = {}): CompileResult {
  const byId = new Map(m.controls.map((c) => [c.id, c]));
  const display = m.controls.find((c) => c.kind === "display");
  const state: Record<string, string | undefined> = { ...known };
  /** controlId -> index of step that set it, to detect settings wiped by a later dial turn */
  const setAt: Record<string, number> = {};
  const out: GuideStep[] = [];

  if (!plan.length) return { ok: false, error: { reason: "empty" } };

  for (const [i, step] of plan.entries()) {
    const c = byId.get(step.control_id);
    if (!c) return { ok: false, error: { reason: "unknown_control", controlId: step.control_id } };
    if (!actionsFor(c).includes(step.action)) {
      // Forgive "press" on a cycling button with a target: treat as repeat.
      if (!(step.action === "press" && c.settings?.length && step.target)) {
        return { ok: false, error: { reason: "bad_action", controlId: c.id, action: step.action } };
      }
    }
    const action: ActionType = step.action === "press" && c.settings?.length && step.target ? "repeat" : step.action;
    const base = { controlId: c.id, label: c.label, box: c.box, role: c.role, unreviewed: c.status !== "reviewed" };

    switch (action) {
      case "turn": {
        const values = (c.settings ?? []).map((s) => s.value);
        const v = matchSetting(values, step.target);
        if (!v) return { ok: false, error: { reason: "bad_setting", controlId: c.id, target: step.target, allowed: values } };
        state[c.id] = v;
        // Dependents reset to this position's defaults: their state becomes known.
        for (const d of m.controls) {
          if (d.dependsOn?.control !== c.id) continue;
          if (setAt[keyOf(d)] !== undefined) return { ok: false, error: { reason: "lost_setting", controlId: d.id } };
          const entry = d.dependsOn.map[v];
          state[keyOf(d)] = entry?.default || undefined;
        }
        const point = c.settings?.find((s) => s.value === v)?.point;
        out.push({ ...base, action, target: v, targetPoint: point, text: tpl("turn", lang, { label: c.label, target: v }) });
        break;
      }
      case "repeat": {
        let ctl = c;
        let opts = optionsFor(ctl, state);
        const v = matchSetting(opts, step.target);
        if (!v) return { ok: false, error: { reason: "bad_setting", controlId: c.id, target: step.target, allowed: opts } };
        const key = keyOf(ctl);
        const cur = state[key];
        const watchBox = display?.box;
        let n: number | null = null;
        if (cur !== undefined && opts.includes(cur)) {
          n = ctl.linear ? opts.indexOf(v) - opts.indexOf(cur) : (opts.indexOf(v) - opts.indexOf(cur) + opts.length) % opts.length;
          if (n < 0) {
            // Wrong direction for a linear value: use the paired button (TEMP - instead of TEMP +).
            const p = ctl.pair ? byId.get(ctl.pair) : undefined;
            const popts = p ? optionsFor(p, state) : [];
            if (!p || !popts.includes(cur) || !popts.includes(v)) return { ok: false, error: { reason: "bad_setting", controlId: c.id, target: v, allowed: opts } };
            ctl = p;
            opts = popts;
            n = popts.indexOf(v) - popts.indexOf(cur);
          }
        }
        const b = { ...base, controlId: ctl.id, label: ctl.label, box: ctl.box, unreviewed: ctl.status !== "reviewed", stateKey: key, stateOptions: optionsFor(c, {}) };
        if (n === 0) {
          out.push({ ...b, action: "check", target: v, count: 0, watchBox, text: tpl("alreadySet", lang, { label: ctl.label, target: v }) });
        } else if (n !== null) {
          const k = n === 1 ? "repeatOne" : "repeatN";
          out.push({ ...b, action, target: v, from: cur, count: n, watchBox, text: tpl(k, lang, { label: ctl.label, target: v, from: cur!, n }) });
        } else {
          const pairCtl = ctl.linear && ctl.pair ? byId.get(ctl.pair) : undefined;
          // Direction unknown for a linear value: name both buttons rather than guess.
          const text = pairCtl ? tpl("repeatUntilPair", lang, { label: ctl.label, pair: pairCtl.label, target: v }) : tpl("repeatUntil", lang, { label: ctl.label, target: v });
          out.push({ ...b, action, target: v, until: true, watchBox, text });
        }
        state[key] = v;
        setAt[key] = i;
        break;
      }
      case "hold": {
        const s = c.holdSeconds;
        out.push({ ...base, action, holdSeconds: s, text: s ? tpl("hold", lang, { label: c.label, s }) : tpl("holdUnknown", lang, { label: c.label }) });
        break;
      }
      case "check": {
        // Only allow readings that are real settings on this machine — never invented durations.
        const v = matchSetting(allSettingValues(m), step.target);
        if (!v) continue; // silently drop an unverifiable check
        out.push({ ...base, action, target: v, watchBox: c.box, text: tpl("check", lang, { target: v }) });
        break;
      }
      case "press": {
        const key = c.role === "power" ? "power" : c.role === "start" ? "start" : "press";
        out.push({ ...base, action, text: tpl(key, lang, { label: c.label }) });
        break;
      }
    }
  }

  // Owner restrictions are enforced here, on whatever the plan would set.
  for (const r of m.restrictions) {
    const rc = byId.get(r.control);
    const final = state[rc ? keyOf(rc) : r.control];
    if (final !== undefined && norm(final) === norm(r.value)) {
      return { ok: false, error: { reason: "restricted", restriction: r } };
    }
  }
  if (!out.length) return { ok: false, error: { reason: "empty" } };
  return { ok: true, steps: out };
}

/** Plain-English description of a compile error (owner preview + logs). */
export function describeError(m: M, e: CompileError): string {
  const label = (id: string) => m.controls.find((c) => c.id === id)?.label ?? id;
  switch (e.reason) {
    case "unknown_control":
      return `The plan referred to a control that is not on this machine (${e.controlId}).`;
    case "bad_action":
      return `${label(e.controlId)} can't be used that way (${e.action}).`;
    case "bad_setting":
      return `${label(e.controlId)} has no "${e.target}" setting here. Available: ${e.allowed.join(", ") || "none"}.`;
    case "lost_setting":
      return `A later step would reset ${label(e.controlId)}.`;
    case "restricted":
      return e.restriction.reason;
    case "empty":
      return "No steps were produced.";
  }
}
