import { RNG } from './rng';
import { Noise } from './noise';
import { BAL } from '../data/balance';
import { ItemId, LOOT, BERRIES, MUSHROOMS, BERRY_EFFECTS, MUSHROOM_EFFECTS, FoodEffect } from '../data/items';

export const BIOME_NAMES = ['Strand', 'Dschungel', 'Alpin', 'Vulkan', 'Gipfel'];
export const MAT = { ROCK: 0, ICE: 1, VINE: 2, CRUMBLY: 3, GROUND: 4 } as const;

export type PieceKind = 'beach' | 'shelf' | 'ledge' | 'wall' | 'dome';
export interface Piece { kind: PieceKind; r0: number; r1: number; h0: number; h1: number; biome: number; camp: number }
export interface Column { h: number; gs: number; wall: number }
export interface V3 { x: number; y: number; z: number }
export interface Hit { t: number; x: number; y: number; z: number; nx: number; ny: number; nz: number }
export interface Camp { id: number; x: number; y: number; z: number; biome: number; crate: V3 }
export interface Luggage { id: string; x: number; y: number; z: number; ry: number; biome: number; items: ItemId[] }
export interface GroundItem { id: string; type: ItemId; x: number; y: number; z: number }
export interface Prop { kind: string; x: number; y: number; z: number; s: number; ry: number }
export interface Pool { kind: 'lava' | 'water'; x: number; y: number; z: number; r: number }

const SKIP = 9;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Deterministische Welt: Profil (Radialprofil mit Wänden/Simsen/Plateaus) + 3D-Noise-SDF (Überhänge). */
export class World {
  readonly rng: RNG;
  readonly noise: Noise;
  readonly noise2: Noise;
  readonly noiseC: Noise;
  pieces: Piece[] = [];
  outerR = 0;
  readonly Bh: number[];
  campAngles: number[] = [];
  spawnAngle: number;
  camps: Camp[] = [];
  spawn: V3 = { x: 0, y: 0, z: 0 };
  summit: V3 = { x: 0, y: 0, z: 0 };
  luggage: Luggage[] = [];
  groundItems: GroundItem[] = [];
  props: Prop[] = [];
  pools: Pool[] = [];
  foodEffects: Record<string, FoodEffect> = {};
  private populated = false;
  private colTmp: Column = { h: 0, gs: 1, wall: 0 };

  constructor(public readonly seed: string) {
    this.rng = new RNG(seed);
    this.noise = new Noise(this.rng.fork('n1'));
    this.noise2 = new Noise(this.rng.fork('n2'));
    this.noiseC = new Noise(this.rng.fork('nc'));
    const bh = BAL.world.biomeHeights;
    const r = this.rng.fork('profile');
    this.Bh = bh.map((h, i) => (i === 0 || i === bh.length - 1 ? h : h + r.range(-4, 4)));
    this.spawnAngle = r.range(0, Math.PI * 2);
    let a = this.spawnAngle;
    for (let k = 0; k < 4; k++) { a += r.range(-0.6, 0.6); this.campAngles.push(a); }
    this.buildProfile(r);
    // Zufällige, seed-abhängige Wirkung von Beeren und Pilzen
    const fr = this.rng.fork('food');
    const be = fr.shuffle([...BERRY_EFFECTS]);
    BERRIES.forEach((id, i) => (this.foodEffects[id] = be[i]));
    const me = fr.shuffle([...MUSHROOM_EFFECTS]);
    MUSHROOMS.forEach((id, i) => (this.foodEffects[id] = me[i]));
  }

