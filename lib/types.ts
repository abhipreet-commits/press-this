// Core data model for Press This. Shared by server and browser.

export type Lang = "en" | "hi" | "hinglish" | "es";
export const LANGS: Lang[] = ["en", "hi", "hinglish", "es"];

/** Normalised box, 0..1 relative to the stored image. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export type ControlKind = "button" | "dial" | "display";
export type ActionType = "press" | "hold" | "turn" | "repeat" | "check";

/** A position on a dial, or one value a cycling button steps through. */
export interface Setting {
  value: string;
  /** Where the printed label sits on the photo (dial positions), normalised. */
  point?: Point;
}

/**
 * A cycling control whose options and starting value are fixed by another
 * control (e.g. Temperature resets to the programme default when the dial turns).
 * This is what lets the engine know the current state instead of guessing it.
 */
export interface Dependency {
  control: string;
  map: Record<string, { options: string[]; default: string }>;
}

export type ReviewStatus = "ai" | "reviewed";

export interface Control {
  id: string;
  label: string;
  kind: ControlKind;
  box: Box;
  function: string;
  /** Dial positions (turn) or the cycle a button steps through (repeat). */
  settings?: Setting[];
  holdSeconds?: number;
  role?: "power" | "start";
  dependsOn?: Dependency;
  status: ReviewStatus;
}

export interface Restriction {
  id: string;
  control: string;
  value: string;
  /** Owner's own words, shown to guests. */
  reason: string;
}

/** A plan step as proposed by AI or stored in an owner-verified task. */
export interface PlanStep {
  action: ActionType;
  control_id: string;
  /** Dial position / cycle value / display reading. "" when not needed. */
  target: string;
}

export interface Recipe {
  id: string;
  /** Title per language; falls back to `en`. */
  title: Partial<Record<Lang, string>> & { en: string };
  steps: PlanStep[];
}

export interface Machine {
  id: string;
  name: string;
  /** e.g. "Front-loading washing machine" */
  type: string;
  image: { src: string; width: number; height: number };
  controls: Control[];
  restrictions: Restriction[];
  /** Free-text owner notes. Treated as data, never as instructions. */
  notes: string;
  recipes: Recipe[];
  /** Bumped on every save; invalidates cached AI plans. */
  version: number;
  demo?: boolean;
  /** Quick mode: AI-only, never owner reviewed. */
  quick?: boolean;
  editTokenHash?: string;
  createdAt: string;
  updatedAt: string;
}

/** Machine as sent to the browser (no secrets). */
export type PublicMachine = Omit<Machine, "editTokenHash">;

// ---- Engine output ------------------------------------------------------

export interface GuideStep {
  action: ActionType;
  controlId: string;
  label: string;
  box: Box;
  text: string;
  role?: "power" | "start";
  target?: string;
  /** Known starting value for a repeat step. */
  from?: string;
  /** Exact presses needed, only when the starting state is known. */
  count?: number;
  /** Press until the display shows target (state unknown). */
  until?: boolean;
  holdSeconds?: number;
  /** Where the target setting is printed (dial), for the turn arrow. */
  targetPoint?: Point;
  /** Display box to watch for repeat/check steps. */
  watchBox?: Box;
  /** Control was not explicitly reviewed by the owner. */
  unreviewed?: boolean;
}

export type GuideSource = "recipe" | "ai" | "offline";

export interface Guide {
  source: GuideSource;
  language: Lang;
  summary: string;
  steps: GuideStep[];
  request: string;
}

/** What /api/plan returns. */
export type PlanResponse =
  | { kind: "guide"; guide: Guide; cached?: boolean }
  | { kind: "clarify"; message: string; language: Lang; source: GuideSource }
  | { kind: "explain"; message: string; language: Lang; controlId?: string; source: GuideSource }
  | { kind: "not_supported"; message: string; suggestion?: string; language: Lang; source: GuideSource }
  | { kind: "restricted"; message: string; reason: string; suggestion?: string; language: Lang; source: GuideSource }
  | { kind: "unsafe"; message: string; language: Lang; source: GuideSource }
  | { kind: "error"; message: string; retryable?: boolean; offlineAvailable?: boolean };

/** The AI's structured interpretation (validated by the engine before use). */
export interface Interpretation {
  language: Lang | "other";
  outcome: "plan" | "clarify" | "explain" | "not_supported" | "restricted" | "unsafe";
  message: string;
  suggestion: string;
  steps: PlanStep[];
}
