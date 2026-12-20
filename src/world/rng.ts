/** Seeded RNG – KEIN Math.random in der Weltgenerierung. */
export function hashSeed(s: string): number {
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

export class RNG {
  private s: number;
  constructor(public readonly seed: string) {
    this.s = hashSeed(seed) || 1;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  chance(p: number) { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  weighted<T extends { w: number }>(arr: readonly T[]): T {
    let tot = 0; for (const a of arr) tot += a.w;
    let r = this.next() * tot;
    for (const a of arr) { r -= a.w; if (r <= 0) return a; }
    return arr[arr.length - 1];
  }
  fork(label: string) { return new RNG(this.seed + '/' + label); }
}

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/** Nur für UI (Seed-/Raumcode-Vorschläge), nie für Weltgenerierung. */
export function randomCode(len: number): string {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHA[a[i] % ALPHA.length];
  return s;
}
