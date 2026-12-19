"use client";
// Renders the machine photo with the guidance overlay. Everything is positioned
// in percentages of a container that has exactly the image's aspect ratio, so
// there is no letterboxing and highlights stay locked to the controls at any
// size, zoom or orientation.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Box, GuideStep } from "@/lib/types";

const pct = (v: number) => `${(v * 100).toFixed(3)}%`;

function centerStyle(b: Box, minPx: number, pad = 0.012): CSSProperties {
  return {
    left: pct(b.x + b.w / 2),
    top: pct(b.y + b.h / 2),
    width: `max(${pct(b.w + pad * 2)}, ${minPx}px)`,
    height: `max(${pct(b.h + pad * 2)}, ${minPx}px)`,
  };
}

export function PanelView({
  src, width, height, step, index, alt, children, dim = true, zoom = true,
}: {
  src: string;
  width: number;
  height: number;
  step?: GuideStep | null;
  index?: number;
  alt: string;
  children?: ReactNode;
  dim?: boolean;
  /** On narrow screens, zoom smoothly to the current control. */
  zoom?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVw(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const b = step?.box;
  // Zoom so the control (plus its watch area) fills a comfortable share of the view.
  let z = 1, L = 0, T = 0;
  if (zoom && b && vw > 0 && vw < 720) {
    const area = step?.watchBox && (step.action === "repeat" || step.action === "check") ? union(b, step.watchBox) : b;
    z = Math.min(2.2, Math.max(1, 0.36 / Math.max(area.w, (area.h * height) / width)));
    const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
    L = clamp(cx - 0.5 / z, 0, 1 - 1 / z);
    T = clamp(cy - 0.5 / z, 0, 1 - 1 / z);
  }
  const minPx = 46 / z;
  const round = step && (step.action === "turn" || step.role);
  const showWatch = step?.watchBox && step.watchBox !== step.box && (step.action === "repeat" || step.action === "check");

  return (
    <div className="panel" ref={ref} style={{ aspectRatio: `${width} / ${height}` }}>
      <div className="panel-inner" style={{ transform: `scale(${z}) translate(${-L * 100}%, ${-T * 100}%)`, ["--z" as string]: z }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={width} height={height} draggable={false} />
      {b && dim && (
        <div className="spot" style={{ ...centerStyle(b, minPx), transform: "translate(-50%, -50%)", borderRadius: round ? 999 : 14 }} />
      )}
      {step && showWatch && step.watchBox && (
        <div className="watch" style={{ left: pct(step.watchBox.x), top: pct(step.watchBox.y), width: pct(step.watchBox.w), height: pct(step.watchBox.h) }}>
          <span className="watch-tag">{step.target}</span>
        </div>
      )}
      {step?.action === "turn" && step.targetPoint && b && <TurnOverlay box={b} target={step.targetPoint} width={width} height={height} />}
      {b && (
        <div className={`ring${round ? " round" : ""}`} style={centerStyle(b, minPx)} aria-hidden="true">
          {(step.action === "press" || step.action === "repeat") && <span className="ring-tap" />}
          {typeof index === "number" && <span className="ring-num">{index + 1}</span>}
          {step.action === "repeat" && step.count ? <span className="ring-count">×{step.count}</span> : null}
          {step.action === "hold" && step.holdSeconds ? <span className="ring-count">{step.holdSeconds}s</span> : null}
        </div>
      )}
      {children}
      </div>
    </div>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
function union(a: Box, c: Box): Box {
  const x = Math.min(a.x, c.x), y = Math.min(a.y, c.y);
  return { x, y, w: Math.max(a.x + a.w, c.x + c.w) - x, h: Math.max(a.y + a.h, c.y + c.h) - y };
}

function TurnOverlay({ box, target, width, height }: { box: Box; target: { x: number; y: number }; width: number; height: number }) {
  const cx = (box.x + box.w / 2) * width;
  const cy = (box.y + box.h / 2) * height;
  const tx = target.x * width;
  const ty = target.y * height;
  const angle = (Math.atan2(tx - cx, -(ty - cy)) * 180) / Math.PI;
  const len = Math.hypot(tx - cx, ty - cy);
  const head = 22;
  return (
    <svg className="overlay-svg" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <g className="pointer" style={{ transform: `rotate(${angle}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
        <line className="turn-arrow" x1={cx} y1={cy} x2={cx} y2={cy - len + head} />
        <path className="turn-arrow" d={`M${cx - head * 0.8} ${cy - len + head * 1.6} L${cx} ${cy - len + head * 0.6} L${cx + head * 0.8} ${cy - len + head * 1.6}`} />
      </g>
      <circle className="turn-pulse" cx={tx} cy={ty} r="16" />
      <circle className="turn-target" cx={tx} cy={ty} r="12" />
    </svg>
  );
}

/** Magnified view of a small control, cropped from the same image. */
export function Magnifier({ src, width, height, box, size = 112 }: { src: string; width: number; height: number; box: Box; size?: number }) {
  const S = Math.max(box.w * width, box.h * height) * 2.1;
  const k = size / S;
  const rx = (box.x + box.w / 2) * width - S / 2;
  const ry = (box.y + box.h / 2) * height - S / 2;
  return (
    <div>
      <div
        className="zoom"
        role="img"
        aria-label="Close-up of the control"
        style={{ width: size, height: size, backgroundImage: `url("${src}")`, backgroundSize: `${width * k}px ${height * k}px`, backgroundPosition: `${-rx * k}px ${-ry * k}px` }}
      />
      <div className="zoom-label">Close-up</div>
    </div>
  );
}
