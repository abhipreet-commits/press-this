"use client";
// OCR (Tesseract, WASM) for control labels and display readings. Worker and core
// are self-hosted under /ocr; the English model downloads once from the
// Tesseract CDN and is cached by the browser.
import type { Worker as TWorker } from "tesseract.js";

export interface Word { text: string; conf: number; box: { x: number; y: number; w: number; h: number } }

let workerP: Promise<TWorker> | null = null;
async function getWorker(): Promise<TWorker> {
  workerP ??= (async () => {
    const { createWorker } = await import("tesseract.js");
    return createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr/core" });
  })();
  return workerP;
}

/** Recognise words in an image (canvas or data URL). Boxes are normalised 0..1. */
export async function ocrWords(image: HTMLCanvasElement | string, width: number, height: number, whitelist?: string): Promise<Word[]> {
  const w = await getWorker();
  await w.setParameters({ tessedit_char_whitelist: whitelist ?? "", tessedit_pageseg_mode: "11" as never });
  const { data } = await w.recognize(image, {}, { blocks: true });
  const words: Word[] = [];
  type B = { paragraphs?: Array<{ lines?: Array<{ words?: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }> }> }> };
  for (const b of ((data as unknown as { blocks?: B[] }).blocks ?? []))
    for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) for (const wd of l.words ?? []) {
      const t = wd.text.trim();
      if (!t) continue;
      words.push({ text: t, conf: wd.confidence, box: { x: wd.bbox.x0 / width, y: wd.bbox.y0 / height, w: (wd.bbox.x1 - wd.bbox.x0) / width, h: (wd.bbox.y1 - wd.bbox.y0) / height } });
    }
  return words;
}

/** Reads one label per crop (single-line mode). Returns text + confidence per crop. */
export async function ocrCrops(crops: Array<{ w: number; h: number; data: Uint8Array } | null>, onProgress?: (i: number) => void): Promise<Array<{ text: string; conf: number }>> {
  const w = await getWorker();
  await w.setParameters({ tessedit_pageseg_mode: "7" as never, tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-/° " });
  const out: Array<{ text: string; conf: number }> = [];
  const canvas = document.createElement("canvas");
  for (let i = 0; i < crops.length; i++) {
    const c = crops[i];
    onProgress?.(i);
    if (!c) { out.push({ text: "", conf: 0 }); continue; }
    canvas.width = c.w;
    canvas.height = c.h;
    const img = new ImageData(c.w, c.h);
    for (let p = 0; p < c.data.length; p++) { img.data[p * 4] = img.data[p * 4 + 1] = img.data[p * 4 + 2] = c.data[p]; img.data[p * 4 + 3] = 255; }
    canvas.getContext("2d")!.putImageData(img, 0, 0);
    const { data } = await w.recognize(canvas);
    out.push({ text: data.text.trim(), conf: data.confidence });
  }
  return out;
}
