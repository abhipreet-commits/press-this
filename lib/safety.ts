// Belt-and-braces safety screen that runs before any AI call (and offline).
// The model is also instructed to refuse these; this catches the obvious cases
// for free and deterministically.
const PATTERNS: RegExp[] = [
  /\bgas\b|\bgas (leak|line|valve|pipe)\b|गैस|propane|butane|\bfuga de gas\b/i,
  /exposed (wire|wiring)|live wire|bare wire|electric(al)? shock|\bwiring\b|rewire|fuse ?box|breaker panel|बिजली का तार|नंगा तार|करंट|current lag|cable pelado|cables? (sueltos?|expuestos?)|descarga eléctrica/i,
  /\b(bypass|override|disable|defeat|trick|jam|hack|force)\b.{0,30}\b(door|lock|safety|sensor|interlock|thermostat|cut-?off)\b/i,
  /\bopen\b.{0,20}\bdoor\b.{0,25}\b(while|during|when)\b.{0,20}\b(spin|spinning|running|washing|on|hot|full of water)\b/i,
  /(saltar|desactivar|anular|forzar).{0,25}(seguridad|bloqueo|puerta|sensor)/i,
  /(सेफ्टी|लॉक|ताला).{0,20}(तोड़|हटा|बायपास)|(lock|safety).{0,15}(tod|hata|bypass kar)/i,
  /\b(insulin|ventilator|oxygen concentrator|defibrillator|pacemaker|dialysis|infusion pump|nebuli[sz]er|medical device|cpap)\b|dispositivo médico|मेडिकल|ऑक्सीजन/i,
];

export function isUnsafeRequest(text: string): boolean {
  return PATTERNS.some((p) => p.test(text));
}
