import { BAL } from '../data/balance';

export type StatusKey = 'injury' | 'hunger' | 'cold' | 'poison' | 'heat' | 'drowsy';
/** Reihenfolge der Segmente von rechts nach links in der Leiste. */
export const STATUS_ORDER: StatusKey[] = ['injury', 'hunger', 'cold', 'poison', 'heat', 'drowsy'];
export const STATUS_META: Record<StatusKey, { name: string; color: string; icon: string }> = {
  injury: { name: 'Verletzung', color: '#e5484d', icon: '🩸' },
  hunger: { name: 'Hunger', color: '#e5a50a', icon: '🍖' },
  cold:   { name: 'Kälte', color: '#4cc3ff', icon: '❄️' },
  poison: { name: 'Vergiftung', color: '#a259ff', icon: '☠️' },
  heat:   { name: 'Hitze', color: '#ff6a2b', icon: '🔥' },
  drowsy: { name: 'Müdigkeit', color: '#7b8cff', icon: '💤' },
};

export interface StatusEnv {
  biome: number; night: number; storm: number; nearFire: boolean; inWater: boolean; inPool: boolean;
  sitting: boolean; shade: boolean; nearLava: boolean; torch: boolean; heatpack: boolean; resting: boolean;
}

/** Eine Ausdauerleiste; Statuseffekte füllen sie von rechts und verkleinern die nutzbare Ausdauer. */
export class StatusSystem {
  v: Record<StatusKey, number> = { injury: 0, hunger: 0, cold: 0, poison: 0, heat: 0, drowsy: 0 };
  /** aktuelle Ausdauer als Anteil der Gesamtleiste (0..1) */
  stamina = 1;
  idle = 0; // Sekunden seit letztem Verbrauch
  energyBoost = 0;

  total() { let t = 0; for (const k of STATUS_ORDER) t += this.v[k]; return t; }
  usable() { return Math.max(0, 1 - this.total()); }
  unconscious() { return this.total() >= 0.999; }
  add(k: StatusKey, d: number) {
    const cap = k === 'hunger' ? BAL.status.hungerCap : k === 'cold' ? BAL.status.coldCap : k === 'heat' ? BAL.status.heatCap : 1;
    this.v[k] = Math.min(cap, Math.max(0, this.v[k] + d));
  }
  reset(keepHunger = 0.25) {
    for (const k of STATUS_ORDER) this.v[k] = 0;
    this.v.hunger = Math.min(this.v.hunger, keepHunger);
    this.stamina = 1; this.idle = 0;
  }
  /** Verbrauch in Ausdauer-Einheiten (0..100). */
  spend(units: number) { this.stamina = Math.max(0, this.stamina - units / BAL.stamina.max); this.idle = 0; }
  staminaUnits() { return this.stamina * BAL.stamina.max; }

  update(dt: number, e: StatusEnv) {
    const S = BAL.status, v = this.v;
    this.add('hunger', S.hungerRate * dt);
    // Kälte
    let coldRate = S.coldBase[e.biome] + e.night * S.coldNight * (e.biome === 3 ? 0.2 : 1) + e.storm * S.coldStorm;
    if (e.biome === 0) coldRate = e.night * S.coldNight * 0.4;
    if (coldRate > 0) this.add('cold', coldRate * dt);
    else this.add('cold', -S.coldDecayWarm * dt);
    if (e.biome <= 1 || e.biome === 3) this.add('cold', -S.coldDecayWarm * dt);
    if (e.nearFire) this.add('cold', -S.coldFire * dt);
    if (e.torch) this.add('cold', -0.004 * dt);
    if (e.heatpack) this.add('cold', -0.03 * dt);
    // Hitze
    if (e.biome === 3 && !e.shade) this.add('heat', S.heatVolcano * dt);
    else this.add('heat', -S.heatDecay * dt);
    if (e.nearLava) this.add('heat', S.heatLava * dt);
    if (e.inWater || e.inPool) this.add('heat', -S.heatWater * dt);
    // Gift/Müdigkeit klingen langsam ab
    this.add('poison', -S.poisonDecay * dt);
    this.add('drowsy', -S.drowsyDecay * dt);
    if (e.nearFire && e.resting) this.add('injury', -S.injuryFire * dt);
    // Ausdauer
    this.idle += dt;
    const max = this.usable();
    if (e.resting && this.idle > BAL.stamina.regenDelay) {
      const rate = ((e.sitting ? BAL.stamina.regenSit : BAL.stamina.regenStand) / BAL.stamina.max) * (this.energyBoost > 0 ? 2.2 : 1);
      this.stamina += rate * dt;
    }
    if (this.energyBoost > 0) this.energyBoost -= dt;
    if (this.stamina > max) this.stamina = max;
  }
}
