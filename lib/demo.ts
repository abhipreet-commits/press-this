// The seeded demo machine: an illustrated front-loader with a full state model,
// owner-verified tasks, owner restrictions, and saved answers for offline demos.
import geo from "./demo-geometry.json";
import type { Control, Interpretation, Machine, Recipe } from "./types";

const PROGRAMS = ["Cotton", "Eco 40-60", "Synthetics", "Delicates", "Wool", "Quick Wash", "Rinse + Spin", "Spin"] as const;
const TEMPS = ["Cold", "20°C", "30°C", "40°C", "60°C", "90°C"];
const SPINS = ["No spin", "400", "800", "1000", "1200", "1400"];
const DELAYS = Array.from({ length: 13 }, (_, i) => `${i}h`);

const t = (n: number) => TEMPS.slice(0, n);
const s = (n: number) => SPINS.slice(0, n);
const TEMP_MAP: Record<string, { options: string[]; default: string }> = {
  Cotton: { options: TEMPS, default: "40°C" },
  "Eco 40-60": { options: ["40°C", "60°C"], default: "40°C" },
  Synthetics: { options: t(5), default: "40°C" },
  Delicates: { options: t(4), default: "30°C" },
  Wool: { options: t(4), default: "30°C" },
  "Quick Wash": { options: t(4), default: "30°C" },
  "Rinse + Spin": { options: [], default: "" },
  Spin: { options: [], default: "" },
};
const SPIN_MAP: Record<string, { options: string[]; default: string }> = {
  Cotton: { options: SPINS, default: "1200" },
  "Eco 40-60": { options: SPINS, default: "1200" },
  Synthetics: { options: s(5), default: "1000" },
  Delicates: { options: s(3), default: "800" },
  Wool: { options: s(3), default: "800" },
  "Quick Wash": { options: s(5), default: "1000" },
  "Rinse + Spin": { options: SPINS, default: "1200" },
  Spin: { options: SPINS, default: "1200" },
};
const all = (options: string[], def: string) =>
  Object.fromEntries(PROGRAMS.map((p) => [p, { options: p === "Spin" && options.includes("On") ? ["Off"] : options, default: def }]));

const controls: Control[] = [
  { id: "power", label: "Power", kind: "button", role: "power", box: geo.power, function: "Switches the machine on or off.", status: "reviewed" },
  {
    id: "program", label: "Program", kind: "dial", box: geo.program, status: "reviewed",
    function: "Chooses the wash programme. Turning it resets temperature, spin and options to that programme's defaults.",
    settings: PROGRAMS.map((value) => ({ value, point: geo.programPoints[value] })),
  },
  { id: "display", label: "Display", kind: "display", box: geo.display, status: "reviewed", function: "Shows temperature, spin speed and delay." },
  {
    id: "temp", label: "Temp", kind: "button", box: geo.buttons.temp, status: "reviewed",
    function: "Steps through the temperatures the chosen programme allows.",
    settings: TEMPS.map((value) => ({ value })), dependsOn: { control: "program", map: TEMP_MAP },
  },
  {
    id: "spin", label: "Spin", kind: "button", box: geo.buttons.spin, status: "reviewed",
    function: "Steps through spin speeds (rpm) the chosen programme allows.",
    settings: SPINS.map((value) => ({ value })), dependsOn: { control: "program", map: SPIN_MAP },
  },
  {
    id: "rinse", label: "Extra Rinse", kind: "button", box: geo.buttons.rinse, status: "reviewed",
    function: "Adds one extra rinse (good for sensitive skin). Toggles Off/On.",
    settings: [{ value: "Off" }, { value: "On" }], dependsOn: { control: "program", map: all(["Off", "On"], "Off") },
  },
  {
    id: "delay", label: "Delay Start", kind: "button", box: geo.buttons.delay, status: "reviewed",
    function: "Delays the start by 1 hour per press, up to 12 hours.",
    settings: DELAYS.map((value) => ({ value })), dependsOn: { control: "program", map: all(DELAYS, "0h") },
  },
  { id: "lock", label: "Child Lock", kind: "button", box: geo.buttons.lock, holdSeconds: 3, status: "reviewed", function: "Locks or unlocks all buttons when held for 3 seconds." },
  { id: "start", label: "Start/Pause", kind: "button", role: "start", box: geo.start, status: "reviewed", function: "Starts or pauses the programme." },
];

const recipes: Recipe[] = [
  {
    id: "quick",
    title: { en: "Quick wash", hi: "जल्दी धुलाई", hinglish: "Jaldi wash", es: "Lavado rápido" },
    steps: [
      { action: "press", control_id: "power", target: "" },
      { action: "turn", control_id: "program", target: "Quick Wash" },
      { action: "press", control_id: "start", target: "" },
    ],
  },
  {
    id: "delicates",
    title: { en: "Wash delicate clothes", hi: "नाज़ुक कपड़े धोएँ", hinglish: "Delicate kapde dhona", es: "Ropa delicada" },
    steps: [
      { action: "press", control_id: "power", target: "" },
      { action: "turn", control_id: "program", target: "Delicates" },
      { action: "press", control_id: "start", target: "" },
    ],
  },
  {
    id: "40",
    title: { en: "Wash at 40°C", hi: "40°C पर धोएँ", hinglish: "40°C par wash", es: "Lavar a 40 °C" },
    steps: [
      { action: "press", control_id: "power", target: "" },
      { action: "turn", control_id: "program", target: "Cotton" },
      { action: "repeat", control_id: "temp", target: "40°C" },
      { action: "press", control_id: "start", target: "" },
    ],
  },
  {
    id: "delay3",
    title: { en: "Start in 3 hours", hi: "3 घंटे बाद शुरू", hinglish: "3 ghante baad start", es: "Empezar en 3 horas" },
    steps: [
      { action: "press", control_id: "power", target: "" },
      { action: "turn", control_id: "program", target: "Cotton" },
      { action: "repeat", control_id: "delay", target: "3h" },
      { action: "press", control_id: "start", target: "" },
    ],
  },
];

