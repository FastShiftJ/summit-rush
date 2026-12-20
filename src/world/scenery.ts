import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { World, Prop } from './worldgen';
import { makeSuitcase } from '../items/models';
import { hashSeed } from './rng';

function colored(g: THREE.BufferGeometry, hex: number, tx = 0, ty = 0, tz = 0, rx = 0, rz = 0): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const out = g.index ? g.toNonIndexed() : g.clone();
  if (rx) out.rotateX(rx); if (rz) out.rotateZ(rz);
  out.translate(tx, ty, tz);
  const n = out.attributes.position.count; const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  out.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  out.deleteAttribute('uv');
  return out;
}
function merge(parts: THREE.BufferGeometry[]) { const m = mergeGeometries(parts, false)!; m.computeVertexNormals(); return m; }

const geos: Record<string, () => THREE.BufferGeometry> = {
  palm: () => {
    const p: THREE.BufferGeometry[] = [colored(new THREE.CylinderGeometry(0.14, 0.24, 6.2, 6), 0x8a6a45, 0.35, 3.1, 0, 0, -0.1)];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const leaf = new THREE.BoxGeometry(0.5, 0.06, 3.0); leaf.translate(0, 0, 1.5); leaf.rotateX(0.45); leaf.rotateY(a);
      p.push(colored(leaf, i % 2 ? 0x3f8a3a : 0x4c9a41, 0.6, 6.1, 0));
    }
    p.push(colored(new THREE.IcosahedronGeometry(0.25, 0), 0x5b4224, 0.6, 5.95, 0));
    return merge(p);
  },
  jtree: () => {
    const p: THREE.BufferGeometry[] = [colored(new THREE.CylinderGeometry(0.45, 0.8, 7.5, 7), 0x5b4228, 0, 3.75, 0)];
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; p.push(colored(new THREE.ConeGeometry(0.5, 2.6, 5), 0x4d3822, Math.cos(a) * 1.0, 1.0, Math.sin(a) * 1.0, Math.sin(a) * 0.8, -Math.cos(a) * 0.8)); }
    p.push(colored(new THREE.IcosahedronGeometry(3.0, 1), 0x1f6b2a, 0, 8.6, 0));
    p.push(colored(new THREE.IcosahedronGeometry(2.2, 1), 0x2a8036, 1.9, 7.6, 0.8));
    p.push(colored(new THREE.IcosahedronGeometry(2.0, 1), 0x1b5e26, -1.8, 7.9, -1.1));
    return merge(p);
  },
  pine: () => {
    const p: THREE.BufferGeometry[] = [colored(new THREE.CylinderGeometry(0.22, 0.32, 2, 6), 0x4a3524, 0, 1, 0)];
    for (let i = 0; i < 4; i++) { p.push(colored(new THREE.ConeGeometry(2.0 - i * 0.4, 2.6, 7), i % 2 ? 0x2b5a3a : 0x26503a, 0, 2.6 + i * 1.5, 0)); p.push(colored(new THREE.ConeGeometry(1.2 - i * 0.28, 0.9, 7), 0xf4f7fb, 0, 3.4 + i * 1.5, 0)); }
    return merge(p);
  },
  dead: () => {
    const p: THREE.BufferGeometry[] = [colored(new THREE.CylinderGeometry(0.12, 0.3, 4.5, 5), 0x2c2623, 0, 2.25, 0)];
    p.push(colored(new THREE.CylinderGeometry(0.05, 0.1, 2.2, 4), 0x2c2623, 0.7, 3.4, 0, 0, -0.9));
    p.push(colored(new THREE.CylinderGeometry(0.05, 0.1, 1.8, 4), 0x2c2623, -0.6, 3.0, 0.2, 0.2, 0.8));
    p.push(colored(new THREE.CylinderGeometry(0.04, 0.08, 1.4, 4), 0x2c2623, 0.1, 4.2, 0.5, 0.9, 0.2));
    return merge(p);
  },
  bush: () => merge([
    colored(new THREE.IcosahedronGeometry(0.7, 0), 0x2f7d32, 0, 0.5, 0), colored(new THREE.IcosahedronGeometry(0.55, 0), 0x3a8f3a, 0.55, 0.4, 0.2), colored(new THREE.IcosahedronGeometry(0.5, 0), 0x2a6e2e, -0.5, 0.35, -0.25),
  ]),
  rock: () => {
    const g = new THREE.IcosahedronGeometry(1, 1); const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const k = 1 + 0.2 * Math.sin(x * 5.1 + z * 3.7) * Math.cos(y * 4.3 + x * 2.9);
      pos.setXYZ(i, x * k * 1.25, y * k * 0.8, z * k);
    }
    return merge([colored(g, 0xffffff, 0, 0.5, 0)]);
  },
  plank: () => merge([colored(new THREE.BoxGeometry(2.4, 0.12, 0.34), 0x7a5a38, 0, 0.1, 0, 0, 0.12), colored(new THREE.BoxGeometry(1.4, 0.1, 0.3), 0x6c4f31, 0.3, 0.3, 0.5, 0, -0.2)]),
  barrel: () => merge([colored(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 10), 0x7b5230, 0, 0.45, 0), colored(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 10), 0x2e2e2e, 0, 0.2, 0), colored(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 10), 0x2e2e2e, 0, 0.7, 0)]),
  hull: () => {
    const p: THREE.BufferGeometry[] = [colored(new THREE.BoxGeometry(5, 0.3, 1.8), 0x6a4a2a, 0, 0.5, 0, 0, 0.1)];
    for (let i = -2; i <= 2; i++) p.push(colored(new THREE.BoxGeometry(0.16, 1.3, 0.16), 0x59402a, i * 1.0, 1.0, 0.85, 0.25 * Math.sign(i + 0.1), 0), colored(new THREE.BoxGeometry(0.16, 1.0, 0.16), 0x59402a, i * 1.0, 0.9, -0.85, -0.25, 0));
    return merge(p);
  },
};

