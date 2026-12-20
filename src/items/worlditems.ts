import * as THREE from 'three';
import { ItemId } from '../data/items';
import { makeItemMesh } from './models';
import { Physics, RAPIER } from '../world/physics';
import { BAL } from '../data/balance';

export interface WItem {
  id: string; type: ItemId; mesh: THREE.Group; pos: THREE.Vector3; target: THREE.Vector3;
  owner: string | null; body: RAPIER.RigidBody | null; settled: boolean; age: number; still: number; spin: number; bob: number;
}

/** Items in der Welt: Besitzer simuliert Physik (Rapier), andere interpolieren. Ruhende Items sind statisch. */
export class WorldItems {
  items = new Map<string, WItem>();
  group = new THREE.Group();
  constructor(private physics: Physics | null, private myId: () => string) {}

  spawn(id: string, type: ItemId, x: number, y: number, z: number, opts: { vel?: THREE.Vector3; owner?: string | null; settled?: boolean } = {}) {
    if (this.items.has(id)) return this.items.get(id)!;
    const mesh = makeItemMesh(type); mesh.position.set(x, y, z); this.group.add(mesh);
    const it: WItem = { id, type, mesh, pos: new THREE.Vector3(x, y, z), target: new THREE.Vector3(x, y, z), owner: opts.owner ?? null, body: null, settled: !!opts.settled, age: 0, still: 0, spin: Math.random() * 6, bob: Math.random() * 6 };
    this.items.set(id, it);
    if (!it.settled && it.owner === this.myId() && this.physics?.ready) {
      const v = opts.vel || new THREE.Vector3();
      it.body = this.physics.dynamicBall(x, y + 0.12, z, 0.14, v.x, v.y, v.z);
      it.body.setAngvel({ x: Math.random() * 4, y: Math.random() * 4, z: Math.random() * 4 }, true);
    } else if (!it.settled && it.owner !== this.myId()) { /* Remote-Sim: Position kommt per Netz */ }
    else it.settled = true;
    return it;
  }
  remove(id: string) {
    const it = this.items.get(id); if (!it) return;
    if (it.body && this.physics?.ready) this.physics.removeBody(it.body);
    this.group.remove(it.mesh); this.items.delete(id);
  }
  /** Position von Fremd-Simulation (Besitzer) */
  remote(id: string, x: number, y: number, z: number, rest = false) {
    const it = this.items.get(id); if (!it || it.body) return;
    it.target.set(x, y, z); if (rest) { it.settled = true; it.pos.copy(it.target); }
  }
  nearest(p: THREE.Vector3, range: number, dir?: THREE.Vector3, eye?: THREE.Vector3): WItem | null {
    let best: WItem | null = null, bs = 1e9;
    for (const it of this.items.values()) {
      const d = it.pos.distanceTo(p); if (d > range) continue;
      let score = d;
      if (dir && eye) { const to = it.pos.clone().sub(eye).normalize(); score -= Math.max(0, to.dot(dir)) * 1.6; }
      if (score < bs) { bs = score; best = it; }
    }
    return best;
  }
  /** Bewegte, selbst simulierte Items (zum Senden) und Ruhe-Ereignisse. */
  update(dt: number, t: number, outMoving: [string, number, number, number][], outRest: WItem[]) {
    for (const it of this.items.values()) {
      it.age += dt;
      if (it.body) {
        const tr = it.body.translation(); const r = it.body.rotation();
        it.pos.set(tr.x, tr.y, tr.z); it.mesh.position.copy(it.pos); it.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        const v = it.body.linvel(); const sp = Math.hypot(v.x, v.y, v.z);
        it.still = sp < 0.15 ? it.still + dt : 0;
        if (it.pos.y < -9 || it.age > 40) { outRest.push(it); this.physics!.removeBody(it.body); it.body = null; it.settled = true; continue; }
        if (it.still > 0.8 || it.age > BAL.items.settleTime) {
          this.physics!.removeBody(it.body); it.body = null; it.settled = true;
          it.mesh.quaternion.identity(); it.pos.y -= 0.12; outRest.push(it);
        } else if (outMoving.length < 8) outMoving.push([it.id, +tr.x.toFixed(2), +tr.y.toFixed(2), +tr.z.toFixed(2)]);
      } else if (!it.settled) {
        it.pos.lerp(it.target, Math.min(1, 14 * dt)); it.mesh.position.copy(it.pos);
        if (it.age > 60) it.settled = true;
      } else {
        it.bob += dt; it.spin += dt * 0.9;
        it.mesh.position.set(it.pos.x, it.pos.y + 0.12 + Math.sin(it.bob * 2) * 0.03, it.pos.z); it.mesh.rotation.y = it.spin; it.mesh.rotation.x = 0; it.mesh.rotation.z = 0;
      }
    }
    void t;
  }
}
