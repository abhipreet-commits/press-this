// Turns an interpretation (AI, saved offline answer, or owner recipe) into the
// response the guest sees. Same code path for all three, so offline answers are
// validated exactly like live ones.
import { compilePlan, describeError } from "./engine";
import { ui } from "./i18n";
import type { GuideSource, Interpretation, Lang, Machine, PlanResponse, PlanStep, PublicMachine, Recipe } from "./types";

type M = Machine | PublicMachine;

export function toResponse(m: M, it: Interpretation, source: GuideSource, request: string, forced?: Lang): PlanResponse {
  const language: Lang = forced ?? (it.language === "other" ? "en" : it.language);
  const suggestion = it.suggestion?.trim() || undefined;

  switch (it.outcome) {
    case "unsafe":
      return { kind: "unsafe", message: ui("unsafe", language), language, source };
    case "clarify":
      return { kind: "clarify", message: it.message, language, source };
    case "not_supported":
      return { kind: "not_supported", message: it.message, suggestion, language, source };
    case "explain": {
      const id = it.steps[0]?.control_id;
      const controlId = m.controls.some((c) => c.id === id) ? id : undefined;
      return { kind: "explain", message: it.message, controlId, language, source };
    }
    case "restricted": {
      const hay = `${it.message} ${request}`.toLowerCase();
      const r = m.restrictions.find((x) => hay.includes(x.value.toLowerCase().replace("°c", ""))) ?? m.restrictions[0];
      return { kind: "restricted", message: it.message, reason: r?.reason ?? "", suggestion, language, source };
    }
    case "plan":
      return fromPlan(m, it.steps, language, source, request, it.message);
  }
}

export function fromPlan(m: M, steps: PlanStep[], language: Lang, source: GuideSource, request: string, summary: string, known?: Record<string, string>): PlanResponse {
  const r = compilePlan(m, steps, language, known);
  if (r.ok) return { kind: "guide", guide: { plan: steps, known, source, language, summary, steps: r.steps, request } };
  if (r.error.reason === "restricted") {
    const res = r.error.restriction;
    return { kind: "restricted", message: ui("restrictedMsg", language, { value: res.value }), reason: res.reason, language, source };
  }
  return { kind: "not_supported", message: `${ui("cantPlan", language)} ${describeError(m, r.error)}`, language, source };
}

export function fromRecipe(m: M, recipe: Recipe, language: Lang): PlanResponse {
  const title = recipe.title[language] ?? recipe.title.en;
  return fromPlan(m, recipe.steps, language, "recipe", title, title);
}
