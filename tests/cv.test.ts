// Computer-vision tests on SYNTHETIC images with known ground truth.
// (Real-camera behaviour is tested by hand; see docs/TESTING.md.)
import { describe, expect, it, beforeAll } from "vitest";
import cases from "./fixtures/cases.json";
import geo from "@/lib/fixture-geometry.json";
import { loadCV, loadGray, PTCV, type CV } from "./helpers/cv";

let cv: CV;
let ref: any, refFeat: any;
const REF_W = geo.width, REF_H = geo.height;

beforeAll(async () => {
  cv = await loadCV();
  ref = loadGray(cv, "public/fixture/pt-01.png", 800);
  refFeat = PTCV.features(cv, ref, 1200);
});

/** Ground-truth control centre (photo pixels) vs projected centre from the estimated homography. */
function alignmentError(Hest: number[], Htrue: number[], refScale: number, photoScale: number) {
  let max = 0;
  for (const c of geo.controls) {
    const cx = (c.box.x + c.box.w / 2) * REF_W, cy = (c.box.y + c.box.h / 2) * REF_H;
    const [tx, ty] = PTCV.apply(Htrue, cx, cy);
    const [ex, ey] = PTCV.apply(Hest, cx * refScale, cy * refScale);
    max = Math.max(max, Math.hypot(tx - ex / photoScale, ty - ey / photoScale));
  }
  return max;
}

describe("reference registration (ORB + RANSAC homography)", () => {
  for (const c of cases) {
    it(`${c.name}: ${c.kind === "match" ? "projects controls within 2% of the photo diagonal" : "is rejected"}`, () => {
      const photo = loadGray(cv, `tests/fixtures/${c.name}.png`, 960);
      const photoScale = photo.cols / c.width;
      const refObj = { feats: refFeat, w: ref.cols, h: ref.rows, markerId: geo.marker.id, markerPts: geo.marker.corners.map((v, i) => v * (i % 2 ? ref.rows : ref.cols)) };
      const r = PTCV.register(cv, refObj, photo, 1200);
      if (c.kind === "reject") {
        expect(r.ok).toBe(false);
        return;
      }
      expect(r.ok, `rejected: ${JSON.stringify(r)}`).toBe(true);
      const err = alignmentError(r.H, c.H as number[], ref.cols / REF_W, photoScale);
      const diag = Math.hypot(c.width, c.height);
      console.log(`[cv] ${c.name}: method=${r.method} inliers=${r.inliers}/${r.good ?? "-"} max centre error=${err.toFixed(1)}px (${((err / diag) * 100).toFixed(2)}% of diagonal)${r.featureReason ? ` (features rejected: ${r.featureReason})` : ""}`);
      expect(err / diag).toBeLessThan(0.02);
      photo.delete();
    });
  }

  it("rejects a homography from a different reference (wrong machine)", () => {
    const other = loadGray(cv, "tests/fixtures/unrelated.png", 800);
    const of = PTCV.features(cv, other, 1200);
    const photo = loadGray(cv, "tests/fixtures/straight.png", 960);
    const pf = PTCV.features(cv, photo, 1200);
    const m = PTCV.matchFeatures(cv, of, pf);
    const v = m.H ? PTCV.validate(m.H, other.cols, other.rows, photo.cols, photo.rows, m) : { ok: false };
    expect(v.ok).toBe(false);
    void pf;
  });
});

describe("geometric validation", () => {
  it("rejects mirrored, collapsed and exploded homographies", () => {
    expect(PTCV.validate([-1, 0, 500, 0, 1, 0, 0, 0, 1], 400, 400, 640, 480, null).ok).toBe(false);
    expect(PTCV.validate([0.01, 0, 0, 0, 0.01, 0, 0, 0, 1], 400, 400, 640, 480, null).ok).toBe(false);
    expect(PTCV.validate([40, 0, 0, 0, 40, 0, 0, 0, 1], 400, 400, 640, 480, null).ok).toBe(false);
    expect(PTCV.validate([1, 0, 50, 0, 1, 20, 0, 0, 1], 400, 400, 640, 480, null).ok).toBe(true);
  });
});

describe("ArUco marker registration", () => {
  it("finds the calibrated marker (id 7) and maps the panel through it", () => {
    const photo = loadGray(cv, "tests/fixtures/rotated-25.png");
    const found = PTCV.detectMarkers(cv, photo).find((m: { id: number }) => m.id === geo.marker.id);
    expect(found).toBeTruthy();
    const refPts = geo.marker.corners.map((v, i) => v * (i % 2 ? REF_H : REF_W));
    const H = PTCV.homography4(cv, refPts, found.corners);
    const c = cases.find((x) => x.name === "rotated-25")!;
    const err = alignmentError(H, c.H as number[], 1, 1);
    console.log(`[cv] marker-only registration error: ${err.toFixed(1)}px`);
    // Marker corners are far from some controls, so allow more error than full-panel matching.
    expect(err / Math.hypot(c.width, c.height)).toBeLessThan(0.03);
  });
});

describe("physical control detection (contours)", () => {
  it("finds every button on the fixture as a shape, not as text", () => {
    const g = loadGray(cv, "public/fixture/pt-01.png", 800);
    const found = PTCV.detectButtons(cv, g);
    const misses = geo.controls.filter((c) => !found.some((b: { x: number; y: number; w: number; h: number }) => PTCV.iou(b, c.box) > 0.55));
    console.log(`[cv] detected ${found.length} candidates; missed: ${misses.map((m) => m.id).join(", ") || "none"}`);
    expect(misses).toEqual([]);
  });

  it("scores image quality: blur and darkness are flagged", () => {
    const sharp = PTCV.quality(cv, loadGray(cv, "tests/fixtures/straight.png", 640));
    const blurred = PTCV.quality(cv, loadGray(cv, "tests/fixtures/blurred.png", 640));
    const dim = PTCV.quality(cv, loadGray(cv, "tests/fixtures/dim.png", 640));
    expect(blurred.sharpness).toBeLessThan(sharp.sharpness);
    expect(dim.brightness).toBeLessThan(sharp.brightness);
    expect(dim.hints).toContain("dark");
  });
});

describe("QR sticker tracking marker", () => {
  it("the precomputed marker drawn on stickers is detected by the tracker", async () => {
    const grids = (await import("@/lib/aruco-4x4.json")).default as Record<string, string[]>;
    const S = 20, img = new cv.Mat(8 * S + 80, 8 * S + 80, cv.CV_8UC1, new cv.Scalar(255));
    grids["11"].forEach((row, y) => [...row].forEach((b, x) => {
      if (b === "0") cv.rectangle(img, new cv.Point(40 + (x + 1) * S, 40 + (y + 1) * S), new cv.Point(40 + (x + 2) * S - 1, 40 + (y + 2) * S - 1), new cv.Scalar(0), -1);
    }));
    expect(PTCV.detectMarkers(cv, img).map((m: { id: number }) => m.id)).toContain(11);
  });
});