export class Scenery {
  group = new THREE.Group();
  luggage = new Map<string, { group: THREE.Group; lid: THREE.Group; open: number; opening: boolean; x: number; y: number; z: number }>();
  lavaMat = new THREE.MeshStandardMaterial({ color: 0xff5a14, emissive: 0xff4a00, emissiveIntensity: 1.5, roughness: 0.5 });
  seaMat: THREE.MeshStandardMaterial;
  sea: THREE.Mesh;
  campGroups: { group: THREE.Group; fire: THREE.Group; light: THREE.PointLight; lit: boolean }[] = [];
  private t = 0;

  constructor(private world: World) {
    world.populate();
    const byKind = new Map<string, Prop[]>();
    for (const p of world.props) { if (!byKind.has(p.kind)) byKind.set(p.kind, []); byKind.get(p.kind)!.push(p); }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), e = new THREE.Euler();
    for (const [kind, list] of byKind) {
      const mk = geos[kind]; if (!mk) continue;
      const im = new THREE.InstancedMesh(mk(), mat, list.length);
      im.castShadow = true; im.receiveShadow = true;
      const col = new THREE.Color();
      list.forEach((p, i) => {
        e.set(kind === 'palm' ? (Math.sin(i) * 0.06) : 0, p.ry, 0); q.setFromEuler(e);
        const sc = p.s; s.set(sc, sc * (kind === 'rock' ? 0.8 + (i % 3) * 0.2 : 1), sc);
        m4.compose(new THREE.Vector3(p.x, p.y - (kind === 'rock' ? 0.15 : 0.05), p.z), q, s); im.setMatrixAt(i, m4);
        if (kind === 'rock') {
          const b = world.biomeAt(p.y);
          const base = [0xa8977d, 0x6b6e5b, 0x7e848c, 0x3a3434, 0x8c9096][b];
          col.setHex(base).multiplyScalar(0.85 + ((i * 37) % 10) / 40); im.setColorAt(i, col);
        } else { col.setScalar(0.85 + ((i * 53) % 10) / 30); im.setColorAt(i, col); }
      });
      im.computeBoundingSphere();
      this.group.add(im);
    }
    // Lava + Wasser
    for (const p of world.pools) {
      if (p.kind === 'lava') {
        const g = new THREE.Mesh(new THREE.CircleGeometry(p.r, 16), this.lavaMat); g.rotation.x = -Math.PI / 2; g.position.set(p.x, p.y + 0.08, p.z); this.group.add(g);
        const rim = new THREE.Mesh(new THREE.RingGeometry(p.r, p.r + 0.5, 16), new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 1 })); rim.rotation.x = -Math.PI / 2; rim.position.set(p.x, p.y + 0.09, p.z); this.group.add(rim);
      } else {
        const g = new THREE.Mesh(new THREE.CircleGeometry(p.r, 20), new THREE.MeshStandardMaterial({ color: 0x3aa4d6, roughness: 0.1, transparent: true, opacity: 0.8 })); g.rotation.x = -Math.PI / 2; g.position.set(p.x, p.y + 0.1, p.z); this.group.add(g);
      }
    }
    // Meer
    this.seaMat = new THREE.MeshStandardMaterial({ color: 0x1b7fa3, roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.84 });
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000, 1, 1), this.seaMat);
    this.sea.rotation.x = -Math.PI / 2; this.sea.position.y = 0; this.sea.receiveShadow = true; this.group.add(this.sea);
    // Camps
    for (const c of world.camps) this.campGroups.push(this.makeCamp(c.x, c.y, c.z));
    // Signal-Platz am Gipfel
    const pit = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0x3a3330, roughness: 1 }));
    pit.position.set(world.summit.x, world.summit.y + 0.1, world.summit.z); this.group.add(pit);
    const flag = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.5, 6), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
    flag.position.set(world.summit.x + 1.8, world.summit.y + 2.2, world.summit.z); this.group.add(flag);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), new THREE.MeshStandardMaterial({ color: 0xff8a1f, side: THREE.DoubleSide, emissive: 0x552200 }));
    cloth.position.set(world.summit.x + 2.5, world.summit.y + 3.9, world.summit.z); this.group.add(cloth);
    // Gepäck
    for (const l of world.luggage) {
      const { group, lid } = makeSuitcase(hashSeed(l.id));
      group.position.set(l.x, l.y - 0.02, l.z); group.rotation.y = l.ry; this.group.add(group);
      this.luggage.set(l.id, { group, lid, open: 0, opening: false, x: l.x, y: l.y, z: l.z });
    }
  }

  private makeCamp(x: number, y: number, z: number) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    const stone = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 1, flatShading: true });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; const r = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), stone); r.position.set(Math.cos(a) * 1.0, 0.12, Math.sin(a) * 1.0); r.castShadow = true; g.add(r); }
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 1 });
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.3, 6), wood); l.rotation.z = Math.PI / 2.4; l.rotation.y = i * 1.57; l.position.y = 0.2; l.castShadow = true; g.add(l); }
    const fire = new THREE.Group(); fire.visible = false;
    const fm = new THREE.MeshBasicMaterial({ color: 0xff9a2a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const fm2 = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 8), fm); c1.position.y = 0.9; fire.add(c1);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.1, 8), fm2); c2.position.y = 0.7; fire.add(c2);
    g.add(fire);
    const light = new THREE.PointLight(0xff8a3a, 0, 32, 1.6); light.position.y = 1.2; g.add(light);
    // Bank-Markierung (Banner)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 5), wood); pole.position.set(2.2, 1.5, 0); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), new THREE.MeshStandardMaterial({ color: 0xff8a1f, side: THREE.DoubleSide, emissive: 0x4a2000 })); flag.position.set(2.8, 2.5, 0); g.add(flag);
    this.group.add(g);
    return { group: g, fire, light, lit: false };
  }

  setCampLit(i: number, lit: boolean) { const c = this.campGroups[i]; if (c) { c.lit = lit; c.fire.visible = lit; } }
  openLuggage(id: string) { const l = this.luggage.get(id); if (l) l.opening = true; }
  isOpen(id: string) { const l = this.luggage.get(id); return !!l && l.opening; }

  update(dt: number, cam: THREE.Vector3, night: number) {
    this.t += dt;
    this.sea.position.x = Math.round(cam.x / 50) * 50; this.sea.position.z = Math.round(cam.z / 50) * 50;
    this.sea.position.y = Math.sin(this.t * 0.6) * 0.06;
    this.lavaMat.emissiveIntensity = 1.2 + Math.sin(this.t * 2.1) * 0.35;
    for (const l of this.luggage.values()) {
      if (l.opening && l.open < 1) l.open = Math.min(1, l.open + dt / 0.6);
      l.lid.rotation.x = -l.open * 1.9;
    }
    for (const c of this.campGroups) {
      if (!c.lit) { c.light.intensity = 0; continue; }
      const f = 1 + Math.sin(this.t * 17 + c.group.position.x) * 0.12 + Math.sin(this.t * 31) * 0.08;
      c.fire.scale.set(1, f, 1); c.fire.rotation.y += dt * 2;
      c.light.intensity = (14 + night * 16) * f;
    }
  }
}
