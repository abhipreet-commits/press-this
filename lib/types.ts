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
  /** Controls that change the same value share a state key (e.g. TEMP + and TEMP -). */
  stateKey?: string;
  /** Steps stop at the ends instead of wrapping around (e.g. temperature 16..30). */
  linear?: boolean;
  /** The opposite-direction control for a linear value (TEMP + <-> TEMP -). */
  pair?: string;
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
  /** Words/phrases (any language) that select this task without AI. */
  keywords?: string[];
  /** Title per language; falls back to `en`. */
  title: Partial<Record<Lang, string>> & { en: string };
  steps: PlanStep[];
}

export type ServiceStatus = "in_service" | "attention" | "out_of_service";
export type MachineKind = "washer" | "ac_remote" | "tv_remote" | "microwave" | "other";

/** ArUco marker calibrated against the reference photo (corners normalised, TL,TR,BR,BL). */
export interface MarkerCalibration {
  id: number;
  corners: number[];
}

export interface Machine {
  id: string;
  name: string;
  kind?: MachineKind;
  property?: string;
  location?: string;
  /** Machines in the same group can stand in for each other (e.g. one laundry room). */
  group?: string;
  status: ServiceStatus;
  statusNote?: string;
  marker?: MarkerCalibration;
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
  /** State key this step changes, and the values the guest can confirm it reads now. */
  stateKey?: string;
  stateOptions?: string[];
}

export type GuideSource = "recipe" | "ai" | "offline";

export interface Guide {
  /** The validated plan, kept so the guide can be recompiled when the guest confirms a reading. */
  plan: PlanStep[];
  /** Readings the guest (or OCR) confirmed, keyed by state key. */
  known?: Record<string, string>;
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

// ---- Maintenance ---------------------------------------------------------

export type TicketStatus = "open" | "in_progress" | "resolved";
export interface Ticket {
  id: string;
  machineId: string;
  createdAt: string;
  updatedAt: string;
  status: TicketStatus;
  /** Guest's own words, stored unchanged. */
  original: string;
  summary: string;
  category: string;
  severity: "low" | "medium" | "high";
  needsReview: boolean;
  suggestOutOfService: boolean;
  structuredBy: "ai" | "rules";
}

export interface MachineEvent {
  id: number;
  machineId: string;
  at: string;
  type: "status" | "ticket" | "ticket_update" | "edit";
  text: string;
}

/** Live update pushed to guests and owners over Server-Sent Events. */
export type LiveEvent =
  | { type: "status"; machineId: string; status: ServiceStatus; note?: string; alternatives: Array<{ id: string; name: string; location?: string }> }
  | { type: "ticket"; machineId: string; ticket: Ticket }
  | { type: "machine"; machineId: string };
