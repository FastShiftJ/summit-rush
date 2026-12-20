import * as THREE from 'three';
import { World, MAT, V3 } from '../world/worldgen';
import { BAL } from '../data/balance';
import { StatusSystem } from '../status/status';

export type Mode = 'ground' | 'air' | 'swim' | 'climb' | 'rope' | 'ko' | 'dead';
export interface Input { fwd: number; right: number; jump: boolean; sprint: boolean; grab: boolean; sit: boolean }
export interface Rope {
  id: string; x: number; z: number; top: number; bottom: number; edge: boolean;
  sx: number; sz: number; fx: number; fz: number;
}
export interface CtrlEnv {
  world: World; status: StatusSystem; ropes: Rope[]; pitons: V3[];
  others: THREE.Vector3[];   // Positionen (Füße) anderer lebender Spieler
  chalk: boolean; storm: number; assist: number; // 0..1 gehaltene Hand
}
export interface CtrlEvents {
  land(h: number, water: boolean): void; grab(): void; leap(): void; step(surf: number): void; slip(): void; crumble(): void;
}

const R = BAL.player.radius;
const OFFS = [0.35, 0.9, 1.45];
const SLOPE_COS = Math.cos((BAL.player.slopeLimitDeg * Math.PI) / 180);
const tmpG: V3 = { x: 0, y: 0, z: 0 };
const up = new THREE.Vector3(0, 1, 0);

export class PlayerController {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0; pitch = 0;
  bodyYaw = 0;                 // Blickrichtung des Körpers (beim Klettern zur Wand)
  mode: Mode = 'air';
  grabN = new THREE.Vector3(0, 0, 1);
  grabMat: number = MAT.ROCK;
  rope: Rope | null = null;
  sitting = false;
  sprinting = false;
  onPiton = false;
  fallTop = 0;
  regrab = 0;
  grounded = false;
  groundN = new THREE.Vector3(0, 1, 0);
  moveAmt = 0;                 // 0..1 Bewegungsintensität für Animation
  climbDir = new THREE.Vector2();
  stepAcc = 0;
  topReached = 0;
  why = '';
  ev!: CtrlEvents;
  private upT = new THREE.Vector3();
  private rightT = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private chest = new THREE.Vector3();
  private slipT = 0;

  teleport(p: THREE.Vector3) { this.pos.copy(p); this.vel.set(0, 0, 0); this.mode = 'air'; this.fallTop = p.y; this.rope = null; this.sitting = false; }
  eye(out: THREE.Vector3) { return out.set(this.pos.x, this.pos.y + (this.mode === 'climb' || this.mode === 'rope' ? 1.5 : this.sitting ? 1.0 : BAL.player.eye), this.pos.z); }
  forward(out: THREE.Vector3) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  update(dt: number, inp: Input, env: CtrlEnv) {
    if (this.mode === 'ko' || this.mode === 'dead') return;
    const maxStep = 0.22;
    const spd = this.vel.length() + (this.mode === 'climb' ? 2 : 0);
    const n = Math.min(6, Math.max(1, Math.ceil((spd * dt) / maxStep)));
    const h = dt / n;
    let jumpEdge = inp.jump;
    for (let i = 0; i < n; i++) {
      this.step(h, { ...inp, jump: jumpEdge }, env);
      jumpEdge = false;
      if ((this.mode as Mode) === 'ko' || (this.mode as Mode) === 'dead') break;
    }
    this.regrab = Math.max(0, this.regrab - dt);
  }

