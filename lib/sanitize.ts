// Validates owner-submitted machine configuration. Never trust the client.
import { z } from "zod";
import { compilePlan } from "./engine";
import type { Control, Machine } from "./types";

const unit = z.number().finite().min(0).max(1);
const BoxZ = z.object({ x: unit, y: unit, w: unit, h: unit });
const ControlZ = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  label: z.string().trim().min(1).max(40),
  kind: z.enum(["button", "dial", "display"]),
  box: BoxZ,
  function: z.string().max(200).default(""),
  settings: z.array(z.object({ value: z.string().trim().min(1).max(30), point: z.object({ x: unit, y: unit }).optional() })).max(30).optional(),
  holdSeconds: z.number().int().min(1).max(30).optional(),
  role: z.enum(["power", "start"]).optional(),
  stateKey: z.string().regex(/^[a-z0-9-]{1,32}$/).optional(),
  linear: z.boolean().optional(),
  pair: z.string().regex(/^[a-z0-9-]{1,32}$/).optional(),
  status: z.enum(["ai", "reviewed"]),
});
const RestrictionZ = z.object({ id: z.string().max(40), control: z.string().max(32), value: z.string().max(30), reason: z.string().trim().min(1).max(300) });
const StepZ = z.object({ action: z.enum(["press", "hold", "turn", "repeat", "check"]), control_id: z.string().max(32), target: z.string().max(30) });
const RecipeZ = z.object({ id: z.string().max(40), keywords: z.array(z.string().max(40)).max(30).optional(), title: z.object({ en: z.string().trim().min(1).max(80) }).catchall(z.string().max(80)), steps: z.array(StepZ).min(1).max(20) });

export const ConfigZ = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.string().trim().max(80).default("Machine"),
  controls: z.array(ControlZ).max(60),
  restrictions: z.array(RestrictionZ).max(20).default([]),
  notes: z.string().max(2000).default(""),
  recipes: z.array(RecipeZ).max(20).default([]),
  kind: z.enum(["washer", "ac_remote", "tv_remote", "microwave", "other"]).optional(),
  property: z.string().trim().max(60).optional(),
  location: z.string().trim().max(80).optional(),
  group: z.string().trim().max(40).optional(),
  marker: z.object({ id: z.number().int().min(0).max(49), corners: z.array(unit).length(8) }).nullable().optional(),
});
export type Config = z.infer<typeof ConfigZ>;

/** Applies a validated config onto a machine, keeping server-owned fields. */
export function applyConfig(base: Machine, cfg: Config): Machine {
  const prev = new Map(base.controls.map((c) => [c.id, c]));
  const ids = new Set<string>();
  const controls: Control[] = cfg.controls
    .filter((c) => !ids.has(c.id) && ids.add(c.id))
    .map((c) => {
      const old = prev.get(c.id);
      const box = { x: c.box.x, y: c.box.y, w: Math.min(c.box.w, 1 - c.box.x), h: Math.min(c.box.h, 1 - c.box.y) };
      // Dependency models are verified data authored with the machine; keep them only if the settings still match.
      const sameSettings = JSON.stringify(old?.settings?.map((s) => s.value)) === JSON.stringify(c.settings?.map((s) => s.value));
      return { ...c, box, ...(old?.dependsOn && sameSettings ? { dependsOn: old.dependsOn } : {}) };
    });
  const restrictions = cfg.restrictions.filter((r) => controls.some((c) => c.id === r.control));
  const next: Machine = {
    ...base, name: cfg.name, type: cfg.type, controls, restrictions, notes: cfg.notes, recipes: [],
    kind: cfg.kind ?? base.kind, property: cfg.property ?? base.property, location: cfg.location ?? base.location, group: cfg.group ?? base.group,
    marker: cfg.marker === null ? undefined : (cfg.marker ?? base.marker),
  };
  // Keep only verified tasks that still compile against the edited machine.
  next.recipes = cfg.recipes.filter((r) => compilePlan(next, r.steps, "en").ok).map((r) => ({ ...r, title: { ...r.title, en: r.title.en } }));
  next.version = base.version + 1;
  next.updatedAt = new Date().toISOString();
  return next;
}
