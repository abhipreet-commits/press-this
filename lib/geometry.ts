// Small, dependency-free geometry used on the main thread.
export type H3 = number[]; // row-major 3x3
export type Pt = [number, number];

export function applyH(H: H3, x: number, y: number): Pt {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/** Homography mapping 4 source points to 4 destination points (direct linear transform). */
export function homography4(src: Pt[], dst: Pt[]): H3 | null {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gaussian elimination with partial pivoting on the 8x9 augmented matrix.
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  const h = A.map((row, i) => row[8] / row[i]);
  return [...h, 1];
}

/**
 * Maps normalised frame coordinates to container pixels for a <video> or <img>
 * shown with object-fit: cover (centred crop) or contain (letterbox).
 */
export function fitMapper(mediaW: number, mediaH: number, boxW: number, boxH: number, fit: "cover" | "contain") {
  const s = fit === "cover" ? Math.max(boxW / mediaW, boxH / mediaH) : Math.min(boxW / mediaW, boxH / mediaH);
  const ox = (boxW - mediaW * s) / 2, oy = (boxH - mediaH * s) / 2;
  return {
    toScreen: (nx: number, ny: number): Pt => [nx * mediaW * s + ox, ny * mediaH * s + oy],
    toNorm: (px: number, py: number): Pt => [(px - ox) / (mediaW * s), (py - oy) / (mediaH * s)],
  };
}

export function quadOfBox(H: H3, b: { x: number; y: number; w: number; h: number }): Pt[] {
  return [applyH(H, b.x, b.y), applyH(H, b.x + b.w, b.y), applyH(H, b.x + b.w, b.y + b.h), applyH(H, b.x, b.y + b.h)];
}