export const DEMO_ID = "demo";
/** Public, documented token so judges can try the owner editor on the demo. Reset Demo restores it. */
export const DEMO_EDIT_TOKEN = "demo";

export function demoMachine(): Machine {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    id: DEMO_ID,
    name: "Laundry Room Washer",
    type: "Front-loading washing machine (illustrative demo)",
    image: { src: "/demo/washer.svg", width: geo.width, height: geo.height },
    controls: structuredClone(controls),
    restrictions: [
      { id: "r90", control: "temp", value: "90°C", reason: "90°C is switched off on this machine because it shrinks the bedding. Use 60°C for sheets and towels." },
      { id: "r1400", control: "spin", value: "1400", reason: "1400 rpm makes the machine shake on this floor. Please use 1200 or lower." },
    ],
    notes: "Detergent goes in compartment II of the drawer. Please take clothes out soon after the wash ends.",
    recipes: structuredClone(recipes),
    version: 1,
    demo: true,
    createdAt: now,
    updatedAt: now,
  };
}

// ---- Offline demo answers --------------------------------------------------
// These are saved AI interpretations. They still go through the same engine,
// and the UI always labels them "Offline demo · saved answer".

const quick = recipes[0].steps;
const plan = (...st: Interpretation["steps"]) => st;
export const OFFLINE_ANSWERS: Array<{ phrases: string[]; answer: Interpretation }> = [
  {
    phrases: ["Mujhe jaldi kapde dhone hain", "jaldi kapde dhone hain"],
    answer: { language: "hinglish", outcome: "plan", message: "Jaldi wash ke liye Quick Wash program use karte hain.", suggestion: "", steps: quick },
  },
  {
    phrases: ["Quick wash for a few T-shirts", "quick wash"],
    answer: { language: "en", outcome: "plan", message: "Quick Wash is right for a light load of T-shirts.", suggestion: "", steps: quick },
  },
  {
    phrases: ["मुझे कपड़े 40 डिग्री पर धोने हैं"],
    answer: { language: "hi", outcome: "plan", message: "40°C पर कॉटन प्रोग्राम से धुलाई।", suggestion: "", steps: recipes[2].steps },
  },
  {
    phrases: ["Wash my bedsheets at 90 degrees", "bedsheet 90 degree par dhona hai"],
    answer: { language: "en", outcome: "restricted", message: "The owner has switched off 90°C on this machine. Would you like 60°C on Cotton instead?", suggestion: "Wash my bedsheets at 60 degrees", steps: [] },
  },
  {
    phrases: ["Wash my bedsheets at 60 degrees"],
    answer: {
      language: "en", outcome: "plan", message: "Cotton at 60°C is good for sheets.", suggestion: "",
      steps: plan({ action: "press", control_id: "power", target: "" }, { action: "turn", control_id: "program", target: "Cotton" }, { action: "repeat", control_id: "temp", target: "60°C" }, { action: "press", control_id: "start", target: "" }),
    },
  },
  {
    phrases: ["Dry my clothes"],
    answer: { language: "en", outcome: "not_supported", message: "This is a washing machine only; it has no dryer. The closest option is Spin, which removes extra water.", suggestion: "Just spin my clothes", steps: [] },
  },
  {
    phrases: ["Just spin my clothes"],
    answer: {
      language: "en", outcome: "plan", message: "The Spin programme removes extra water.", suggestion: "",
      steps: plan({ action: "press", control_id: "power", target: "" }, { action: "turn", control_id: "program", target: "Spin" }, { action: "press", control_id: "start", target: "" }),
    },
  },
  {
    phrases: ["Make it work"],
    answer: { language: "en", outcome: "clarify", message: "Happy to help! What do you want to wash: everyday clothes, delicates, or something quick?", suggestion: "", steps: [] },
  },
  {
    phrases: ["Start after 3 hours", "Set delayed start for three hours"],
    answer: { language: "en", outcome: "plan", message: "Cotton, starting in 3 hours.", suggestion: "", steps: recipes[3].steps },
  },
  {
    phrases: ["¿Cómo lavo ropa delicada?", "Quiero lavar ropa delicada con centrifugado bajo"],
    answer: {
      language: "es", outcome: "plan", message: "Programa Delicates con centrifugado suave.", suggestion: "",
      steps: plan({ action: "press", control_id: "power", target: "" }, { action: "turn", control_id: "program", target: "Delicates" }, { action: "repeat", control_id: "spin", target: "400" }, { action: "press", control_id: "start", target: "" }),
    },
  },
];

export const normPhrase = (s: string) => s.toLowerCase().normalize("NFC").replace(/[¿?¡!.,।]/g, "").replace(/\s+/g, " ").trim();

export function findOffline(text: string): Interpretation | undefined {
  const q = normPhrase(text);
  return OFFLINE_ANSWERS.find((a) => a.phrases.some((p) => normPhrase(p) === q))?.answer;
}

export const OFFLINE_EXAMPLES = ["Mujhe jaldi kapde dhone hain", "मुझे कपड़े 40 डिग्री पर धोने हैं", "Wash my bedsheets at 90 degrees", "Dry my clothes", "¿Cómo lavo ropa delicada?"];
