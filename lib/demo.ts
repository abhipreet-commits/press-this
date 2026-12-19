// The seeded demo machine: an illustrated front-loader with a full state model,
// owner-verified tasks, owner restrictions, and saved answers for offline demos.
import geo from "./demo-geometry.json";
import fx from "./fixture-geometry.json";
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
    keywords: ["quick", "fast", "hurry", "jaldi", "jldi", "जल्दी", "rapido", "rápido", "short", "t-shirt", "tshirt"],
    title: { en: "Quick wash", hi: "जल्दी धुलाई", hinglish: "Jaldi wash", es: "Lavado rápido" },
    steps: [
      { action: "press", control_id: "power", target: "" },
      { action: "turn", control_id: "program", target: "Quick Wash" },
      { action: "press", control_id: "start", target: "" },
    ],
  },
  {
    id: "delicates",
    keywords: ["delicate", "silk", "nazuk", "naazuk", "नाज़ुक", "नाजुक", "delicad", "gentle", "lace"],
    title: { en: "Wash delicate clothes", hi: "नाज़ुक कपड़े धोएँ", hinglish: "Delicate kapde dhona", es: "Ropa delicada" },
    steps: [
      { action: "press", control_id: "power", target: "" },
      { action: "turn", control_id: "program", target: "Delicates" },
      { action: "press", control_id: "start", target: "" },
    ],
  },
  {
    id: "40",
    keywords: ["40", "forty", "चालीस", "chalis", "everyday", "normal wash", "cotton"],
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
    keywords: ["3 hours", "three hours", "3 ghante", "teen ghante", "3 घंटे", "delay", "later", "3 horas", "baad"],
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

const SEED_TIME = "2026-01-01T00:00:00.000Z";

export function demoMachine(id = DEMO_ID, name = "Washer 01"): Machine {
  const now = SEED_TIME;
  return {
    id,
    name,
    kind: "washer",
    property: "Demo Hostel",
    location: "Laundry room, ground floor",
    group: "laundry-ground",
    status: "in_service",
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

// ---- Printable test fixture PT-01 (AC-remote style) -------------------------

const byId = Object.fromEntries(fx.controls.map((c) => [c.id, c]));
const TEMPS_UP = Array.from({ length: 15 }, (_, i) => `${16 + i}°C`);
const box = (id: string) => byId[id].box;

const acControls: Control[] = [
  { id: "display", label: "Display", kind: "display", box: box("display"), status: "reviewed", function: "Shows set temperature, mode and fan speed." },
  { id: "power", label: "POWER", kind: "button", role: "power", box: box("power"), status: "reviewed", function: "Turns the AC on or off." },
  { id: "mode", label: "MODE", kind: "button", box: box("mode"), status: "reviewed", function: "Cycles the mode: Auto, Cool, Dry, Fan, Heat.", settings: ["Auto", "Cool", "Dry", "Fan", "Heat"].map((value) => ({ value })) },
  { id: "fan", label: "FAN", kind: "button", box: box("fan"), status: "reviewed", function: "Cycles fan speed: 1, 2, 3, Auto.", settings: ["FAN 1", "FAN 2", "FAN 3", "FAN AUTO"].map((value) => ({ value })) },
  { id: "temp-up", label: "TEMP +", kind: "button", box: box("temp-up"), status: "reviewed", function: "Raises the set temperature by 1°C per press (max 30°C).", settings: TEMPS_UP.map((value) => ({ value })), stateKey: "temp", linear: true, pair: "temp-down" },
  { id: "temp-down", label: "TEMP -", kind: "button", box: box("temp-down"), status: "reviewed", function: "Lowers the set temperature by 1°C per press (min 16°C).", settings: [...TEMPS_UP].reverse().map((value) => ({ value })), stateKey: "temp", linear: true, pair: "temp-up" },
  { id: "swing", label: "SWING", kind: "button", box: box("swing"), status: "reviewed", function: "Turns the louvre swing on or off." },
  { id: "timer", label: "TIMER", kind: "button", box: box("timer"), status: "reviewed", function: "Sets an off-timer: +1 hour per press, up to 12 hours.", settings: Array.from({ length: 13 }, (_, i) => ({ value: `${i}h` })) },
  { id: "sleep", label: "SLEEP", kind: "button", box: box("sleep"), status: "reviewed", function: "Sleep mode: slowly raises the temperature overnight." },
  { id: "turbo", label: "TURBO", kind: "button", box: box("turbo"), status: "reviewed", function: "Maximum cooling for 30 minutes." },
];

const acRecipes: Recipe[] = [
  {
    id: "cooler",
    keywords: ["cool", "cooler", "colder", "cold", "thanda", "thandi", "ठंडा", "ठंडी", "garmi", "गर्मी", "hot", "frío", "fresco", "kam karna", "kam kar"],
    title: { en: "Make the room cooler", hi: "कमरा ठंडा करें", hinglish: "Kamra thanda karna", es: "Enfriar la habitación" },
    steps: [
      { action: "press", control_id: "power", target: "" },
      { action: "repeat", control_id: "mode", target: "Cool" },
      { action: "repeat", control_id: "temp-down", target: "24°C" },
    ],
  },
  {
    id: "fan-high",
    keywords: ["fan", "hawa", "हवा", "air", "stronger", "tez", "तेज़", "viento", "ventilador"],
    title: { en: "More air (fan 3)", hi: "हवा तेज़ करें", hinglish: "Hawa tez karo", es: "Más aire" },
    steps: [{ action: "repeat", control_id: "fan", target: "FAN 3" }],
  },
  {
    id: "timer2",
    keywords: ["timer", "switch off", "turn off after", "band", "बंद", "2 hours", "2 ghante", "temporizador", "sleep timer"],
    title: { en: "Turn off in 2 hours", hi: "2 घंटे बाद बंद", hinglish: "2 ghante baad band", es: "Apagar en 2 horas" },
    steps: [{ action: "repeat", control_id: "timer", target: "2h" }],
  },
];

export const FIXTURE_ID = "pt01";

export function fixtureMachine(): Machine {
  return {
    id: FIXTURE_ID,
    name: "Room 204 AC remote",
    kind: "ac_remote",
    property: "Demo Hostel",
    location: "Room 204",
    group: "ac-remotes",
    status: "in_service",
    type: "AC remote · printable test fixture PT-01",
    image: { src: "/fixture/pt-01.png", width: fx.width, height: fx.height },
    controls: structuredClone(acControls),
    restrictions: [
      { id: "r16", control: "temp-down", value: "16°C", reason: "Please keep the AC at 18°C or warmer. Very low settings waste energy and don't cool faster." },
      { id: "r17", control: "temp-down", value: "17°C", reason: "Please keep the AC at 18°C or warmer. Very low settings waste energy and don't cool faster." },
    ],
    notes: "Point the remote at the indoor unit above the window.",
    recipes: structuredClone(acRecipes),
    marker: { id: fx.marker.id, corners: fx.marker.corners },
    version: 1,
    demo: true,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  };
}

/** Everything the database is seeded with (and Reset Demo restores). */
export function seedMachines(): Machine[] {
  return [demoMachine(DEMO_ID, "Washer 01"), demoMachine("washer03", "Washer 03"), fixtureMachine()];
}
