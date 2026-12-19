"use client";
// Landing-page demo: real recipes compiled by the real engine, played on the real panel.
import { useEffect, useMemo, useState } from "react";
import { compilePlan } from "@/lib/engine";
import { LANG_NAMES } from "@/lib/i18n";
import type { Lang, PublicMachine } from "@/lib/types";
import { PanelView } from "./PanelView";

const SCENES: Array<{ ask: string; lang: Lang; recipe: string }> = [
  { ask: "Mujhe jaldi kapde dhone hain", lang: "hinglish", recipe: "quick" },
  { ask: "मुझे कपड़े 40 डिग्री पर धोने हैं", lang: "hi", recipe: "40" },
  { ask: "Start it in 3 hours", lang: "en", recipe: "delay3" },
  { ask: "Quiero lavar ropa delicada", lang: "es", recipe: "delicates" },
];

export default function HeroDemo({ machine }: { machine: PublicMachine }) {
  const [scene, setScene] = useState(0);
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(true);

  const steps = useMemo(() => {
    const s = SCENES[scene];
    const r = machine.recipes.find((x) => x.id === s.recipe)!;
    const c = compilePlan(machine, r.steps, s.lang);
    return c.ok ? c.steps : [];
  }, [scene, machine]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setAuto(false);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => {
      if (step < steps.length - 1) setStep(step + 1);
      else {
        setScene((scene + 1) % SCENES.length);
        setStep(0);
      }
    }, step === steps.length - 1 ? 3200 : 2300);
    return () => clearTimeout(t);
  }, [auto, step, steps.length, scene]);

  const cur = steps[step];
  const s = SCENES[scene];
  const parts = cur?.text.split(/\*\*(.+?)\*\*/g) ?? [];

  return (
    <div className="hero-demo">
      <div className="ask-bubble"><span className="lang">{LANG_NAMES[s.lang]}</span>“{s.ask}”</div>
      <PanelView src={machine.image.src} width={machine.image.width} height={machine.image.height} alt="Illustrated washing machine control panel" step={cur} index={step} />
      <div className="card hero-step" aria-live="polite">
        <span className="num">{step + 1}</span>
        <p>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <span key={i}>{p}</span>))}</p>
      </div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="chips" role="group" aria-label="Example requests">
          {SCENES.map((x, i) => (
            <button key={i} className="chip" aria-pressed={i === scene} onClick={() => { setScene(i); setStep(0); setAuto(false); }} style={{ minHeight: 44, fontSize: 15 }}>
              {LANG_NAMES[x.lang]}
            </button>
          ))}
        </div>
        <button className="btn btn-sm" onClick={() => { setAuto(false); setStep((step + 1) % Math.max(steps.length, 1)); }}>Next step</button>
      </div>
    </div>
  );
}
