/* Press This computer-vision core (OpenCV.js).
 * One implementation, used by the browser Web Worker (importScripts) and by the
 * Node test-suite (require). Every function takes the OpenCV module `cv`.
 *
 * Coordinate convention: pixel coordinates of the (downscaled) image passed in.
 * A homography H (row-major 9 numbers) maps REFERENCE pixels -> FRAME pixels.
 */
(function (root) {
  "use strict";

  /** RGBA bytes -> grayscale Mat (caller deletes). */
  function grayFromRGBA(cv, data, width, height) {
    const rgba = cv.matFromArray(height, width, cv.CV_8UC4, data);
    const gray = new cv.Mat();
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    rgba.delete();
    return gray;
  }

  /** Image quality: sharpness (variance of Laplacian), brightness, glare. */
  function quality(cv, gray) {
    const lap = new cv.Mat();
    cv.Laplacian(gray, lap, cv.CV_64F);
    const mean = new cv.Mat(), std = new cv.Mat();
    cv.meanStdDev(lap, mean, std);
    const sharpness = Math.pow(std.data64F[0], 2);
    lap.delete(); mean.delete(); std.delete();
    const m2 = new cv.Mat(), s2 = new cv.Mat();
    cv.meanStdDev(gray, m2, s2);
    const brightness = m2.data64F[0];
    const contrast = s2.data64F[0];
    m2.delete(); s2.delete();
    const bright = new cv.Mat();
    cv.threshold(gray, bright, 250, 255, cv.THRESH_BINARY);
    const glare = cv.countNonZero(bright) / (gray.rows * gray.cols);
    bright.delete();
    const hints = [];
    if (brightness < 70) hints.push("dark");
    if (glare > 0.25) hints.push("glare");
    if (sharpness < 60) hints.push("blur");
    if (contrast < 18) hints.push("flat");
    return { sharpness: Math.round(sharpness), brightness: Math.round(brightness), contrast: Math.round(contrast), glare: +glare.toFixed(3), hints: hints };
  }

  /** ORB features. Returns { points: Float32Array [x,y,...], desc: Mat, count }. */
  function features(cv, gray, maxFeatures) {
    const orb = new cv.ORB(maxFeatures || 900, 1.2, 8, 31, 0, 2, cv.ORB_HARRIS_SCORE, 31, 16);
    const kp = new cv.KeyPointVector();
    const desc = new cv.Mat();
    const none = new cv.Mat();
    orb.detectAndCompute(gray, none, kp, desc);
    const n = kp.size();
    const points = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const p = kp.get(i).pt;
      points[i * 2] = p.x;
      points[i * 2 + 1] = p.y;
    }
    kp.delete(); none.delete(); orb.delete();
    return { points: points, desc: desc, count: n };
  }

  function freeFeatures(f) {
    if (f && f.desc && !f.desc.isDeleted()) f.desc.delete();
  }

  /**
   * Match reference features to frame features and estimate a homography with RANSAC.
   * Returns { H, inliers, good, method: "features" } or { H: null, reason }.
   */
  function matchFeatures(cv, ref, frame, opts) {
    opts = opts || {};
    if (ref.count < 8 || frame.count < 8) return { H: null, reason: "few_features", good: 0, inliers: 0 };
    const matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
    const knn = new cv.DMatchVectorVector();
    matcher.knnMatch(ref.desc, frame.desc, knn, 2);
    // Reverse best matches for a mutual (cross) check: rejects repetitive-texture ambiguity.
    const back = new cv.DMatchVector();
    matcher.match(frame.desc, ref.desc, back);
    const backBest = new Int32Array(frame.count).fill(-1);
    for (let i = 0; i < back.size(); i++) { const m = back.get(i); backBest[m.queryIdx] = m.trainIdx; }
    back.delete();
    const src = [], dst = [];
    const ratio = opts.ratio || 0.8;
    for (let i = 0; i < knn.size(); i++) {
      const pair = knn.get(i);
      if (pair.size() < 2) continue;
      const a = pair.get(0), b = pair.get(1);
      if (a.distance < ratio * b.distance && a.distance < 72 && backBest[a.trainIdx] === a.queryIdx) {
        src.push(ref.points[a.queryIdx * 2], ref.points[a.queryIdx * 2 + 1]);
        dst.push(frame.points[a.trainIdx * 2], frame.points[a.trainIdx * 2 + 1]);
      }
    }
    knn.delete(); matcher.delete();
    const good = src.length / 2;
    if (good < 10) return { H: null, reason: "few_matches", good: good, inliers: 0, allSrc: src, allDst: dst };
    const s = cv.matFromArray(good, 1, cv.CV_32FC2, src);
    const d = cv.matFromArray(good, 1, cv.CV_32FC2, dst);
    const mask = new cv.Mat();
    const Hm = cv.findHomography(s, d, cv.RANSAC, opts.reproj || 5, mask);
    let inliers = 0;
    const inSrc = [], inDst = [];
    for (let i = 0; i < mask.rows; i++) if (mask.data[i]) {
      inliers++;
      inSrc.push(src[i * 2], src[i * 2 + 1]);
      inDst.push(dst[i * 2], dst[i * 2 + 1]);
    }
    let H = null;
    if (!Hm.empty()) H = Array.from(Hm.data64F);
    s.delete(); d.delete(); mask.delete(); Hm.delete();
    if (!H) return { H: null, reason: "no_homography", good: good, inliers: 0, allSrc: src, allDst: dst };
    return { H: H, good: good, inliers: inliers, method: "features", inSrc: inSrc, inDst: inDst, allSrc: src, allDst: dst };
  }

  /** Apply homography to a point. */
  function apply(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }

  function quadArea(q) {
    let a = 0;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      a += q[i][0] * q[j][1] - q[j][0] * q[i][1];
    }
    return a / 2;
  }

  function isConvex(q) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (z === 0) continue;
      if (sign === 0) sign = Math.sign(z);
      else if (Math.sign(z) !== sign) return false;
    }
    return true;
  }

  /**
   * Geometric plausibility of a reference->frame homography.
   * Rejects mirrored, collapsed, exploded or wildly skewed projections.
   */
  function validate(H, refW, refH, frameW, frameH, match) {
    if (!H || H.some(function (v) { return !isFinite(v); })) return { ok: false, reason: "invalid" };
    const q = [apply(H, 0, 0), apply(H, refW, 0), apply(H, refW, refH), apply(H, 0, refH)];
    if (q.some(function (p) { return !isFinite(p[0]) || !isFinite(p[1]); })) return { ok: false, reason: "invalid" };
    if (!isConvex(q)) return { ok: false, reason: "not_convex" };
    const area = quadArea(q);
    if (area <= 0) return { ok: false, reason: "mirrored" };
    const rel = area / (frameW * frameH);
    if (rel < 0.015) return { ok: false, reason: "too_small" };
    if (rel > 25) return { ok: false, reason: "too_large" };
    const side = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const s = [side(q[0], q[1]), side(q[1], q[2]), side(q[2], q[3]), side(q[3], q[0])];
    if (Math.max(s[0], s[2]) / Math.max(1e-6, Math.min(s[0], s[2])) > 3.5) return { ok: false, reason: "skewed" };
    if (Math.max(s[1], s[3]) / Math.max(1e-6, Math.min(s[1], s[3])) > 3.5) return { ok: false, reason: "skewed" };
    if (match) {
      if (match.inliers < 20) return { ok: false, reason: "few_inliers" };
      if (match.inliers / Math.max(1, match.good) < 0.35) return { ok: false, reason: "low_inlier_ratio" };
      // Wrong solutions tend to come from a small cluster of matches: require the
      // inliers to span a meaningful part of the reference panel.
      if (match.inSrc && match.inSrc.length) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < match.inSrc.length; i += 2) {
          x0 = Math.min(x0, match.inSrc[i]); x1 = Math.max(x1, match.inSrc[i]);
          y0 = Math.min(y0, match.inSrc[i + 1]); y1 = Math.max(y1, match.inSrc[i + 1]);
        }
        if (((x1 - x0) * (y1 - y0)) / (refW * refH) < 0.12) return { ok: false, reason: "clustered_inliers" };
      }
    }
    return { ok: true, quad: q, coverage: +rel.toFixed(3) };
  }

  /** Project a normalised box (0..1 of reference) into frame pixels -> quad [[x,y]x4]. */
  function projectBox(H, box, refW, refH) {
    const x0 = box.x * refW, y0 = box.y * refH, x1 = (box.x + box.w) * refW, y1 = (box.y + box.h) * refH;
    return [apply(H, x0, y0), apply(H, x1, y0), apply(H, x1, y1), apply(H, x0, y1)];
  }

  // ---- ArUco marker registration --------------------------------------------
  let _det = null;
  function markerDetector(cv) {
    if (_det) return _det;
    const dict = cv.getPredefinedDictionary(cv.DICT_4X4_50);
    const params = new cv.aruco_DetectorParameters();
    params.maxErroneousBitsInBorderRate = 0.15; // fewer false positives on dark displays
    params.errorCorrectionRate = 0.4;
    const refine = new cv.aruco_RefineParameters(10, 3, true);
    _det = new cv.aruco_ArucoDetector(dict, params, refine);
    return _det;
  }

  /** Detect ArUco 4x4 markers. Returns [{ id, corners: [x0,y0,...x3,y3] }]. */
  function detectMarkers(cv, gray) {
    const det = markerDetector(cv);
    const corners = new cv.MatVector(), ids = new cv.Mat(), rej = new cv.MatVector();
    det.detectMarkers(gray, corners, ids, rej);
    const out = [];
    // ids is a 1xN (or Nx1) int matrix: read every element, not just rows.
    const n = ids.data32S ? ids.data32S.length : 0;
    for (let i = 0; i < n && i < corners.size(); i++) out.push({ id: ids.data32S[i], corners: Array.from(corners.get(i).data32F) });
    corners.delete(); ids.delete(); rej.delete();
    return out;
  }

  /** Homography from 4 reference points to 4 frame points (both flat [x,y]*4). */
  function homography4(cv, refPts, framePts) {
    const s = cv.matFromArray(4, 1, cv.CV_32FC2, refPts);
    const d = cv.matFromArray(4, 1, cv.CV_32FC2, framePts);
    const M = cv.getPerspectiveTransform(s, d);
    const H = Array.from(M.data64F);
    s.delete(); d.delete(); M.delete();
    return H;
  }

  /** RANSAC homography from flat point arrays; returns { H, inliers, keep:boolean[] }. */
  function homographyFromPoints(cv, src, dst, reproj) {
    const n = src.length / 2;
    if (n < 8) return { H: null, inliers: 0 };
    const s = cv.matFromArray(n, 1, cv.CV_32FC2, src);
    const d = cv.matFromArray(n, 1, cv.CV_32FC2, dst);
    const mask = new cv.Mat();
    const Hm = cv.findHomography(s, d, cv.RANSAC, reproj || 4, mask);
    const keep = [];
    let inliers = 0;
    for (let i = 0; i < n; i++) { const k = !!mask.data[i]; keep.push(k); if (k) inliers++; }
    const H = Hm.empty() ? null : Array.from(Hm.data64F);
    s.delete(); d.delete(); mask.delete(); Hm.delete();
    return { H: H, inliers: inliers, keep: keep };
  }

  /** 3x3 inverse (row-major), or null if singular. */
  function inv3(m) {
    const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }

  /** 3x3 multiply (row-major). */
  function mul(A, B) {
    const C = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    return C;
  }

  /** Convert a pixel homography (ref px -> frame px) to normalised (0..1 -> 0..1). */
  function normalise(H, refW, refH, frameW, frameH) {
    const Sref = [refW, 0, 0, 0, refH, 0, 0, 0, 1];
    const SfInv = [1 / frameW, 0, 0, 0, 1 / frameH, 0, 0, 0, 1];
    const N = mul(SfInv, mul(H, Sref));
    return N.map(function (v) { return v / N[8]; });
  }

  /**
   * Full registration of a frame against a reference, exactly as the app does it:
   * ORB feature matching first; the calibrated ArUco marker as a fallback.
   * ref = { feats, w, h, markerId, markerPts }   (pixels of the reference copy)
   */
  function register(cv, ref, gray, maxFeatures) {
    const ff = features(cv, gray, maxFeatures || 1200);
    const m = matchFeatures(cv, ref.feats, ff);
    freeFeatures(ff);
    const v = m.H ? validate(m.H, ref.w, ref.h, gray.cols, gray.rows, m) : { ok: false, reason: m.reason };
    if (v.ok) return { ok: true, H: m.H, method: "features", inliers: m.inliers, good: m.good, pairs: { src: m.inSrc, dst: m.inDst } };
    let reason = v.reason;
    if (ref.markerPts) {
      const found = detectMarkers(cv, gray).filter(function (x) { return x.id === ref.markerId; })[0];
      if (found) {
        const H0 = homography4(cv, ref.markerPts, found.corners);
        const vm = validate(H0, ref.w, ref.h, gray.cols, gray.rows, null);
        if (vm.ok) {
          // Refinement: a small marker alone extrapolates poorly across a large panel.
          // Rectify the frame with the marker pose (panel back at reference scale and
          // orientation), feature-match that, then compose the two homographies.
          const inv = inv3(H0);
          if (inv) {
            const Hm = cv.matFromArray(3, 3, cv.CV_64F, inv);
            const rect = new cv.Mat();
            cv.warpPerspective(gray, rect, Hm, new cv.Size(ref.w, ref.h), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(127));
            Hm.delete();
            const rf = features(cv, rect, 1200);
            const mm = matchFeatures(cv, ref.feats, rf);
            freeFeatures(rf);
            rect.delete();
            if (mm.H) {
              const vr = validate(mm.H, ref.w, ref.h, ref.w, ref.h, mm);
              // The correction must be small: the marker already got us close.
              const c0 = apply(mm.H, ref.w / 2, ref.h / 2);
              const small = Math.hypot(c0[0] - ref.w / 2, c0[1] - ref.h / 2) < 0.15 * Math.hypot(ref.w, ref.h);
              if (vr.ok && small) return { ok: true, H: mul(H0, mm.H), method: "marker+features", inliers: mm.inliers, good: mm.good, featureReason: reason };
            }
          }
          return { ok: true, H: H0, method: "marker", coarse: true, inliers: 4, featureReason: reason };
        }
        reason = "marker_" + vm.reason;
      } else reason = reason + "+no_marker";
    }
    return { ok: false, reason: reason, inliers: m.inliers || 0, good: m.good || 0 };
  }

  // ---- Control candidates (physical buttons) --------------------------------
  /**
   * Finds button-like shapes: closed contours with plausible size, aspect ratio
   * and solidity. Returns normalised boxes sorted by area. This finds the
   * PHYSICAL control; OCR text is attached to these afterwards.
   */
  function detectButtons(cv, gray) {
    const W = gray.cols, H = gray.rows, A = W * H;
    const blur = new cv.Mat();
    cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
    const edges = new cv.Mat();
    cv.Canny(blur, edges, 40, 120);
    const k = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5));
    cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, k);
    const contours = new cv.MatVector(), hier = new cv.Mat();
    cv.findContours(edges, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    const boxes = [];
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i);
      const r = cv.boundingRect(c);
      const area = r.width * r.height;
      if (area < A * 0.0012 || area > A * 0.12) { c.delete(); continue; }
      // Rotation-aware shape: measure against the minimum-area (rotated) rectangle.
      const rr = cv.minAreaRect(c);
      let rw = rr.size.width, rh = rr.size.height, angle = rr.angle;
      if (rw < rh) { const t = rw; rw = rh; rh = t; angle += 90; }
      while (angle > 45) angle -= 90;
      while (angle < -45) angle += 90;
      const aspect = rw / Math.max(1, rh);
      if (aspect > 3.4) { c.delete(); continue; }
      const hull = new cv.Mat();
      cv.convexHull(c, hull, false, true);
      const hullArea = cv.contourArea(hull);
      const solidity = hullArea / Math.max(1, rw * rh); // ~0.785 circle, ~1 rectangle
      const perim = cv.arcLength(c, true);
      const closedness = cv.contourArea(c) / Math.max(1, hullArea);
      hull.delete(); c.delete();
      if (solidity < 0.55 || closedness < 0.6 || perim < 20) continue;
      // Reject solid blobs (print texture, shadows): a control has an outline/label inside.
      const roi = gray.roi(r);
      const mm = new cv.Mat(), ss = new cv.Mat();
      cv.meanStdDev(roi, mm, ss);
      const mean = mm.data64F[0], sd = ss.data64F[0];
      roi.delete(); mm.delete(); ss.delete();
      if (sd < 22 && (mean < 90 || area < A * 0.006)) continue;
      boxes.push({ x: r.x / W, y: r.y / H, w: r.width / W, h: r.height / H, a: area / A, round: Math.abs(solidity - 0.785) < 0.1 && Math.abs(aspect - 1) < 0.2, angle: +angle.toFixed(1), rw: rw / W, rh: rh / H, cx: rr.center.x / W, cy: rr.center.y / H });
    }
    blur.delete(); edges.delete(); k.delete(); contours.delete(); hier.delete();
    // Non-maximum suppression: drop near-duplicates (same button, inner/outer edge).
    boxes.sort(function (a, b) { return b.a - a.a; });
    const keep = [];
    for (const b of boxes) {
      let dup = false;
      for (const kb of keep) {
        const io = iou(b, kb), inside = containment(b, kb);
        if (io > 0.55 || (inside > 0.9 && b.a / kb.a > 0.45)) { dup = true; break; }
      }
      if (!dup) keep.push(b);
    }
    return keep.slice(0, 60);
  }

  /**
   * Label crops for OCR: the inside of each detected control (border trimmed),
   * upscaled to 64px tall and binarised (Otsu) as dark text on white.
   */
  function labelCrops(cv, gray, boxes) {
    const out = [];
    for (const b of boxes) {
      const ix = 0.12, iy = 0.2;
      let src = gray, rot = null;
      let cx = (b.x + b.w / 2) * gray.cols, cy = (b.y + b.h / 2) * gray.rows;
      let bw = b.w * gray.cols, bh = b.h * gray.rows;
      if (b.angle && Math.abs(b.angle) > 3 && b.rw) {
        // De-rotate around the control centre so its label is horizontal.
        cx = b.cx * gray.cols; cy = b.cy * gray.rows;
        const M = cv.getRotationMatrix2D(new cv.Point(cx, cy), b.angle, 1);
        rot = new cv.Mat();
        cv.warpAffine(gray, rot, M, new cv.Size(gray.cols, gray.rows), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
        M.delete();
        src = rot;
        bw = b.rw * gray.cols; bh = b.rh * gray.rows;
      }
      const x = Math.max(0, Math.round(cx - bw / 2 + bw * ix)), y = Math.max(0, Math.round(cy - bh / 2 + bh * iy));
      const w = Math.min(src.cols - x, Math.round(bw * (1 - 2 * ix))), h = Math.min(src.rows - y, Math.round(bh * (1 - 2 * iy)));
      if (w < 8 || h < 6) { if (rot) rot.delete(); out.push(null); continue; }
      const crop = src.roi(new cv.Rect(x, y, w, h));
      const big = new cv.Mat();
      const k = 64 / h;
      cv.resize(crop, big, new cv.Size(Math.max(8, Math.round(w * k)), 64), 0, 0, cv.INTER_CUBIC);
      cv.threshold(big, big, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
      if (cv.mean(big)[0] < 128) cv.bitwise_not(big, big);
      const pad = new cv.Mat();
      cv.copyMakeBorder(big, pad, 16, 16, 16, 16, cv.BORDER_CONSTANT, new cv.Scalar(255));
      out.push({ w: pad.cols, h: pad.rows, data: new Uint8Array(pad.data) });
      crop.delete(); big.delete(); pad.delete();
      if (rot) rot.delete();
    }
    return out;
  }

  function iou(a, b) {
    const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
    const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
    const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    return i / (a.w * a.h + b.w * b.h - i);
  }

  /** Fraction of a that lies inside b. */
  function containment(a, b) {
    const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
    const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
    return (Math.max(0, x1 - x0) * Math.max(0, y1 - y0)) / (a.w * a.h);
  }

  const api = {
    grayFromRGBA: grayFromRGBA, quality: quality, features: features, freeFeatures: freeFeatures,
    matchFeatures: matchFeatures, validate: validate, register: register, apply: apply, projectBox: projectBox,
    detectMarkers: detectMarkers, homography4: homography4, homographyFromPoints: homographyFromPoints, mul: mul, inv3: inv3, normalise: normalise, detectButtons: detectButtons, labelCrops: labelCrops, iou: iou, containment: containment,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PTCV = api;
})(typeof self !== "undefined" ? self : this);
