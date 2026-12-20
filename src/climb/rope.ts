import { World } from '../world/worldgen';
import { BAL } from '../data/balance';
import type { Rope } from '../player/controller';

/** Y-Position, an der ein von `topY` herabhängendes Seil auf Fels trifft (oder Maximallänge erreicht). */
export function ropeBottom(w: World, x: number, topY: number, z: number, maxLen: number): number {
  let y = topY - 0.6;
  for (let l = 0; l < maxLen; l += 0.5) { if (w.sdf(x, y - 0.5, z) < 0.3) return y; y -= 0.5; }
  return topY - maxLen;
}

/** Sucht vor dem Spieler (Blick fx,fz) eine Abbruchkante und baut daraus ein Kanten-Seil. */
export function edgeRope(w: World, id: string, px: number, py: number, pz: number, fx: number, fz: number): Rope | null {
  const C = BAL.climb;
  for (let d = 0.5; d <= C.edgeSearch; d += 0.3) {
    if (w.sdf(px + fx * d, py - 1.3, pz + fz * d) > 0.35) {
      const rx = px + fx * (d + 0.5), rz = pz + fz * (d + 0.5);
      return { id, x: rx, z: rz, top: py + 0.15, bottom: ropeBottom(w, rx, py, rz, C.ropeLen), edge: true, sx: px + fx * Math.max(0, d - 0.9), sz: pz + fz * Math.max(0, d - 0.9), fx: -fx, fz: -fz };
    }
  }
  return null;
}

/** Seilwerfer: Seil an der getroffenen Felswand (Treffer + Normale) befestigen. */
export function wallRope(w: World, id: string, hit: { x: number; y: number; z: number; nx: number; nz: number }): Rope {
  const hx = -hit.nx, hz = -hit.nz, hl = Math.hypot(hx, hz) || 1;
  const x = hit.x + hit.nx * 0.5, z = hit.z + hit.nz * 0.5, top = hit.y + 0.4;
  return { id, x, z, top, bottom: ropeBottom(w, x, top, z, BAL.climb.launcherLen), edge: false, sx: x, sz: z, fx: hx / hl, fz: hz / hl };
}
