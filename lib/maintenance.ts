// Turns a guest complaint into a structured maintenance ticket.
// Rules run locally (no API key needed); AI refines the summary when available.
import type { Ticket } from "./types";

const RULES: Array<{ re: RegExp; category: string; severity: Ticket["severity"]; outOfService?: boolean }> = [
  { re: /smoke|burn|spark|fire|shock|dhuaan|धुआ|जल|current lag|humo|chispa/i, category: "Electrical / burning smell", severity: "high", outOfService: true },
  { re: /leak|water on (the )?floor|flood|paani|पानी|gotea|fuga/i, category: "Water leak", severity: "high", outOfService: true },
  { re: /noise|noisy|loud|bang|rattl|grind|squeal|vibrat|shak|awaaz|aawaz|आवाज़|आवाज|ruido/i, category: "Noise or vibration", severity: "medium" },
  { re: /won'?t start|not start|doesn'?t start|dead|no power|nahi chal|नहीं चल|chalu nahi|no enciende|not working|kharab|खराब/i, category: "Won't start / not working", severity: "medium" },
  { re: /door|lid|lock|darwaza|दरवाज|puerta/i, category: "Door or lock", severity: "medium" },
  { re: /smell|odou?r|stink|badbu|बदबू|olor/i, category: "Smell", severity: "low" },
  { re: /error|code|blink|flash|e\d{1,2}\b|light/i, category: "Error code or warning light", severity: "medium" },
  { re: /remote|battery|batteries|button.*(stuck|broken)|cell/i, category: "Remote or buttons", severity: "low" },
  { re: /not cool|warm air|garam hawa|गरम हवा|no enfría|not cold/i, category: "Not cooling", severity: "medium" },
];

export function structureByRules(text: string): Pick<Ticket, "summary" | "category" | "severity" | "needsReview" | "suggestOutOfService" | "structuredBy"> {
  const hit = RULES.find((r) => r.re.test(text));
  const clean = text.replace(/\s+/g, " ").trim();
  const summary = clean.length > 80 ? `${clean.slice(0, 77)}…` : clean;
  return {
    summary: summary || "Guest report",
    category: hit?.category ?? "Other",
    severity: hit?.severity ?? "low",
    needsReview: true,
    suggestOutOfService: Boolean(hit?.outOfService),
    structuredBy: "rules",
  };
}
