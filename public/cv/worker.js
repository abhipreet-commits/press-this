/* Press This CV worker: registration + tracking off the main thread.
 * Protocol (all coordinates the worker returns are NORMALISED 0..1):
 *   init                         -> ready { ms }
 *   reference { rgba,w,h,marker }-> refReady { features, ms }
 *   frame { rgba,w,h,seq }       -> pose { seq, ok, Hn, method, inliers, ms, reason, quality? }
 *   still { rgba,w,h }           -> stillPose { ok, Hn, method, inliers, reason, quality }
 *   analyze { rgba,w,h }         -> analysis { quality, buttons, markers, ms }
 * Hn maps reference (0..1) to frame (0..1).
 */
/* global cv, PTCV */
self.importScripts("/cv/opencv.js", "/cv/ptcv.js");

const REF_EDGE = 800;
let ready = false;
let ref = null; // { feats, w, h, markerId, markerPts }
let track = null; // { prev: Mat, refPts: [], framePts: [], sinceMatch, H }
let frameNo = 0;

function whenReady() {
  return new Promise((resolve) => {
    if (typeof cv !== "undefined" && cv.Mat) return resolve();
    if (typeof cv !== "undefined" && typeof cv.then === "function") return cv.then((m) => { self.cv = m; resolve(); });
    cv.onRuntimeInitialized = () => resolve();
  });
}

function grayOf(d) {
  return PTCV.grayFromRGBA(cv, d.rgba, d.w, d.h);
}

function resetTrack() {
  if (track && track.prev && !track.prev.isDeleted()) track.prev.delete();
  track = null;
}

/** Full registration (shared with the test-suite): ORB features first, ArUco marker as fallback. */
function register(gray, w, h, quick) {
  return PTCV.register(cv, ref, gray, quick ? 800 : 1200);
}

/** Cheap frame-to-frame tracking with pyramidal Lucas-Kanade optical flow. */
function flow(gray, w, h) {
  const n = track.framePts.length / 2;
  if (n < 12) return null;
  const p0 = cv.matFromArray(n, 1, cv.CV_32FC2, track.framePts);
  const p1 = new cv.Mat(), st = new cv.Mat(), err = new cv.Mat();
  cv.calcOpticalFlowPyrLK(track.prev, gray, p0, p1, st, err, new cv.Size(21, 21), 3);
  const src = [], dst = [];
  for (let i = 0; i < n; i++) {
    if (st.data[i] === 1 && err.data32F[i] < 18) {
      src.push(track.refPts[i * 2], track.refPts[i * 2 + 1]);
      dst.push(p1.data32F[i * 2], p1.data32F[i * 2 + 1]);
    }
  }
  p0.delete(); p1.delete(); st.delete(); err.delete();
  if (src.length / 2 < 12) return null;
  const r = PTCV.homographyFromPoints(cv, src, dst, 3);
  if (!r.H || r.inliers < 12) return null;
  const v = PTCV.validate(r.H, ref.w, ref.h, w, h, null);
  if (!v.ok) return null;
  const keepSrc = [], keepDst = [];
  r.keep.forEach((k, i) => { if (k) { keepSrc.push(src[i * 2], src[i * 2 + 1]); keepDst.push(dst[i * 2], dst[i * 2 + 1]); } });
  return { H: r.H, inliers: r.inliers, pairs: { src: keepSrc, dst: keepDst } };
}

self.onmessage = async (e) => {
  const d = e.data;
  const t0 = performance.now();
  try {
    if (!ready) { await whenReady(); ready = true; }
    if (d.type === "init") return postMessage({ type: "ready", ms: Math.round(performance.now() - t0) });

    if (d.type === "reference") {
      resetTrack();
      if (ref) PTCV.freeFeatures(ref.feats);
      let g = grayOf(d);
      const k = Math.min(1, REF_EDGE / Math.max(d.w, d.h));
      if (k < 1) {
        const s = new cv.Mat();
        cv.resize(g, s, new cv.Size(Math.round(d.w * k), Math.round(d.h * k)), 0, 0, cv.INTER_AREA);
        g.delete(); g = s;
      }
      const feats = PTCV.features(cv, g, 1200);
      ref = { feats: feats, w: g.cols, h: g.rows, markerId: null, markerPts: null };
      if (d.marker) {
        ref.markerId = d.marker.id;
        ref.markerPts = d.marker.corners.map((v, i) => v * (i % 2 ? ref.h : ref.w));
      }
      g.delete();
      return postMessage({ type: "refReady", features: feats.count, ms: Math.round(performance.now() - t0) });
    }

    if (d.type === "analyze") {
      const g = grayOf(d);
      const quality = PTCV.quality(cv, g);
      const buttons = PTCV.detectButtons(cv, g);
      const crops = PTCV.labelCrops(cv, g, buttons);
      const markers = PTCV.detectMarkers(cv, g).map((m) => ({ id: m.id, corners: m.corners.map((v, i) => v / (i % 2 ? d.h : d.w)) }));
      g.delete();
      return postMessage({ type: "analysis", quality, buttons, crops, markers, ms: Math.round(performance.now() - t0) });
    }

    if (!ref) return postMessage({ type: d.type === "still" ? "stillPose" : "pose", seq: d.seq, ok: false, reason: "no_reference" });

    if (d.type === "still") {
      const g = grayOf(d);
      const quality = PTCV.quality(cv, g);
      const r = register(g, d.w, d.h, false);
      g.delete();
      return postMessage({ type: "stillPose", ok: r.ok, Hn: r.ok ? PTCV.normalise(r.H, ref.w, ref.h, d.w, d.h) : null, method: r.method, inliers: r.inliers, reason: r.reason, quality, ms: Math.round(performance.now() - t0) });
    }

    if (d.type === "frame") {
      frameNo++;
      const g = grayOf(d);
      let r = null;
      if (track && track.sinceMatch < 12) {
        r = flow(g, d.w, d.h);
        if (r) r.method = "flow";
      }
      if (!r) {
        const reg = register(g, d.w, d.h, true);
        r = reg.ok ? reg : null;
        if (!r) {
          resetTrack();
          const quality = frameNo % 8 === 0 ? PTCV.quality(cv, g) : undefined;
          g.delete();
          return postMessage({ type: "pose", seq: d.seq, ok: false, reason: reg.reason, quality, ms: Math.round(performance.now() - t0) });
        }
        resetTrack();
        track = { prev: null, refPts: [], framePts: [], sinceMatch: 0 };
      } else track.sinceMatch++;
      if (track.prev && !track.prev.isDeleted()) track.prev.delete();
      track.prev = g;
      if (r.pairs) { track.refPts = r.pairs.src; track.framePts = r.pairs.dst; }
      else { track.refPts = []; track.framePts = []; track.sinceMatch = 99; }
      return postMessage({ type: "pose", seq: d.seq, ok: true, Hn: PTCV.normalise(r.H, ref.w, ref.h, d.w, d.h), method: r.method, inliers: r.inliers, ms: Math.round(performance.now() - t0) });
    }
  } catch (err) {
    postMessage({ type: "error", message: String(err && err.message ? err.message : err) });
  }
};
