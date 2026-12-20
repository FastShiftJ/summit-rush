import RAPIER from '@dimforge/rapier3d-compat';
import { BAL } from '../data/balance';

export { RAPIER };
export class Physics {
  world!: RAPIER.World;
  ready = false;
  private acc = 0;
  async init() {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -BAL.player.gravity, z: 0 });
    this.world.timestep = 1 / 60;
    this.ready = true;
  }
  step(dt: number) {
    if (!this.ready) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= 1 / 60) { this.world.step(); this.acc -= 1 / 60; }
  }
  addTrimesh(pos: Float32Array, idx: Uint32Array): RAPIER.Collider {
    const d = RAPIER.ColliderDesc.trimesh(pos, idx).setFriction(0.9).setRestitution(0.05);
    return this.world.createCollider(d);
  }
  removeCollider(c: RAPIER.Collider) { this.world.removeCollider(c, false); }
  dynamicBall(x: number, y: number, z: number, r: number, vx = 0, vy = 0, vz = 0): RAPIER.RigidBody {
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setLinearDamping(0.25).setAngularDamping(0.8).setCcdEnabled(true));
    this.world.createCollider(RAPIER.ColliderDesc.ball(r).setRestitution(0.25).setFriction(0.9).setDensity(1), b);
    return b;
  }
  dynamicBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, vx = 0, vy = 0, vz = 0): RAPIER.RigidBody {
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setLinearDamping(0.25).setAngularDamping(0.8).setCcdEnabled(true));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setRestitution(0.2).setFriction(0.9).setDensity(1), b);
    return b;
  }
  removeBody(b: RAPIER.RigidBody) { this.world.removeRigidBody(b); }
}
