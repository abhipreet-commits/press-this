// Category playbooks: built-in, free knowledge of common appliance tasks.
// A task is offered only if every control it needs was actually detected on
// the photo (matched by printed label). Output is always labelled Unverified.
import { guessLang, tpl } from "./i18n";
import type { Control, GuideStep, Lang, MachineKind } from "./types";

type PKind = Exclude<MachineKind, "other">;

interface PStep {
  /** Printed labels that can play this role (first match wins). */
  aliases: string[];
  action: "press" | "power" | "until" | "start";
  /** For "until": what the display should show. */
  target?: string;
}
interface PTask {
  id: string;
  title: Record<Lang, string>;
  keywords: string[];
  steps: PStep[];
}

const POWER = ["POWER", "ON/OFF", "ON OFF", "ON"];
const TEMP_DOWN = ["TEMP -", "TEMP-", "TEMP DOWN", "DOWN", "-"];
const TEMP_UP = ["TEMP +", "TEMP+", "TEMP UP", "UP", "+"];

export const PLAYBOOKS: Record<PKind, PTask[]> = {
  ac_remote: [
    {
      id: "cool", keywords: ["cool", "cooler", "cold", "thanda", "thandi", "ठंड", "garmi", "गर्मी", "hot", "frío", "fresco"],
      title: { en: "Cool the room", hi: "कमरा ठंडा करें", hinglish: "Kamra thanda karo", es: "Enfriar" },
      steps: [{ aliases: POWER, action: "power" }, { aliases: ["MODE"], action: "until", target: "COOL" }, { aliases: TEMP_DOWN, action: "until", target: "24°C" }],
    },
    {
      id: "warmer", keywords: ["warm", "warmer", "less cold", "garam", "गरम", "kam thanda", "calor", "too cold"],
      title: { en: "Make it less cold", hi: "ठंडक कम करें", hinglish: "Thanda kam karo", es: "Menos frío" },
      steps: [{ aliases: TEMP_UP, action: "until", target: "26°C" }],
    },
    {
      id: "fan", keywords: ["fan", "hawa", "हवा", "air", "ventil", "speed"],
      title: { en: "Change fan speed", hi: "हवा की गति बदलें", hinglish: "Fan speed badlo", es: "Velocidad del ventilador" },
      steps: [{ aliases: ["FAN", "FAN SPEED", "SPEED"], action: "until", target: "the speed you want" }],
    },
    {
      id: "timer", keywords: ["timer", "off after", "band", "बंद", "ghante", "घंटे", "temporizador", "sleep"],
      title: { en: "Set an off-timer", hi: "बंद होने का टाइमर", hinglish: "Off timer lagao", es: "Temporizador de apagado" },
      steps: [{ aliases: ["TIMER", "TIMER OFF", "OFF TIMER"], action: "until", target: "the hours you want" }],
    },
    {
      id: "off", keywords: ["turn off", "switch off", "band karo", "band kar", "बंद करो", "apagar"],
      title: { en: "Turn it off", hi: "बंद करें", hinglish: "Band karo", es: "Apagar" },
      steps: [{ aliases: POWER, action: "press" }],
    },
  ],
  washer: [
    {
      id: "quick", keywords: ["quick", "fast", "jaldi", "जल्दी", "rápido", "rapid"],
      title: { en: "Quick wash", hi: "जल्दी धुलाई", hinglish: "Jaldi wash", es: "Lavado rápido" },
      steps: [{ aliases: POWER, action: "power" }, { aliases: ["PROGRAM", "PROGRAMME", "MODE", "PROGRAMS"], action: "until", target: "QUICK" }, { aliases: ["START/PAUSE", "START", "START PAUSE"], action: "start" }],
    },
    {
      id: "rinse", keywords: ["rinse", "extra rinse", "dobara", "kangal"],
      title: { en: "Add an extra rinse", hi: "एक और रिंस", hinglish: "Extra rinse", es: "Aclarado extra" },
      steps: [{ aliases: ["EXTRA RINSE", "RINSE", "RINSE+"], action: "press" }],
    },
    {
      id: "start", keywords: ["start", "chalu", "चालू", "begin", "empezar"],
      title: { en: "Start the wash", hi: "धुलाई शुरू करें", hinglish: "Wash shuru karo", es: "Iniciar" },
      steps: [{ aliases: POWER, action: "power" }, { aliases: ["START/PAUSE", "START", "START PAUSE"], action: "start" }],
    },
  ],
  tv_remote: [
    {
      id: "on", keywords: ["turn on", "on", "chalu", "चालू", "encender", "off", "band"],
      title: { en: "Turn the TV on/off", hi: "टीवी चालू/बंद", hinglish: "TV on/off", es: "Encender/apagar" },
      steps: [{ aliases: POWER, action: "press" }],
    },
    {
      id: "volume", keywords: ["volume", "louder", "awaaz", "आवाज़", "sound", "volumen", "quiet"],
      title: { en: "Change the volume", hi: "आवाज़ बदलें", hinglish: "Awaaz badlo", es: "Volumen" },
      steps: [{ aliases: ["VOL+", "VOL +", "VOL", "VOLUME"], action: "until", target: "the volume you want" }],
    },
    {
      id: "input", keywords: ["hdmi", "input", "source", "laptop", "chromecast", "fuente"],
      title: { en: "Switch input (HDMI)", hi: "इनपुट बदलें", hinglish: "Input badlo", es: "Cambiar entrada" },
      steps: [{ aliases: ["INPUT", "SOURCE", "AV", "TV/AV"], action: "until", target: "the HDMI you want" }],
    },
  ],
  microwave: [
    {
      id: "heat30", keywords: ["heat", "warm", "garam", "गरम", "reheat", "calentar", "30"],
      title: { en: "Heat for 30 seconds", hi: "30 सेकंड गरम करें", hinglish: "30 second garam karo", es: "Calentar 30 s" },
      steps: [{ aliases: ["+30", "+30 SEC", "QUICK START", "START/+30", "START"], action: "start" }],
    },
    {
      id: "stop", keywords: ["stop", "cancel", "roko", "रोको", "parar"],
      title: { en: "Stop / cancel", hi: "रोकें", hinglish: "Roko", es: "Parar" },
      steps: [{ aliases: ["STOP/CANCEL", "STOP", "CANCEL", "CLEAR"], action: "press" }],
    },
    {
      id: "defrost", keywords: ["defrost", "thaw", "descongelar", "baraf"],
      title: { en: "Defrost", hi: "डीफ़्रॉस्ट", hinglish: "Defrost", es: "Descongelar" },
      steps: [{ aliases: ["DEFROST", "AUTO DEFROST"], action: "press" }, { aliases: ["START", "START/+30"], action: "start" }],
    },
  ],
};