  // ------------------------------------------------------------------
  private resolve(env: CtrlEnv, offs = OFFS) {
    const w = env.world;
    this.grounded = false;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (let si = 0; si < offs.length; si++) {
        const cy = this.pos.y + offs[si];
        const d = w.sdf(this.pos.x, cy, this.pos.z) - R;
        if (d < -0.002) {
          w.grad(this.pos.x, cy, this.pos.z, tmpG);
          this.pos.x += tmpG.x * -d; this.pos.y += tmpG.y * -d; this.pos.z += tmpG.z * -d;
          const vn = this.vel.x * tmpG.x + this.vel.y * tmpG.y + this.vel.z * tmpG.z;
          if (vn < 0) { this.vel.x -= tmpG.x * vn; this.vel.y -= tmpG.y * vn; this.vel.z -= tmpG.z * vn; }
          moved = true;
        }
      }
      // Andere Spieler als Kugeln (aufeinander klettern/stehen)
      for (const o of env.others) {
        for (let a = 0; a < offs.length; a++) for (let b = 0; b < 3; b++) {
          const ax = this.pos.x, ay = this.pos.y + offs[a], az = this.pos.z;
          const bx = o.x, by = o.y + OFFS[b], bz = o.z;
          let dx = ax - bx, dy = ay - by, dz = az - bz; const l = Math.hypot(dx, dy, dz);
          const minD = R + 0.38;
          if (l < minD && l > 1e-4) {
            const push = minD - l; dx /= l; dy /= l; dz /= l;
            this.pos.x += dx * push * 0.9; this.pos.y += dy * push * 0.9; this.pos.z += dz * push * 0.9; moved = true;
            if (dy > 0.6 && this.vel.y < 0) this.vel.y = 0;
            if (dy > 0.6) this.grounded = true;
          }
        }
      }
      if (!moved) break;
    }
    // Bodenprobe
    const cy = this.pos.y + OFFS[0];
    const sd = w.sdf(this.pos.x, cy, this.pos.z) - R;
    if (sd < 0.07) {
      w.grad(this.pos.x, cy, this.pos.z, tmpG);
      if (tmpG.y > SLOPE_COS) { this.grounded = true; this.groundN.set(tmpG.x, tmpG.y, tmpG.z); }
    }
  }

  private waterDepth() { return -(this.pos.y + 0.8); }

  private input(inp: Input, out: THREE.Vector3) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    out.set(-s * inp.fwd + c * inp.right, 0, -c * inp.fwd - s * inp.right);
    return out;
  }

  private tryGrab(env: CtrlEnv): boolean {
    const w = env.world;
    // Seil zuerst
    const cx = this.pos.x, cz = this.pos.z, cyy = this.pos.y + 1.2;
    for (const r of env.ropes) {
      if (Math.hypot(cx - r.x, cz - r.z) < 1.0 && cyy > r.bottom - 0.3 && cyy < r.top + 0.5) {
        this.rope = r; this.mode = 'rope'; this.vel.set(0, 0, 0); this.ev.grab(); return true;
      }
    }
    const hx = -Math.sin(this.yaw), hz = -Math.cos(this.yaw);
    const fwd = this.forward(this.tmp);
    const probes: [number, number, number][] = [
      [this.pos.x + hx * 0.6, this.pos.y + 1.15, this.pos.z + hz * 0.6],
      [this.pos.x + hx * 0.6, this.pos.y + 1.6, this.pos.z + hz * 0.6],
      [this.pos.x + fwd.x * 0.85, this.pos.y + 1.4 + fwd.y * 0.85, this.pos.z + fwd.z * 0.85],
    ];
    let best = 1e9, bi = -1;
    for (let i = 0; i < probes.length; i++) {
      const s = w.sdf(probes[i][0], probes[i][1], probes[i][2]);
      if (s < best) { best = s; bi = i; }
    }
    if (best > BAL.climb.grabProbe || bi < 0) return false;
    const p = probes[bi];
    w.grad(p[0], p[1], p[2], tmpG);
    if (tmpG.y > 0.74) return false; // zu flach – einfach laufen
    // der Wand zugewandt?
    if (tmpG.x * hx + tmpG.z * hz > -0.15 && tmpG.x * fwd.x + tmpG.y * fwd.y + tmpG.z * fwd.z > -0.15) return false;
    this.grabN.set(tmpG.x, tmpG.y, tmpG.z);
    // Aufprall-Kosten beim Greifen im Fall
    if (this.mode === 'air' && this.vel.y < -8) env.status.spend(Math.min(55, (-this.vel.y - 8) * 2.2));
    this.mode = 'climb'; this.vel.set(0, 0, 0); this.rope = null; this.sitting = false;
    this.ev.grab();
    return true;
  }

  private step(dt: number, inp: Input, env: CtrlEnv) {
    const w = env.world, st = env.status, P = BAL.player, C = BAL.climb, SB = BAL.stamina;
    const d = this.input(inp, this.tmp2);
    const inLen = Math.min(1, Math.hypot(inp.fwd, inp.right));
    this.moveAmt = inLen;
    this.sprinting = false;

    if (this.mode === 'climb') return this.climbStep(dt, inp, env);
    if (this.mode === 'rope') return this.ropeStep(dt, inp, env);

    // Greifen (am Boden oder in der Luft) bei gehaltener Maustaste
    if (inp.grab && this.regrab <= 0 && st.stamina > 0.02 && this.mode !== 'swim' && this.tryGrab(env)) return;

    if (this.mode === 'swim') {
      this.vel.multiplyScalar(Math.max(0, 1 - 3.2 * dt));
      const depth = this.waterDepth();
      this.vel.x += d.x * P.swim * 6 * dt; this.vel.z += d.z * P.swim * 6 * dt;
      this.vel.y += (depth > 0.1 ? 16 : depth > -0.2 ? 4 : -6) * dt;
      if (inp.jump) this.vel.y += 6 * dt * 10 * 0.2;
      this.pos.addScaledVector(this.vel, dt);
      this.resolve(env);
      if (depth < 0 && this.grounded) { this.mode = 'ground'; } else if (depth < -0.15) { this.mode = 'air'; this.fallTop = this.pos.y; }
      return;
    }

    if (this.mode === 'ground') {
      if (inp.jump && this.grounded && !this.sitting) {
        this.vel.y = P.jump; this.mode = 'air'; this.fallTop = this.pos.y; this.grounded = false;
      } else {
        if (inp.sit && this.grounded && inLen < 0.1) this.sitting = !this.sitting;
        if (inLen > 0.1 || inp.jump) this.sitting = false;
        let speed = this.sitting ? 0 : P.walk;
        if (inp.sprint && st.stamina > 0.01 && inLen > 0.1 && !this.sitting) { speed = P.sprint; this.sprinting = true; st.spend(SB.sprint * dt * inLen); }
        if (st.v.drowsy > 0.05) speed *= 1 - st.v.drowsy * 0.5;
        if (this.waterDepth() > -0.9) speed *= 0.75;
        const gN = this.groundN;
        const tx = d.x * speed, tz = d.z * speed;
        let ty = 0;
        if (this.grounded) { ty = -(gN.x * tx + gN.z * tz) / Math.max(0.2, gN.y); }
        const a = P.accelGround * dt;
        this.vel.x += Math.max(-a, Math.min(a, tx - this.vel.x));
        this.vel.z += Math.max(-a, Math.min(a, tz - this.vel.z));
        this.vel.y = this.grounded ? ty - 1.5 : this.vel.y - P.gravity * dt;
        this.stepAcc += Math.hypot(this.vel.x, this.vel.z) * dt;
        const stride = this.sprinting ? 3.1 : 2.2;
        if (this.stepAcc > stride) { this.stepAcc = 0; if (this.grounded) this.ev.step(this.sprinting ? 1 : 0); }
      }
      this.pos.addScaledVector(this.vel, dt);
      const wasG = this.grounded;
      this.resolve(env);
      if (!this.grounded && this.vel.y <= 0.1 && wasG) {
        // am Boden haften (Rampen) – sonst Luftmodus
        const cy = this.pos.y + OFFS[0];
        const gap = w.sdf(this.pos.x, cy, this.pos.z) - R;
        if (gap < 0.32) { this.pos.y -= gap; this.resolve(env); }
      }
      if (!this.grounded) { this.mode = 'air'; this.fallTop = this.pos.y; }
      if (this.waterDepth() > 0) { this.mode = 'swim'; this.sitting = false; }
      return;
    }

    // ---- Luft ----
    this.fallTop = Math.max(this.fallTop, this.pos.y);
    const a = P.accelAir * dt;
    const spd = P.walk;
    this.vel.x += Math.max(-a, Math.min(a, d.x * spd - this.vel.x)) * (inLen > 0.05 ? 1 : 0);
    this.vel.z += Math.max(-a, Math.min(a, d.z * spd - this.vel.z)) * (inLen > 0.05 ? 1 : 0);
    this.vel.y -= P.gravity * dt;
    if (this.vel.y < -60) this.vel.y = -60;
    this.pos.addScaledVector(this.vel, dt);
    const touching = this.vel.lengthSq();
    this.resolve(env);
    void touching;
    if (this.waterDepth() > 0.1) {
      const h = this.fallTop - this.pos.y; this.mode = 'swim'; this.ev.land(h, true); return;
    }
    if (this.grounded && this.vel.y <= 0.5) {
      const h = this.fallTop - this.pos.y;
      this.mode = 'ground'; this.vel.x *= 0.5; this.vel.z *= 0.5;
      this.ev.land(h, false);
      this.fallTop = this.pos.y;
    } else if (this.grounded === false) {
      // an steilen Flächen rutschen: Reibung
      const cy = this.pos.y + OFFS[0];
      if (w.sdf(this.pos.x, cy, this.pos.z) - R < 0.06) { this.vel.x *= 1 - 0.8 * dt; this.vel.z *= 1 - 0.8 * dt; }
    }
  }

  // ------------------------------------------------------------------
  private climbStep(dt: number, inp: Input, env: CtrlEnv) {
    const w = env.world, st = env.status, C = BAL.climb, SB = BAL.stamina;
    const chest = this.chest.set(this.pos.x, this.pos.y + 1.15, this.pos.z);
    const sd = w.sdf(chest.x, chest.y, chest.z);
    w.grad(chest.x, chest.y, chest.z, tmpG);
    const g = this.tmp.set(tmpG.x, tmpG.y, tmpG.z);
    const hdir = this.tmp2.set(-this.grabN.x, 0, -this.grabN.z);
    // Wand verloren → Mantle über Kante oder Absturz
    if (sd > 0.95) {
      if (inp.fwd > 0.2 && hdir.lengthSq() > 0.01) {
        hdir.normalize();
        const ox = chest.x + hdir.x * 0.55, oz = chest.z + hdir.z * 0.55;
        const hit = w.raycast(ox, chest.y + 0.6, oz, 0, -1, 0, 2.4);
        if (hit && hit.ny > 0.6) { this.pos.set(hit.x, hit.y + 0.05, hit.z); this.mode = 'ground'; this.vel.set(hdir.x * 1.2, 0, hdir.z * 1.2); this.ev.step(0); return; }
      }
      this.why = 'sd>0.95 ' + sd.toFixed(2); this.mode = 'air'; this.fallTop = this.pos.y; this.regrab = 0.1; return;
    }
    this.grabN.lerp(g, 1 - Math.exp(-14 * dt)).normalize();
    const n = this.grabN;
    if (n.y > 0.74) { this.why = 'flat'; this.mode = 'ground'; this.vel.set(0, 0, 0); return; }
    // Oberfläche an der Brust
    const px = chest.x - g.x * sd, py = chest.y - g.y * sd, pz = chest.z - g.z * sd;
    this.grabMat = w.materialAt(px, py, pz, n.y);
    this.bodyYaw = Math.atan2(n.x, n.z);
    // Tangentialbasis
    const upT = this.upT.copy(up).addScaledVector(n, -n.y);
    if (upT.lengthSq() < 0.05) {
      const f = this.forward(this.tmp2); f.y = 0; upT.copy(f).addScaledVector(n, -f.dot(n));
      if (n.y < 0) upT.negate();
    }
    upT.normalize();
    const rightT = this.rightT.crossVectors(this.tmp2.copy(n).negate(), upT).normalize();
    // Eingabe
    let f = inp.fwd, r = inp.right;
    const il = Math.hypot(f, r); if (il > 1) { f /= il; r /= il; }
    this.moveAmt = Math.min(1, il);
    this.climbDir.set(r, f);
    // Kosten
    let mult = 1;
    const mat = this.grabMat;
    if (mat === MAT.ICE) mult *= SB.iceMult; else if (mat === MAT.VINE) mult *= SB.vineMult; else if (mat === MAT.CRUMBLY) mult *= SB.crumblyMult;
    mult *= 1 + SB.overhangMult * Math.max(0, -n.y);
    if (env.chalk) mult *= SB.chalkMult;
    if (env.storm > 0.2) mult *= 1 + (SB.stormMult - 1) * env.storm;
    if (st.v.drowsy > 0.05) mult *= 1 + (SB.drowsyMult - 1) * Math.min(1, st.v.drowsy * 3);
    // Haken in der Nähe?
    this.onPiton = false;
    for (const p of env.pitons) if (Math.hypot(p.x - chest.x, p.y - chest.y, p.z - chest.z) < C.pitonReach) { this.onPiton = true; break; }
    const assist = env.assist;
    let cost = (SB.hang + (SB.move - SB.hang) * this.moveAmt) * mult;
    if (this.onPiton) cost = 0;
    cost *= 1 - 0.92 * assist;
    st.spend(cost * dt);
    if (st.stamina <= 0 || !inp.grab) {
      if (st.stamina <= 0) this.ev.slip();
      this.why = 'release grab=' + inp.grab + ' st=' + st.stamina; this.release(env); return;
    }
    // Brüchiger Fels
    if (mat === MAT.CRUMBLY && this.moveAmt > 0.3 && Math.random() < C.crumbleChance * dt) { this.ev.crumble(); this.release(env); return; }
    // Bewegung
    let speed = C.speed * (1 + 0.4 * assist);
    if (st.v.drowsy > 0.05) speed *= 1 - st.v.drowsy * 0.4;
    const move = this.tmp2.set(0, 0, 0).addScaledVector(upT, f * speed).addScaledVector(rightT, r * speed * 0.85);
    if (mat === MAT.ICE && !this.onPiton) { // rutschig
      move.addScaledVector(upT, -C.iceSlide * (f > 0.5 ? 1.0 : 1.3));
    }
    if (env.assist > 0) move.addScaledVector(upT, 0.6 * assist);
    this.pos.addScaledVector(move, dt);
    // Leap / Hechtsprung
    if (inp.jump) {
      const need = SB.leap * (mult > 1 ? 1 + (mult - 1) * 0.3 : 1);
      if (st.staminaUnits() > 4) {
        st.spend(need);
        this.vel.copy(upT).multiplyScalar(C.leapSpeed * (0.6 + 0.4 * Math.min(1, st.staminaUnits() / 20 + 0.4)))
          .addScaledVector(rightT, r * C.leapSide).addScaledVector(n, 1.4);
        this.mode = 'air'; this.fallTop = this.pos.y; this.regrab = C.regrabDelay; this.ev.leap(); return;
      }
    }
    // Zur Wand zurückziehen (Abstand halten)
    for (let i = 0; i < 2; i++) {
      const c2y = this.pos.y + 1.15;
      const s2 = w.sdf(this.pos.x, c2y, this.pos.z);
      w.grad(this.pos.x, c2y, this.pos.z, tmpG);
      const corr = Math.max(-4 * dt, Math.min(4 * dt, s2 - C.hangDist));
      this.pos.x -= tmpG.x * corr; this.pos.y -= tmpG.y * corr; this.pos.z -= tmpG.z * corr;
    }
    this.vel.set(0, 0, 0);
    this.resolve(env, [OFFS[0], OFFS[2]]);
    if (this.grounded && inp.fwd <= 0.1) { /* Füße stehen auf Sims */ }
  }

  release(env: CtrlEnv) {
    this.vel.copy(this.grabN).multiplyScalar(0.6);
    this.mode = 'air'; this.fallTop = this.pos.y; this.regrab = 0.25; this.rope = null;
    this.resolve(env);
    if (this.grounded) { this.mode = 'ground'; this.vel.set(0, 0, 0); }
  }

  private ropeStep(dt: number, inp: Input, env: CtrlEnv) {
    const r = this.rope!, st = env.status, SB = BAL.stamina, C = BAL.climb;
    if (!env.ropes.includes(r)) { this.mode = 'air'; this.fallTop = this.pos.y; this.rope = null; return; }
    this.bodyYaw = Math.atan2(-r.fx, -r.fz);
    const f = inp.fwd;
    this.moveAmt = Math.abs(f); this.climbDir.set(0, f);
    const sp = C.ropeSpeed * (f > 0 ? 1 : 1.3);
    this.pos.y += f * sp * dt * (1 + 0.4 * env.assist);
    this.pos.y = Math.max(r.bottom - 1.0, Math.min(r.top - 0.9, this.pos.y));
    this.pos.x += (r.x - this.pos.x) * Math.min(1, 12 * dt);
    this.pos.z += (r.z - this.pos.z) * Math.min(1, 12 * dt);
    const cost = (SB.hang * 0.5 + SB.move * Math.abs(f) * 0.6) * SB.ropeMult * (env.chalk ? SB.chalkMult : 1) * (1 - 0.92 * env.assist);
    st.spend(cost * dt);
    this.vel.set(0, 0, 0);
    if (st.stamina <= 0 || !inp.grab) { this.rope = null; this.mode = 'air'; this.fallTop = this.pos.y; this.regrab = 0.25; return; }
    if (inp.jump) { this.rope = null; this.mode = 'air'; this.fallTop = this.pos.y; this.vel.set(-r.fx * 2.5, 6.5, -r.fz * 2.5); this.regrab = 0.3; this.ev.leap(); return; }
    // Oben angekommen
    if (this.pos.y >= r.top - 0.95 && f > 0.2) {
      this.rope = null;
      if (r.edge) { this.pos.set(r.sx, r.top + 0.05, r.sz); this.mode = 'ground'; this.vel.set(r.fx * 1.5, 0, r.fz * 1.5); }
      else { this.mode = 'air'; this.fallTop = this.pos.y; this.regrab = 0; this.yaw = Math.atan2(-r.fx, -r.fz); }
    }
  }
}
