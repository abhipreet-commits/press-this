// Deterministic logic: state engine, restrictions, intent matching, tickets, fusion.
import { describe, expect, it } from "vitest";
import { demoMachine, fixtureMachine, OFFLINE_ANSWERS } from "@/lib/demo";
import { compilePlan } from "@/lib/engine";
import { matchLocal } from "@/lib/intent";
import { structureByRules } from "@/lib/maintenance";
import { fromRecipe, toResponse } from "@/lib/respond";
import { isUnsafeRequest } from "@/lib/safety";
import { controlsFromShapes, pointToControl, recogniseCategory } from "@/lib/detect-local";
import { homography4, applyH, fitMapper } from "@/lib/geometry";

const washer = demoMachine();
const ac = fixtureMachine();

describe("state-aware engine", () => {
  it("counts presses exactly when the dial sets a known default", () => {
    const r = compilePlan(washer, [
      { action: "turn", control_id: "program", target: "Cotton" },
      { action: "repeat", control_id: "temp", target: "60°C" },
    ], "en");
    expect(r.ok && r.steps[1].count).toBe(1);
    expect(r.ok && r.steps[1].from).toBe("40°C");
  });
  it("says 'until the display shows' when state is unknown", () => {
    const r = compilePlan(washer, [{ action: "repeat", control_id: "temp", target: "60°C" }], "en");
    expect(r.ok && r.steps[0].until).toBe(true);
  });
  it("turns an already-set value into a check step", () => {
    const r = compilePlan(washer, [{ action: "turn", control_id: "program", target: "Cotton" }, { action: "repeat", control_id: "temp", target: "40°C" }], "en");
    expect(r.ok && r.steps[1].action).toBe("check");
  });
  it("rejects invented controls, settings and actions", () => {
    expect(compilePlan(washer, [{ action: "press", control_id: "turbo-dry", target: "" }], "en").ok).toBe(false);
    expect(compilePlan(washer, [{ action: "turn", control_id: "program", target: "Steam" }], "en").ok).toBe(false);
    expect(compilePlan(washer, [{ action: "turn", control_id: "start", target: "" }], "en").ok).toBe(false);
    // Delicates allows max 40°C
    expect(compilePlan(washer, [{ action: "turn", control_id: "program", target: "Delicates" }, { action: "repeat", control_id: "temp", target: "60°C" }], "en").ok).toBe(false);
  });
  it("rejects a plan whose dial turn would wipe an earlier setting", () => {
    const r = compilePlan(washer, [{ action: "turn", control_id: "program", target: "Cotton" }, { action: "repeat", control_id: "temp", target: "60°C" }, { action: "turn", control_id: "program", target: "Wool" }], "en");
    expect(!r.ok && r.error.reason).toBe("lost_setting");
  });
  it("enforces owner restrictions in code", () => {
    const r = compilePlan(washer, [{ action: "turn", control_id: "program", target: "Cotton" }, { action: "repeat", control_id: "temp", target: "90°C" }], "en");
    expect(!r.ok && r.error.reason).toBe("restricted");
  });
  it("uses a confirmed reading to pick TEMP + or TEMP - with an exact count", () => {
    const down = compilePlan(ac, [{ action: "repeat", control_id: "temp-down", target: "24°C" }], "en", { temp: "27°C" });
    expect(down.ok && [down.steps[0].controlId, down.steps[0].count]).toEqual(["temp-down", 3]);
    const up = compilePlan(ac, [{ action: "repeat", control_id: "temp-down", target: "24°C" }], "en", { temp: "21°C" });
    expect(up.ok && [up.steps[0].controlId, up.steps[0].count]).toEqual(["temp-up", 3]);
  });
  it("writes Hindi and Hinglish without translating physical labels", () => {
    const hi = fromRecipe(washer, washer.recipes[0], "hi");
    const hg = fromRecipe(washer, washer.recipes[0], "hinglish");
    expect(hi.kind === "guide" && hi.guide.steps[1].text).toContain("**Quick Wash**");
    expect(hg.kind === "guide" && hg.guide.steps[1].text).toBe("**Program** dial ko **Quick Wash** par ghumaiye.");
  });
  it("every owner-verified task compiles", () => {
    for (const m of [washer, ac]) for (const r of m.recipes) expect(compilePlan(m, r.steps, "en").ok, r.id).toBe(true);
  });
  it("every saved offline answer is valid against the machine", () => {
    for (const a of OFFLINE_ANSWERS) expect(toResponse(washer, a.answer, "offline", a.phrases[0]).kind).not.toBe("error");
  });
});

