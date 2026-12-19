import type { Lang } from "./types";

// Instruction templates. Physical labels are inserted untranslated (wrapped in **)
// so the guest can match them to what is printed on the machine.

type T = Record<Lang, string>;
const fill = (s: string, v: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

const TPL = {
  power: {
    en: "If the display is dark, press **{label}** to switch the machine on.",
    hi: "अगर डिस्प्ले बंद है, तो **{label}** बटन दबाइए।",
    hinglish: "Agar display band hai, toh **{label}** button dabaiye.",
    es: "Si la pantalla está apagada, pulse **{label}** para encender la máquina.",
  },
  press: {
    en: "Press **{label}**.",
    hi: "**{label}** बटन दबाइए।",
    hinglish: "**{label}** button dabaiye.",
    es: "Pulse **{label}**.",
  },
  start: {
    en: "Press **{label}** to start.",
    hi: "शुरू करने के लिए **{label}** बटन दबाइए।",
    hinglish: "Shuru karne ke liye **{label}** button dabaiye.",
    es: "Pulse **{label}** para empezar.",
  },
  hold: {
    en: "Press and hold **{label}** for {s} seconds.",
    hi: "**{label}** को {s} सेकंड तक दबाकर रखिए।",
    hinglish: "**{label}** ko {s} second tak dabaye rakhiye.",
    es: "Mantenga pulsado **{label}** durante {s} segundos.",
  },
  holdUnknown: {
    en: "Press and hold **{label}**. (The owner has not set how long.)",
    hi: "**{label}** को दबाकर रखिए। (मालिक ने समय तय नहीं किया है।)",
    hinglish: "**{label}** ko dabaye rakhiye. (Owner ne time set nahi kiya hai.)",
    es: "Mantenga pulsado **{label}**. (El propietario no indicó cuánto tiempo.)",
  },
  turn: {
    en: "Turn the **{label}** dial to **{target}**.",
    hi: "**{label}** डायल को **{target}** पर घुमाइए।",
    hinglish: "**{label}** dial ko **{target}** par ghumaiye.",
    es: "Gire el selector **{label}** hasta **{target}**.",
  },
  repeatOne: {
    en: "Press **{label}** once. The display changes from {from} to **{target}**.",
    hi: "**{label}** को एक बार दबाइए। डिस्प्ले {from} से **{target}** हो जाएगा।",
    hinglish: "**{label}** ko ek baar dabaiye. Display {from} se **{target}** ho jayega.",
    es: "Pulse **{label}** una vez. La pantalla pasa de {from} a **{target}**.",
  },
  repeatN: {
    en: "Press **{label}** {n} times. The display changes from {from} to **{target}**.",
    hi: "**{label}** को {n} बार दबाइए। डिस्प्ले {from} से **{target}** हो जाएगा।",
    hinglish: "**{label}** ko {n} baar dabaiye. Display {from} se **{target}** ho jayega.",
    es: "Pulse **{label}** {n} veces. La pantalla pasa de {from} a **{target}**.",
  },
  repeatUntil: {
    en: "Press **{label}** until the display shows **{target}**.",
    hi: "**{label}** को तब तक दबाइए जब तक डिस्प्ले पर **{target}** न दिखे।",
    hinglish: "**{label}** ko tab tak dabaiye jab tak display par **{target}** na dikhe.",
    es: "Pulse **{label}** hasta que la pantalla muestre **{target}**.",
  },
  repeatUntilPair: {
    en: "Press **{label}** (or **{pair}** if it's below) until the display shows **{target}**.",
    hi: "डिस्प्ले पर **{target}** आने तक **{label}** दबाइए (कम हो तो **{pair}**)।",
    hinglish: "Display par **{target}** aane tak **{label}** dabaiye (kam ho toh **{pair}**).",
    es: "Pulse **{label}** (o **{pair}** si está por debajo) hasta que la pantalla muestre **{target}**.",
  },
  alreadySet: {
    en: "Check the display shows **{target}**. It is already the default, so no need to press **{label}**.",
    hi: "देखिए कि डिस्प्ले पर **{target}** दिख रहा है। यह पहले से सेट है, **{label}** दबाने की ज़रूरत नहीं।",
    hinglish: "Check kijiye ki display par **{target}** dikh raha hai. Yeh pehle se set hai, **{label}** dabane ki zarurat nahi.",
    es: "Compruebe que la pantalla muestra **{target}**. Ya viene así, no hace falta pulsar **{label}**.",
  },
  check: {
    en: "Check the display shows **{target}**.",
    hi: "देखिए कि डिस्प्ले पर **{target}** दिख रहा है।",
    hinglish: "Check kijiye ki display par **{target}** dikh raha hai.",
    es: "Compruebe que la pantalla muestra **{target}**.",
  },
} satisfies Record<string, T>;

export type TemplateKey = keyof typeof TPL;
export function tpl(key: TemplateKey, lang: Lang, v: Record<string, string | number>) {
  return fill(TPL[key][lang] ?? TPL[key].en, v);
}

// ---- UI strings ---------------------------------------------------------

const UI = {
  ask: { en: "What would you like to do?", hi: "आप क्या करना चाहते हैं?", hinglish: "Aap kya karna chahte hain?", es: "¿Qué le gustaría hacer?" },
  placeholder: { en: "e.g. quick wash", hi: "जैसे: कपड़े जल्दी धोने हैं", hinglish: "jaise: jaldi kapde dhone hain", es: "p. ej. lavado rápido de camisetas" },
  go: { en: "Show me", hi: "दिखाइए", hinglish: "Dikhaiye", es: "Muéstrame" },
  common: { en: "Common tasks", hi: "आम काम", hinglish: "Common kaam", es: "Tareas comunes" },
  step: { en: "Step {n} of {t}", hi: "चरण {n} / {t}", hinglish: "Step {n} of {t}", es: "Paso {n} de {t}" },
  next: { en: "Next", hi: "आगे", hinglish: "Aage", es: "Siguiente" },
  back: { en: "Back", hi: "पीछे", hinglish: "Peeche", es: "Atrás" },
  done: { en: "Done", hi: "हो गया", hinglish: "Ho gaya", es: "Listo" },
  readAloud: { en: "Read aloud", hi: "सुनिए", hinglish: "Suniye", es: "Leer en voz alta" },
  stop: { en: "Stop", hi: "रोकें", hinglish: "Rokiye", es: "Parar" },
  startOver: { en: "Start over", hi: "फिर से शुरू", hinglish: "Phir se shuru", es: "Empezar de nuevo" },
  allSet: { en: "You're all set.", hi: "बस, हो गया।", hinglish: "Bas, ho gaya!", es: "¡Todo listo!" },
  allSetSub: {
    en: "That was the last step. If the display is counting down, the machine has started.",
    hi: "यह आख़िरी चरण था। अगर डिस्प्ले पर समय घट रहा है, तो मशीन चालू हो गई है।",
    hinglish: "Yeh aakhri step tha. Agar display par time kam ho raha hai, toh machine chalu ho gayi hai.",
    es: "Ese era el último paso. Si la pantalla muestra una cuenta atrás, la máquina ya está en marcha.",
  },
  listening: { en: "Listening…", hi: "सुन रहे हैं…", hinglish: "Sun rahe hain…", es: "Escuchando…" },
  speak: { en: "Speak", hi: "बोलिए", hinglish: "Boliye", es: "Hablar" },
  thinking: { en: "Preparing your instructions…", hi: "निर्देश तैयार हो रहे हैं…", hinglish: "Instructions taiyaar ho rahe hain…", es: "Preparando las instrucciones…" },
  startTimer: { en: "Start {s}-second timer", hi: "{s} सेकंड का टाइमर", hinglish: "{s} second ka timer", es: "Temporizador de {s} s" },
  holding: { en: "Keep holding…", hi: "दबाए रखिए…", hinglish: "Dabaye rakhiye…", es: "Siga pulsando…" },
  release: { en: "Release now", hi: "अब छोड़िए", hinglish: "Ab chhodiye", es: "Suelte ahora" },
  tapCount: { en: "Tap a dot each time you press", hi: "हर बार दबाने पर एक बिंदु छुएँ", hinglish: "Har press par ek dot tap kijiye", es: "Toque un punto cada vez que pulse" },
  report: { en: "Something wrong?", hi: "कुछ गलत है?", hinglish: "Kuch galat hai?", es: "¿Algo no cuadra?" },
  reported: { en: "Thanks. The owner will see this report.", hi: "धन्यवाद। मालिक यह रिपोर्ट देखेंगे।", hinglish: "Thanks! Owner yeh report dekhenge.", es: "Gracias. El propietario verá este aviso." },
  ownerVerified: { en: "Owner-verified steps", hi: "मालिक द्वारा जाँचे गए चरण", hinglish: "Owner-verified steps", es: "Pasos verificados por el propietario" },
  aiChecked: { en: "AI plan · checked against this machine", hi: "AI योजना · इस मशीन से जाँची गई", hinglish: "AI plan · is machine se check kiya gaya", es: "Plan de IA · comprobado con esta máquina" },
  offlineBadge: { en: "Offline demo · saved answer", hi: "ऑफ़लाइन डेमो · सहेजा जवाब", hinglish: "Offline demo · saved answer", es: "Demo sin conexión · respuesta guardada" },
  yesPlease: { en: "Yes, show me", hi: "हाँ, दिखाइए", hinglish: "Haan, dikhaiye", es: "Sí, muéstrame" },
  restrictedMsg: {
    en: "The owner has switched off {value} on this machine.",
    hi: "मालिक ने इस मशीन पर {value} बंद कर रखा है।",
    hinglish: "Owner ne is machine par {value} band kar rakha hai.",
    es: "El propietario ha desactivado {value} en esta máquina.",
  },
  cantPlan: {
    en: "I couldn't build reliable steps for that on this machine.",
    hi: "इस मशीन पर इसके लिए भरोसेमंद चरण नहीं बन पाए।",
    hinglish: "Is machine par iske liye reliable steps nahi ban paaye.",
    es: "No pude preparar pasos fiables para eso en esta máquina.",
  },
  unsafe: {
    en: "For safety, I can't give steps for this. Please contact the owner or a qualified professional.",
    hi: "सुरक्षा के कारण मैं इसके चरण नहीं दे सकता। कृपया मालिक या किसी योग्य विशेषज्ञ से संपर्क करें।",
    hinglish: "Safety ke liye main iske steps nahi de sakta. Please owner ya kisi qualified professional se baat kijiye.",
    es: "Por seguridad, no puedo dar pasos para esto. Contacte con el propietario o con un profesional cualificado.",
  },
  nowShows: { en: "Display shows now:", hi: "डिस्प्ले पर अभी:", hinglish: "Display par abhi:", es: "La pantalla muestra ahora:" },
  nowShowsHint: { en: "Tell me what you see and I'll count the presses.", hi: "जो दिख रहा है बताइए, मैं गिनती बता दूँगा।", hinglish: "Jo dikh raha hai bataiye, main presses gin dunga.", es: "Dígame qué ve y contaré las pulsaciones." },
  scan: { en: "Point camera at it", hi: "कैमरा दिखाइए", hinglish: "Camera dikhaiye", es: "Apunte la cámara" },
  pickTask: { en: "I can help with these tasks on this machine:", hi: "इस मशीन पर मैं इनमें मदद कर सकता हूँ:", hinglish: "Is machine par main inme help kar sakta hoon:", es: "Puedo ayudar con estas tareas en esta máquina:" },
  reportPrompt: { en: "Sounds like a problem with the machine. Tell the owner?", hi: "लगता है मशीन में दिक्कत है। मालिक को बताएँ?", hinglish: "Lagta hai machine mein problem hai. Owner ko batayein?", es: "Parece un problema con la máquina. ¿Avisar al propietario?" },
  tryAgain: { en: "Try again", hi: "फिर कोशिश करें", hinglish: "Phir try kijiye", es: "Reintentar" },
} satisfies Record<string, T>;

export type UIKey = keyof typeof UI;
export function ui(key: UIKey, lang: Lang, v: Record<string, string | number> = {}) {
  return fill(UI[key][lang] ?? UI[key].en, v);
}

export const LANG_NAMES: Record<Lang, string> = {
  en: "English",
  hi: "हिन्दी",
  hinglish: "Hinglish",
  es: "Español",
};

/** BCP-47 tags for speech in/out. Hinglish reads best with an Indian English voice. */
export const SPEECH_TAG: Record<Lang, string> = {
  en: "en-US",
  hi: "hi-IN",
  hinglish: "en-IN",
  es: "es-ES",
};

/** Cheap local guess so the UI can switch language before the AI answers. */
export function guessLang(text: string): Lang {
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  const t = ` ${text.toLowerCase()} `;
  if (/[¿¡ñáéíóú]/.test(t) || /\b(lavar|lavado|ropa|quiero|cómo|como|por favor|delicad)/.test(t)) return "es";
  if (/\b(hai|hain|mujhe|kapde|karna|kaise|dhone|dhona|jaldi|chahiye|kya|nahi|karo|kijiye|mein|ko)\b/.test(t)) return "hinglish";
  return "en";
}

export const stripMarks = (s: string) => s.replace(/\*\*/g, "");
