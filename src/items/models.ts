import * as THREE from 'three';
import { ItemId, ITEMS } from '../data/items';

const mat = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, flatShading: true, ...o });
const cache = new Map<string, THREE.Material>();
const M = (c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => { const k = c + JSON.stringify(o); let m = cache.get(k); if (!m) { m = mat(c, o); cache.set(k, m); } return m; };
function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; }

/** Kleine prozedurale Item-Modelle (ca. 0.3 m groß, Ursprung = Boden-Mitte). */
export function makeItemMesh(id: ItemId): THREE.Group {
  const g = new THREE.Group(); const c = ITEMS[id].color;
  const sph = (r: number) => new THREE.IcosahedronGeometry(r, 1);
  switch (id) {
    case 'berry_red': case 'berry_blue': case 'berry_yellow':
      for (const [x, z, y] of [[0, 0, 0.07], [0.09, 0.03, 0.06], [-0.05, 0.08, 0.06], [0.02, -0.08, 0.06]]) g.add(mesh(sph(0.055), M(c), x, y, z));
      break;
    case 'mush_white': case 'mush_brown': case 'mush_purple': case 'mush_orange':
      g.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.14, 6), M(0xe8dcc0), 0, 0.07, 0));
      g.add(mesh(new THREE.SphereGeometry(0.11, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), M(c), 0, 0.14, 0));
      break;
    case 'bar': g.add(mesh(new THREE.BoxGeometry(0.2, 0.04, 0.08), M(c), 0, 0.03, 0)); g.add(mesh(new THREE.BoxGeometry(0.12, 0.045, 0.085), M(0xd9a441), 0, 0.03, 0)); break;
    case 'can': g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10), M(c, { metalness: 0.6 }), 0, 0.06, 0)); g.add(mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 10), M(0xd24b3a), 0, 0.06, 0)); break;
    case 'marshmallow': case 'marshmallow_roasted': g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8), M(c), 0, 0.04, 0)); break;
    case 'rope': { const t = mesh(new THREE.TorusGeometry(0.1, 0.035, 6, 12), M(c), 0, 0.05, 0); t.rotation.x = Math.PI / 2; g.add(t); const t2 = t.clone(); t2.scale.set(0.8, 0.8, 1); t2.position.y = 0.09; g.add(t2); break; }
    case 'piton': g.add(mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.2, 5), M(c, { metalness: 0.8 }), 0, 0.1, 0)); { const r = mesh(new THREE.TorusGeometry(0.03, 0.01, 5, 8), M(c, { metalness: 0.8 }), 0, 0.21, 0); g.add(r); } break;
    case 'rope_launcher': g.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.2), M(c), 0, 0.08, 0)); { const b = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), M(0x333a44), 0, 0.12, -0.1); b.rotation.x = Math.PI / 2; g.add(b); } break;
    case 'chalk': g.add(mesh(new THREE.BoxGeometry(0.1, 0.08, 0.1), M(0xf4f4f4), 0, 0.04, 0)); g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 8), M(0xdddddd), 0, 0.09, 0)); break;
    case 'bandage': { const r = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), M(c), 0, 0.03, 0); g.add(r); g.add(mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.02, 10), M(0xd34040), 0, 0.03, 0)); break; }
    case 'medkit': g.add(mesh(new THREE.BoxGeometry(0.26, 0.17, 0.1), M(c), 0, 0.09, 0)); g.add(mesh(new THREE.BoxGeometry(0.1, 0.03, 0.105), M(0xffffff), 0, 0.09, 0)); g.add(mesh(new THREE.BoxGeometry(0.03, 0.1, 0.105), M(0xffffff), 0, 0.09, 0)); break;
    case 'antidote': g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), M(0xdddddd), 0, 0.13, 0)); g.add(mesh(sph(0.075), M(c, { transparent: true, opacity: 0.9 }), 0, 0.075, 0)); break;
    case 'heatpack': g.add(mesh(new THREE.BoxGeometry(0.16, 0.025, 0.1), M(c, { emissive: 0xff5a10, emissiveIntensity: 0.4 }), 0, 0.02, 0)); break;
    case 'torch': g.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.34, 6), M(c), 0, 0.17, 0)); g.add(mesh(new THREE.ConeGeometry(0.05, 0.12, 6), M(0xff9d2e, { emissive: 0xff7a00, emissiveIntensity: 1.4 }), 0, 0.4, 0)); break;
    case 'compass': g.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), M(c, { metalness: 0.6 }), 0, 0.02, 0)); g.add(mesh(new THREE.BoxGeometry(0.01, 0.01, 0.1), M(0xd22), 0, 0.04, 0)); break;
    case 'binoculars': g.add(mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 8), M(c), -0.05, 0.05, 0)); g.add(mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 8), M(c), 0.05, 0.05, 0)); g.children.forEach((o) => (o.rotation.x = Math.PI / 2)); break;
    case 'flare': g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), M(c, { emissive: 0x550000, emissiveIntensity: 0.8 }), 0, 0.13, 0)); g.add(mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 8), M(0x222222), 0, 0.27, 0)); break;
    case 'totem': g.add(mesh(new THREE.BoxGeometry(0.1, 0.24, 0.1), M(c, { emissive: 0x805a00, emissiveIntensity: 0.6 }), 0, 0.12, 0)); g.add(mesh(sph(0.07), M(0xffe08a, { emissive: 0xa07a00, emissiveIntensity: 0.8 }), 0, 0.28, 0)); break;
  }
  return g;
}

export function makeSuitcase(seedN: number): { group: THREE.Group; lid: THREE.Group } {
  const cols = [0x9b4a2a, 0x2f5d8a, 0x6b6b3a, 0x7a3b5e, 0x3c6b4f, 0xa8741e];
  const c = cols[seedN % cols.length];
  const g = new THREE.Group();
  const body = mesh(new THREE.BoxGeometry(0.9, 0.35, 0.55), M(c), 0, 0.175, 0); body.receiveShadow = true; g.add(body);
  g.add(mesh(new THREE.BoxGeometry(0.92, 0.04, 0.12), M(0x2b2b2b), 0, 0.2, 0.0));
  const lid = new THREE.Group(); lid.position.set(0, 0.35, -0.275);
  const lidMesh = mesh(new THREE.BoxGeometry(0.9, 0.12, 0.55), M(c), 0, 0.06, 0.275); lid.add(lidMesh);
  lid.add(mesh(new THREE.BoxGeometry(0.2, 0.04, 0.05), M(0xc9c9c9, { metalness: 0.7 }), 0, 0.12, 0.55));
  g.add(lid);
  g.add(mesh(new THREE.TorusGeometry(0.1, 0.015, 5, 8, Math.PI), M(0x1d1d1d), 0, 0.5, 0.0));
  return { group: g, lid };
}
