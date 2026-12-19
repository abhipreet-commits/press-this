import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { decodePng } from "./png";

const require = createRequire(import.meta.url);
export type CV = any;

let cvPromise: Promise<CV> | null = null;
export function loadCV(): Promise<CV> {
  cvPromise ??= (async () => {
    let cv = require("@techstark/opencv-js");
    if (cv instanceof Promise) cv = await cv;
    else if (!cv.Mat) await new Promise((r) => (cv.onRuntimeInitialized = r));
    return cv;
  })();
  return cvPromise;
}

export const PTCV = require(path.join(process.cwd(), "public/cv/ptcv.js"));

export function loadGray(cv: CV, file: string, scaleTo?: number) {
  const { width, height, rgba } = decodePng(readFileSync(path.join(process.cwd(), file)));
  let g = PTCV.grayFromRGBA(cv, rgba, width, height);
  if (scaleTo) {
    const k = scaleTo / Math.max(width, height);
    const s = new cv.Mat();
    cv.resize(g, s, new cv.Size(Math.round(width * k), Math.round(height * k)), 0, 0, cv.INTER_AREA);
    g.delete();
    g = s;
  }
  return g;
}
