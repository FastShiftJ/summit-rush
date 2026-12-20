import * as THREE from 'three';
import { Physics, RAPIER } from '../world/physics';

/** Einfache Rapier-Ragdoll (Torso, Kopf, 2 Arme, 2 Beine) – nur lokal für den eigenen Sturz. */
export class Ragdoll {
  group = new THREE.Group();
  bodies: RAPIER.RigidBody[] = [];
  private joints: RAPIER.ImpulseJoint[] = [];
  private meshes: THREE.Mesh[] = [];
  torso: RAPIER.RigidBody;

  constructor(private ph: Physics, pos: THREE.Vector3, vel: THREE.Vector3, yaw: number, color: number) {
    const W = ph.world;
    const shirt = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf0c08a, flatShading: true, roughness: 0.8 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2d3748, flatShading: true, roughness: 0.8 });
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const add = (ox: number, oy: number, oz: number, hx: number, hy: number, hz: number, mat: THREE.Material, round = false) => {
      const o = new THREE.Vector3(ox, oy, oz).applyQuaternion(q);
      const rb = W.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x + o.x, pos.y + o.y, pos.z + o.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinvel(vel.x, vel.y, vel.z).setLinearDamping(0.15).setAngularDamping(0.7).setCcdEnabled(true));
      W.createCollider(round ? RAPIER.ColliderDesc.ball(hx).setDensity(1.2).setFriction(1).setRestitution(0.1) : RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(1).setFriction(1).setRestitution(0.1), rb);
      const m = new THREE.Mesh(round ? new THREE.IcosahedronGeometry(hx, 1) : new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat); m.castShadow = true;
      this.group.add(m); this.meshes.push(m); this.bodies.push(rb);
      return rb;
    };
    const torso = add(0, 1.2, 0, 0.26, 0.31, 0.15, shirt);
    const head = add(0, 1.78, 0, 0.19, 0, 0, skin, true);
    const aL = add(-0.42, 1.25, 0, 0.07, 0.29, 0.07, skin), aR = add(0.42, 1.25, 0, 0.07, 0.29, 0.07, skin);
    const lL = add(-0.13, 0.45, 0, 0.085, 0.44, 0.085, pants), lR = add(0.13, 0.45, 0, 0.085, 0.44, 0.085, pants);
    const J = (a: RAPIER.RigidBody, b: RAPIER.RigidBody, ax: number, ay: number, az: number, bx: number, by: number, bz: number) =>
      this.joints.push(W.createImpulseJoint(RAPIER.JointData.spherical({ x: ax, y: ay, z: az }, { x: bx, y: by, z: bz }), a, b, true));
    J(torso, head, 0, 0.31, 0, 0, -0.2, 0);
    J(torso, aL, -0.28, 0.27, 0, 0, 0.27, 0); J(torso, aR, 0.28, 0.27, 0, 0, 0.27, 0);
    J(torso, lL, -0.13, -0.31, 0, 0, 0.42, 0); J(torso, lR, 0.13, -0.31, 0, 0, 0.42, 0);
    this.torso = torso;
    // Anfangsdrall
    torso.applyTorqueImpulse({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5), z: (Math.random() - 0.5) * 2 }, true);
  }
  position(out: THREE.Vector3) { const t = this.torso.translation(); return out.set(t.x, t.y, t.z); }
  velocity(out: THREE.Vector3) { const v = this.torso.linvel(); return out.set(v.x, v.y, v.z); }
  update() {
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i], m = this.meshes[i]; const t = b.translation(), r = b.rotation();
      m.position.set(t.x, t.y, t.z); m.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
  dispose() { for (const b of this.bodies) this.ph.removeBody(b); this.bodies = []; this.group.removeFromParent(); for (const m of this.meshes) m.geometry.dispose(); }
}
