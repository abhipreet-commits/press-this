"use client";
// Main-thread wrapper around the OpenCV Web Worker. One worker per page.
type Msg = { type: string; [k: string]: unknown };

export interface Pose { ok: boolean; Hn: number[] | null; method?: "features" | "marker" | "flow"; inliers?: number; reason?: string; ms?: number; quality?: Quality }
export interface Quality { sharpness: number; brightness: number; contrast: number; glare: number; hints: string[] }
export interface Analysis { quality: Quality; buttons: Array<{ x: number; y: number; w: number; h: number; round: boolean }>; crops: Array<{ w: number; h: number; data: Uint8Array } | null>; markers: Array<{ id: number; corners: number[] }>; ms: number }

export class CVClient {
  private w: Worker;
  private waiters = new Map<string, Array<(m: Msg) => void>>();
  onError?: (msg: string) => void;

  constructor() {
    this.w = new Worker("/cv/worker.js");
    this.w.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === "error") this.onError?.(String(m.message));
      const q = this.waiters.get(m.type);
      const f = q?.shift();
      if (f) f(m);
    };
  }
  private call<T>(msg: Msg & { rgba?: Uint8ClampedArray }, reply: string): Promise<T> {
    return new Promise((resolve) => {
      const q = this.waiters.get(reply) ?? [];
      q.push((m) => resolve(m as unknown as T));
      this.waiters.set(reply, q);
      this.w.postMessage(msg, msg.rgba ? [msg.rgba.buffer] : []);
    });
  }
  init() { return this.call<{ ms: number }>({ type: "init" }, "ready"); }
  reference(img: ImageData, marker?: { id: number; corners: number[] }) {
    return this.call<{ features: number; ms: number }>({ type: "reference", rgba: img.data, w: img.width, h: img.height, marker }, "refReady");
  }
  frame(img: ImageData, seq: number) { return this.call<Pose & { seq: number }>({ type: "frame", rgba: img.data, w: img.width, h: img.height, seq }, "pose"); }
  still(img: ImageData) { return this.call<Pose>({ type: "still", rgba: img.data, w: img.width, h: img.height }, "stillPose"); }
  analyze(img: ImageData) { return this.call<Analysis>({ type: "analyze", rgba: img.data, w: img.width, h: img.height }, "analysis"); }
  terminate() { this.w.terminate(); }
}

/** Draws any image source into an ImageData no larger than maxEdge. */
export function toImageData(src: CanvasImageSource, w: number, h: number, maxEdge: number, canvas?: HTMLCanvasElement): ImageData {
  const k = Math.min(1, maxEdge / Math.max(w, h));
  const c = canvas ?? document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}

export async function loadImageData(url: string, maxEdge: number): Promise<ImageData> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  return toImageData(img, img.naturalWidth || img.width, img.naturalHeight || img.height, maxEdge);
}

export const QUALITY_HINT: Record<string, string> = {
  dark: "Too dark. Turn on a light or move closer to a window.",
  glare: "Glare on the panel. Tilt your phone slightly.",
  blur: "Hold your phone steady.",
  flat: "Move closer to the control panel.",
};
