import { World, Column } from './worldgen';
import { BAL } from '../data/balance';

export interface ChunkMesh {
  cx: number; cz: number;
  pos: Float32Array; nor: Float32Array; col: Float32Array; idx: Uint32Array;
  min: [number, number, number]; max: [number, number, number];
}

/** Surface-Nets-Mesher für ein Chunk-Säule (cx,cz) mit n Zellen pro Kante. Nahtlos über Chunk-Grenzen. */
export function meshChunk(w: World, cx: number, cz: number, n: number): ChunkMesh | null {
  const S = BAL.world.chunk, c = S / n;
  const ox = cx * S, oz = cz * S;
  // Mittelpunkt-Radius-Test: komplett außerhalb der Insel -> leer
  const pad = BAL.world.maxDisp + 3;
  let minH = 1e9, maxH = -1e9;
  for (let x = ox - pad; x <= ox + S + pad + 0.01; x += 3) for (let z = oz - pad; z <= oz + S + pad + 0.01; z += 3) {
    const h = w.H(x, z); if (h < minH) minH = h; if (h > maxH) maxH = h;
  }
  // Wände verschieben die Oberfläche seitlich um ≤ maxDisp → vertikaler Spielraum
  const vpad = BAL.world.maxDisp + 1.5;
  const j0 = Math.floor((minH - vpad) / c), j1 = Math.ceil((maxH + vpad) / c);
  if (maxH < -5.5 && minH < -5.5) return null; // nur flacher Meeresboden
  const nxz = n + 2, ny = j1 - j0 + 3;
  const vals = new Float32Array(nxz * ny * nxz);
  const cols: Column[] = [];
  for (let k = -1; k <= n; k++) for (let i = -1; i <= n; i++) cols.push(w.column(ox + i * c, oz + k * c, { h: 0, gs: 1, wall: 0 }));
  const vi = (i: number, j: number, k: number) => ((j - (j0 - 1)) * nxz + (k + 1)) * nxz + (i + 1);
  for (let k = -1; k <= n; k++) for (let i = -1; i <= n; i++) {
    const col = cols[(k + 1) * nxz + (i + 1)];
    const x = ox + i * c, z = oz + k * c;
    for (let j = j0 - 1; j <= j1 + 1; j++) vals[vi(i, j, k)] = w.sdfCol(x, j * c, z, col);
  }
  const cn = n + 1;
  const cellIdx = new Int32Array(cn * (ny - 1) * cn).fill(-1);
  const ci = (i: number, j: number, k: number) => ((j - (j0 - 1)) * cn + (k + 1)) * cn + (i + 1);
  const P: number[] = [], N: number[] = [], C: number[] = [];
  const colTmp = [0, 0, 0];
  const v8 = new Float32Array(8);
  const cornerOff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let j = j0 - 1; j <= j1; j++) for (let k = -1; k <= n - 1; k++) for (let i = -1; i <= n - 1; i++) {
    let mask = 0;
    for (let q = 0; q < 8; q++) {
      const o = cornerOff[q]; const v = vals[vi(i + o[0], j + o[1], k + o[2])]; v8[q] = v; if (v < 0) mask |= 1 << q;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (const [a, b] of edges) {
      const va = v8[a], vb = v8[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb); const oa = cornerOff[a], ob = cornerOff[b];
      sx += oa[0] + (ob[0] - oa[0]) * t; sy += oa[1] + (ob[1] - oa[1]) * t; sz += oa[2] + (ob[2] - oa[2]) * t; cnt++;
    }
    const px = ox + (i + sx / cnt) * c, py = (j + sy / cnt) * c, pz = oz + (k + sz / cnt) * c;
    // Gradient aus Eckwerten
    let gx = (v8[1] + v8[3] + v8[5] + v8[7]) - (v8[0] + v8[2] + v8[4] + v8[6]);
    let gy = (v8[2] + v8[3] + v8[6] + v8[7]) - (v8[0] + v8[1] + v8[4] + v8[5]);
    let gz = (v8[4] + v8[5] + v8[6] + v8[7]) - (v8[0] + v8[1] + v8[2] + v8[3]);
    const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    w.colorAt(px, py, pz, gy, colTmp);
    cellIdx[ci(i, j, k)] = P.length / 3;
    P.push(px, py, pz); N.push(gx, gy, gz); C.push(colTmp[0], colTmp[1], colTmp[2]);
  }
  const I: number[] = [];
  const quad = (a: number, b: number, c2: number, d: number) => {
    if (a < 0 || b < 0 || c2 < 0 || d < 0) return;
    // Orientierung so wählen, dass das Dreieck zur Vertex-Normalen zeigt
    const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
    const bx = P[c2 * 3] - P[a * 3], by = P[c2 * 3 + 1] - P[a * 3 + 1], bz = P[c2 * 3 + 2] - P[a * 3 + 2];
    const nx = ay * bz - az * by, ny2 = az * bx - ax * bz, nz = ax * by - ay * bx;
    const dot = nx * (N[a * 3] + N[c2 * 3]) + ny2 * (N[a * 3 + 1] + N[c2 * 3 + 1]) + nz * (N[a * 3 + 2] + N[c2 * 3 + 2]);
    if (dot >= 0) I.push(a, b, c2, a, c2, d); else I.push(a, c2, b, a, d, c2);
  };
  for (let j = j0; j <= j1; j++) for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const v0 = vals[vi(i, j, k)] < 0;
    if (v0 !== (vals[vi(i + 1, j, k)] < 0)) quad(cellIdx[ci(i, j - 1, k - 1)], cellIdx[ci(i, j, k - 1)], cellIdx[ci(i, j, k)], cellIdx[ci(i, j - 1, k)]);
    if (v0 !== (vals[vi(i, j + 1, k)] < 0)) quad(cellIdx[ci(i - 1, j, k - 1)], cellIdx[ci(i, j, k - 1)], cellIdx[ci(i, j, k)], cellIdx[ci(i - 1, j, k)]);
    if (v0 !== (vals[vi(i, j, k + 1)] < 0)) quad(cellIdx[ci(i - 1, j - 1, k)], cellIdx[ci(i, j - 1, k)], cellIdx[ci(i, j, k)], cellIdx[ci(i - 1, j, k)]);
  }
  if (I.length === 0) return null;
  let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
  for (let q = 0; q < P.length; q += 3) {
    mnx = Math.min(mnx, P[q]); mxx = Math.max(mxx, P[q]); mny = Math.min(mny, P[q + 1]); mxy = Math.max(mxy, P[q + 1]); mnz = Math.min(mnz, P[q + 2]); mxz = Math.max(mxz, P[q + 2]);
  }
  return { cx, cz, pos: new Float32Array(P), nor: new Float32Array(N), col: new Float32Array(C), idx: new Uint32Array(I), min: [mnx, mny, mnz], max: [mxx, mxy, mxz] };
}