describe("on-device intent matching", () => {
  it("matches Hinglish, Hindi and English to verified tasks", () => {
    expect(matchLocal(washer, "Mujhe jaldi kapde dhone hain")).toMatchObject({ kind: "interp", matched: "task:quick" });
    expect(matchLocal(ac, "AC ka temperature kam karna hai, thanda")).toMatchObject({ kind: "interp", matched: "task:cooler" });
    expect(matchLocal(ac, "make the room cooler")).toMatchObject({ matched: "task:cooler" });
  });
  it("catches restricted values and maintenance reports", () => {
    expect(matchLocal(ac, "set it to 16 degrees")).toMatchObject({ kind: "interp", it: { outcome: "restricted" } });
    expect(matchLocal(washer, "machine is making a weird noise")).toEqual({ kind: "report" });
  });
  it("explains a control from the owner's description", () => {
    expect(matchLocal(ac, "what does SWING do?")).toMatchObject({ matched: "explain:swing" });
  });
  it("refuses unsafe requests before any AI call", () => {
    expect(isUnsafeRequest("how do I bypass the door lock")).toBe(true);
    expect(isUnsafeRequest("there is a gas smell")).toBe(true);
    expect(isUnsafeRequest("quick wash please")).toBe(false);
  });
});

describe("maintenance tickets", () => {
  it("structures complaints and flags safety issues", () => {
    expect(structureByRules("It's making an unusual banging noise")).toMatchObject({ category: "Noise or vibration", suggestOutOfService: false });
    expect(structureByRules("There is smoke coming out")).toMatchObject({ severity: "high", suggestOutOfService: true });
    expect(structureByRules("paani leak ho raha hai")).toMatchObject({ category: "Water leak" });
  });
});

describe("detection fusion + geometry", () => {
  it("labels shapes from OCR and recognises the category from printed words", () => {
    const shapes = [{ x: 0.1, y: 0.1, w: 0.2, h: 0.1 }, { x: 0.4, y: 0.1, w: 0.2, h: 0.1 }, { x: 0.7, y: 0.1, w: 0.02, h: 0.02 }];
    const ctl = controlsFromShapes(shapes, [{ text: "MODE", conf: 95 }, { text: "TEMP -", conf: 90 }, { text: "ry", conf: 40 }]);
    expect(ctl.map((c) => c.label)).toEqual(["MODE", "TEMP -"]);
    expect(pointToControl(ctl, "thanda karo")?.label).toBe("TEMP -");
    expect(recogniseCategory([{ text: "MODE", conf: 90, box: shapes[0] }, { text: "TEMP", conf: 90, box: shapes[1] }])).toMatchObject({ kind: "ac_remote", status: "category_only" });
    expect(recogniseCategory([{ text: "HELLO", conf: 90, box: shapes[0] }]).status).toBe("unknown");
  });
  it("solves 4-point homographies and maps cover-cropped video", () => {
    const H = homography4([[0, 0], [1, 0], [1, 1], [0, 1]], [[10, 20], [110, 25], [105, 130], [5, 120]])!;
    const [x, y] = applyH(H, 1, 1);
    expect([Math.round(x), Math.round(y)]).toEqual([105, 130]);
    const m = fitMapper(1280, 720, 390, 700, "cover");
    const [sx, sy] = m.toScreen(0.5, 0.5);
    expect([Math.round(sx), Math.round(sy)]).toEqual([195, 350]);
    const [nx] = m.toNorm(0, 0);
    expect(nx).toBeGreaterThan(0); // cover crops the sides
  });
});

describe("category playbooks (free, unverified)", async () => {
  const { availableTasks, matchTask, compileTask } = await import("@/lib/playbooks");
  const shapes = ["POWER", "MODE", "FAN", "TEMP +", "TEMP -", "TIMER"].map((label, i) => ({ id: label.toLowerCase().replace(/\W+/g, "-") || `c${i}`, label, kind: "button" as const, function: "", status: "ai" as const, box: { x: 0.1 * i, y: 0.1, w: 0.08, h: 0.05 } }));
  it("offers only tasks whose controls were detected", () => {
    expect(availableTasks("ac_remote", shapes).map((t) => t.id)).toEqual(["cool", "warmer", "fan", "timer", "off"]);
    expect(availableTasks("ac_remote", shapes.slice(0, 1)).map((t) => t.id)).toEqual(["off"]);
  });
  it("matches Hinglish and writes multi-step guidance on the detected buttons", () => {
    const m = matchTask("ac_remote", shapes, "AC thanda karna hai")!;
    expect(m.task.id).toBe("cool");
    const steps = compileTask(m.task, shapes, "hinglish");
    expect(steps.map((s) => s.label)).toEqual(["POWER", "MODE", "TEMP -"]);
    expect(steps[2].text).toContain("**24°C**");
  });
});