const norm = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim();
function find(controls: Control[], aliases: string[]): Control | undefined {
  for (const a of aliases) {
    const c = controls.find((x) => norm(x.label) === norm(a)) ?? controls.find((x) => norm(x.label).replace(/\s/g, "") === norm(a).replace(/\s/g, ""));
    if (c) return c;
  }
  // Looser: label contains the alias word (only for aliases of 3+ letters)
  for (const a of aliases) if (a.length >= 3) { const c = controls.find((x) => norm(x.label).includes(norm(a))); if (c) return c; }
  return undefined;
}

/** Tasks from the playbook whose every control was detected on this photo. */
export function availableTasks(kind: string | undefined, controls: Control[]) {
  const book = PLAYBOOKS[kind as PKind] ?? [];
  return book.filter((t) => t.steps.every((s) => find(controls, s.aliases)));
}

export function compileTask(task: PTask, controls: Control[], lang: Lang): GuideStep[] {
  return task.steps.map((s) => {
    const c = find(controls, s.aliases)!;
    const base = { controlId: c.id, label: c.label, box: c.box, unreviewed: true };
    if (s.action === "until") return { ...base, action: "repeat" as const, until: true, target: s.target, text: tpl("repeatUntil", lang, { label: c.label, target: s.target ?? "" }) };
    const key = s.action === "power" ? "power" : s.action === "start" ? "start" : "press";
    return { ...base, action: "press" as const, text: tpl(key, lang, { label: c.label }) };
  });
}

/** Best playbook task for a request, if its controls were detected. */
export function matchTask(kind: string | undefined, controls: Control[], text: string) {
  const t = ` ${text.toLowerCase()} `;
  let best: { task: PTask; score: number } | null = null;
  for (const task of availableTasks(kind, controls)) {
    const score = [...task.keywords, ...Object.values(task.title).map((x) => x.toLowerCase())].reduce((s, k) => s + (t.includes(k.toLowerCase()) ? k.length : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { task, score };
  }
  return best ? { task: best.task, lang: guessLang(text) } : null;
}