  private buildProfile(r: RNG) {
    const W = BAL.world;
    const list: { kind: PieceKind; w: number; h0: number; h1: number; biome: number; camp: number }[] = [];
    list.push({ kind: 'beach', w: W.beachWidth, h0: W.seaFloor, h1: this.Bh[0], biome: 0, camp: -1 });
    list.push({ kind: 'shelf', w: W.shelfWidth, h0: this.Bh[0], h1: this.Bh[0], biome: 0, camp: -2 }); // Startplateau
    for (let k = 0; k < 5; k++) {
      const n = W.wallsPerBiome[k];
      const total = this.Bh[k + 1] - this.Bh[k];
      const parts: number[] = []; let sum = 0;
      for (let i = 0; i < n; i++) { const p = r.range(0.8, 1.2); parts.push(p); sum += p; }
      let h = this.Bh[k];
      for (let i = 0; i < n; i++) {
        const dh = (parts[i] / sum) * total;
        list.push({ kind: 'wall', w: r.range(W.wallWidth[0], W.wallWidth[1]), h0: h, h1: h + dh, biome: k, camp: -1 });
        h += dh;
        if (i < n - 1) list.push({ kind: 'ledge', w: r.range(W.ledgeWidth[0], W.ledgeWidth[1]), h0: h, h1: h, biome: k, camp: -1 });
      }
      if (k < 4) list.push({ kind: 'shelf', w: W.shelfWidth, h0: h, h1: h, biome: k + 1 > 4 ? 4 : k, camp: k });
    }
    list.push({ kind: 'dome', w: W.domeRadius, h0: this.Bh[5], h1: this.Bh[5], biome: 4, camp: -1 });
    // list ist bereits außen → innen; radiale Positionen von innen aufsummieren
    let rr = 0; const widths = list.map((p) => p.w);
    const total = widths.reduce((a, b) => a + b, 0);
    rr = total; this.outerR = total;
    this.pieces = list.map((p) => {
      const r0 = rr; rr -= p.w;
      return { kind: p.kind, r0, r1: rr, h0: p.h0, h1: p.h1, biome: p.biome, camp: p.camp };
    });
  }

  profile(r: number): number {
    if (r >= this.outerR) return BAL.world.seaFloor;
    const ps = this.pieces;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (r >= p.r1) {
        const t = (p.r0 - r) / (p.r0 - p.r1);
        const s = p.kind === 'wall' ? Math.pow(t, 2.2) : t;
        return p.h0 + (p.h1 - p.h0) * s;
      }
    }
    return this.Bh[5];
  }

  warp(x: number, z: number, out: [number, number]) {
    out[0] = x + 7 * this.noise.n2(x * 0.011 + 3.1, z * 0.011);
    out[1] = z + 7 * this.noise.n2(x * 0.011, z * 0.011 + 9.7);
  }
  private wtmp: [number, number] = [0, 0];
  H(x: number, z: number): number {
    const w = this.wtmp; this.warp(x, z, w);
    return this.profile(Math.hypot(w[0], w[1])) + 0.35 * this.noise.n2(x * 0.07, z * 0.07 + 20);
  }
  column(x: number, z: number, out: Column = this.colTmp): Column {
    const e = 0.5;
    const h = this.H(x, z);
    const gx = (this.H(x + e, z) - this.H(x - e, z)) / (2 * e);
    const gz = (this.H(x, z + e) - this.H(x, z - e)) / (2 * e);
    const g = Math.hypot(gx, gz);
    out.h = h; out.gs = 1 / Math.sqrt(1 + g * g); out.wall = sstep(0.7, 3.0, g);
    return out;
  }
  n3f(x: number, y: number, z: number): number {
    return (this.noise.n3(x * 0.06, y * 0.085, z * 0.06) + 0.22 * this.noise2.n3(x * 0.17, y * 0.19, z * 0.17)) / 1.22;
  }
  sdfCol(x: number, y: number, z: number, c: Column): number {
    const s0 = (y - c.h) * c.gs;
    if (s0 > SKIP || s0 < -SKIP) return s0;
    const A = 0.4 + (BAL.world.maxDisp - 0.4) * c.wall;
    return s0 + A * this.n3f(x, y, z);
  }
  sdf(x: number, y: number, z: number): number { return this.sdfCol(x, y, z, this.column(x, z)); }
  grad(x: number, y: number, z: number, out: V3): V3 {
    const e = 0.13;
    const gx = this.sdf(x + e, y, z) - this.sdf(x - e, y, z);
    const gy = this.sdf(x, y + e, z) - this.sdf(x, y - e, z);
    const gz = this.sdf(x, y, z + e) - this.sdf(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    out.x = gx / l; out.y = gy / l; out.z = gz / l; return out;
  }
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxD: number): Hit | null {
    let t = 0;
    for (let i = 0; i < 140; i++) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      const s = this.sdf(x, y, z);
      if (s < 0.03) {
        const n = this.grad(x, y, z, { x: 0, y: 0, z: 0 });
        return { t, x, y, z, nx: n.x, ny: n.y, nz: n.z };
      }
      t += Math.max(s * 0.85, 0.05);
      if (t > maxD) return null;
    }
    return null;
  }
  surfaceY(x: number, z: number): number {
    const c = this.column(x, z);
    let y = c.h + BAL.world.maxDisp * 3 + 3;
    const step = 0.5;
    for (let i = 0; i < 200; i++) {
      if (this.sdfCol(x, y, z, c) < 0) {
        let hi = y + step, lo = y;
        for (let j = 0; j < 8; j++) { const m = (hi + lo) / 2; if (this.sdfCol(x, m, z, c) < 0) lo = m; else hi = m; }
        return (hi + lo) / 2;
      }
      y -= step;
    }
    return c.h;
  }
  biomeAt(y: number): number {
    for (let i = 0; i < 4; i++) if (y < this.Bh[i + 1] + 3) return i;
    return 4;
  }
  /** Mischfaktor zum nächsten/vorherigen Biom für weiche Farb-/Umgebungsübergänge. */
  biomeBlend(y: number): { a: number; b: number; t: number } {
    for (let k = 1; k <= 4; k++) {
      const d = y - (this.Bh[k] + 5);
      if (Math.abs(d) < 5) return { a: k - 1, b: k, t: sstep(-5, 5, d) };
    }
    const b = this.biomeAt(y); return { a: b, b, t: 0 };
  }
  materialAt(x: number, y: number, z: number, ny: number): number {
    if (ny > 0.62) return MAT.GROUND;
    const b = this.biomeAt(y);
    const n = this.noiseC.n3(x * 0.11, y * 0.11, z * 0.11);
    if (b === 1) return n > 0.18 ? MAT.VINE : MAT.ROCK;
    if (b === 2) return n > 0.02 ? MAT.ICE : MAT.ROCK;
    if (b === 3) return n > 0.12 ? MAT.CRUMBLY : MAT.ROCK;
    if (b === 4) return n > 0.3 ? MAT.ICE : MAT.ROCK;
    return MAT.ROCK;
  }

  private static FLAT = [[0.8, 0.68, 0.45], [0.16, 0.4, 0.1], [0.9, 0.93, 1.0], [0.14, 0.12, 0.12], [0.88, 0.9, 0.96]];
  private static ROCK = [[0.5, 0.41, 0.31], [0.3, 0.28, 0.2], [0.38, 0.4, 0.46], [0.2, 0.16, 0.16], [0.42, 0.42, 0.48]];
  private static SPEC: Record<number, number[][]> = {
    [MAT.ICE]: [[0.6, 0.8, 0.9], [0.6, 0.8, 0.9], [0.6, 0.82, 0.96], [0.6, 0.8, 0.9], [0.7, 0.86, 0.95]],
    [MAT.VINE]: [[0.2, 0.5, 0.15], [0.14, 0.5, 0.12], [0.2, 0.5, 0.15], [0.2, 0.5, 0.15], [0.2, 0.5, 0.15]],
    [MAT.CRUMBLY]: [[0.45, 0.25, 0.16], [0.45, 0.25, 0.16], [0.45, 0.25, 0.16], [0.46, 0.22, 0.14], [0.45, 0.25, 0.16]],
  };
  colorAt(x: number, y: number, z: number, ny: number, out: number[]): void {
    const bl = this.biomeBlend(y);
    const mat = this.materialAt(x, y, z, ny);
    const flat = sstep(0.55, 0.82, ny);
    const col = (b: number, k: number) => {
      const rock = (mat === MAT.ICE || mat === MAT.VINE || mat === MAT.CRUMBLY) ? World.SPEC[mat][b][k] : World.ROCK[b][k];
      return lerp(rock, World.FLAT[b][k], flat);
    };
    const strata = 0.16 * Math.sin(y * 1.7 + this.noise2.n2(x * 0.05, z * 0.05) * 5) + 0.08 * Math.sin(y * 4.1 + x * 0.3);
    const speck = 0.17 * this.noiseC.n3(x * 0.8, y * 0.8, z * 0.8) + 0.12 * this.noise.n3(x * 0.25, y * 0.25, z * 0.25);
    const m = 1 + strata + speck;
    for (let k = 0; k < 3; k++) out[k] = Math.min(1, Math.max(0, lerp(col(bl.a, k), col(bl.b, k), bl.t) * m));
  }

  // ---------- Inhalt (nur Hauptthread) ----------
  /** Löst Zielposition im Radialprofil auf (rückwärts durch die Domain-Warp). */
  private solve(r: number, ang: number): { x: number; z: number } {
    const w: [number, number] = [0, 0];
    let x = r * Math.cos(ang), z = r * Math.sin(ang);
    const tx = x, tz = z;
    for (let i = 0; i < 3; i++) { this.warp(x, z, w); x = x - (w[0] - tx); z = z - (w[1] - tz); }
    return { x, z };
  }
  private placeOn(p: Piece, rng: RNG, minNy = 0.88, margin = 1.5): V3 | null {
    for (let tries = 0; tries < 14; tries++) {
      const lo = p.r1 + margin, hi = p.r0 - margin;
      if (hi <= lo) return null;
      const r = Math.sqrt(rng.range(lo * lo, hi * hi));
      const { x, z } = this.solve(r, rng.range(0, Math.PI * 2));
      const y = this.surfaceY(x, z);
      const n = this.grad(x, y - 0.05, z, { x: 0, y: 0, z: 0 });
      if (n.y >= minNy) return { x, y, z };
    }
    return null;
  }
  private at(p: Piece, ang: number, rFrac = 0.5): V3 {
    const r = lerp(p.r1, p.r0, rFrac);
    const { x, z } = this.solve(r, ang);
    return { x, y: this.surfaceY(x, z), z };
  }
  private piecesOf(biome: number, kinds: PieceKind[]) { return this.pieces.filter((p) => p.biome === biome && kinds.includes(p.kind)); }
  private walkable(biome: number) { return this.piecesOf(biome, biome === 0 ? ['beach', 'shelf', 'ledge'] : ['shelf', 'ledge']); }

  populate() {
    if (this.populated) return; this.populated = true;
    const rng = this.rng.fork('content');
    // Start
    const spawnP = this.pieces.find((p) => p.camp === -2)!;
    this.spawn = this.at(spawnP, this.spawnAngle, 0.5);
    this.summit = { x: 0, y: this.surfaceY(0, 0), z: 0 };
    // Lagerfeuer + Vorratskiste
    for (let k = 0; k < 4; k++) {
      const p = this.pieces.find((q) => q.camp === k)!;
      const pos = this.at(p, this.campAngles[k], 0.5);
      const crate = this.at(p, this.campAngles[k] + 4.2 / Math.max(20, Math.hypot(pos.x, pos.z)), 0.7);
      this.camps.push({ id: k, x: pos.x, y: pos.y, z: pos.z, biome: this.biomeAt(pos.y - 1), crate });
    }
    const tooClose = (v: V3, minD: number) =>
      this.camps.some((c) => Math.hypot(c.x - v.x, c.z - v.z) < minD) || Math.hypot(this.spawn.x - v.x, this.spawn.z - v.z) < minD * 0.6;

    // Gepäck
    const counts = [7, 9, 10, 10, 6];
    let lid = 0;
    for (let b = 0; b < 5; b++) {
      const ps = b === 4 ? [...this.piecesOf(4, ['ledge', 'dome']), ...this.piecesOf(3, ['shelf'])] : this.walkable(b);
      for (let i = 0; i < counts[b] && ps.length; i++) {
        const p = rng.pick(ps); const pos = this.placeOn(p, rng, 0.9, 1.2); if (!pos) continue;
        const n = rng.chance(0.25) ? 3 : rng.chance(0.55) ? 2 : 1;
        const items: ItemId[] = [];
        for (let k = 0; k < n; k++) items.push(rng.weighted(LOOT[b]).id);
        this.luggage.push({ id: 'L' + lid++, x: pos.x, y: pos.y, z: pos.z, ry: rng.range(0, 6.28), biome: b, items });
      }
    }
    // Vorratskisten an den Camps (garantiert Essen + Heilung; Camp 3 hat die Signalfackel)
    this.camps.forEach((c, k) => {
      const items: ItemId[] = [rng.pick(['bar', 'can'] as ItemId[]), rng.pick(['bandage', 'medkit', 'heatpack'] as ItemId[]), rng.pick(['marshmallow', 'rope', 'piton', 'chalk'] as ItemId[])];
      if (k === 3) items.push('flare');
      if (k === 1) items.push('antidote');
      this.luggage.push({ id: 'C' + k, x: c.crate.x, y: c.crate.y, z: c.crate.z, ry: rng.range(0, 6.28), biome: c.biome, items });
    });
    // Zweite Signalfackel nahe des Gipfels (Sicherheitsnetz)
    { const dome = this.pieces.find((p) => p.kind === 'dome')!; const pos = this.at(dome, 1.0, 0.1); this.luggage.push({ id: 'S0', x: pos.x + 6, y: this.surfaceY(pos.x + 6, pos.z), z: pos.z, ry: 0.5, biome: 4, items: ['flare', 'can'] }); }

    // Sammelbare Beeren / Pilze am Boden
    let gid = 0;
    const spawnGround = (b: number, n: number, kind: 'berry' | 'mush') => {
      const ps = this.walkable(b);
      for (let i = 0; i < n && ps.length; i++) {
        const pos = this.placeOn(rng.pick(ps), rng, 0.9, 1.0); if (!pos) continue;
        const base = kind === 'berry' ? BERRIES : MUSHROOMS;
        this.groundItems.push({ id: 'g' + gid++, type: rng.pick(base), x: pos.x, y: pos.y + 0.2, z: pos.z });
      }
    };
    spawnGround(0, 6, 'berry'); spawnGround(1, 14, 'berry'); spawnGround(1, 10, 'mush'); spawnGround(2, 4, 'mush'); spawnGround(3, 3, 'mush');

    // Dekor
    const prop = (kind: string, b: number, kinds: PieceKind[], n: number, s0: number, s1: number, minNy = 0.88, avoid = 0) => {
      const ps = this.piecesOf(b, kinds); if (!ps.length) return;
      for (let i = 0; i < n; i++) {
        const pos = this.placeOn(rng.pick(ps), rng, minNy, 1.0); if (!pos) continue;
        if (avoid && tooClose(pos, avoid)) continue;
        this.props.push({ kind, x: pos.x, y: pos.y, z: pos.z, s: rng.range(s0, s1), ry: rng.range(0, 6.28) });
      }
    };
    prop('palm', 0, ['beach', 'shelf'], 110, 0.8, 1.35, 0.9, 10);
    prop('bush', 0, ['beach', 'shelf', 'ledge'], 40, 0.7, 1.3, 0.9);
    prop('rock', 0, ['beach', 'shelf', 'ledge'], 40, 0.6, 2.0);
    prop('jtree', 1, ['shelf', 'ledge'], 50, 0.9, 1.5, 0.92, 9);
    prop('bush', 1, ['shelf', 'ledge'], 60, 0.7, 1.4, 0.9);
    prop('rock', 1, ['shelf', 'ledge'], 30, 0.6, 1.8);
    prop('pine', 2, ['shelf', 'ledge'], 45, 0.9, 1.5, 0.92, 9);
    prop('rock', 2, ['shelf', 'ledge'], 40, 0.7, 2.2);
    prop('dead', 3, ['shelf', 'ledge'], 30, 0.9, 1.4, 0.92, 9);
    prop('rock', 3, ['shelf', 'ledge'], 50, 0.7, 2.4);
    prop('rock', 4, ['ledge', 'dome'], 14, 0.6, 1.6);
    // Wrackteile am Start
    for (let i = 0; i < 16; i++) {
      const a = rng.range(0, 6.28), d = rng.range(5, 14);
      const x = this.spawn.x + Math.cos(a) * d, z = this.spawn.z + Math.sin(a) * d;
      this.props.push({ kind: rng.pick(['plank', 'plank', 'barrel', 'hull']), x, y: this.surfaceY(x, z), z, s: rng.range(0.8, 1.4), ry: rng.range(0, 6.28) });
    }
    // Lava (Vulkan) + Quellen (Wasser)
    const volc = this.piecesOf(3, ['shelf', 'ledge']);
    for (let i = 0, made = 0; i < 90 && made < 14; i++) {
      const pos = this.placeOn(rng.pick(volc), rng, 0.93, 2.6); if (!pos) continue;
      if (tooClose(pos, 18)) continue;
      this.pools.push({ kind: 'lava', x: pos.x, y: pos.y, z: pos.z, r: rng.range(1.6, 2.6) }); made++;
    }
    for (const k of [1, 2, 3]) {
      const c = this.camps[k]; const p = this.pieces.find((q) => q.camp === k)!;
      const pos = this.at(p, this.campAngles[k] - 9 / Math.max(20, Math.hypot(c.x, c.z)), 0.4);
      this.pools.push({ kind: 'water', x: pos.x, y: pos.y, z: pos.z, r: 2.4 });
    }
    // Fels-Dekor im Vulkan-Camp-Bereich nicht blockieren: Pools weg vom Camp bereits geprüft
  }
}
