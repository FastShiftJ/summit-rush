import * as THREE from 'three';
import { BAL, Quality } from '../data/balance';
import { Physics, RAPIER } from './physics';

interface Chunk {
  cx: number; cz: number; mesh: THREE.Mesh;
  pos: Float32Array; idx: Uint32Array; center: THREE.Vector3;
  collider?: RAPIER.Collider;
}

/** Streamt Terrain-Chunks (Surface-Nets in Web-Workern) und verwaltet Physik-Collider im Nahbereich. */
export class Terrain {
  group = new THREE.Group();
  material = makeTerrainMaterial();
  chunks = new Map<string, Chunk>();
  private workers: Worker[] = [];
  private inflight: number[] = [];
  private pending = new Set<string>();
  private done = new Set<string>();
  private wanted: { cx: number; cz: number }[] = [];
  private gen = 0;
  private cells: number;
  far: number;
  private total = 0;
  private workersReady = 0;

  constructor(private seed: string, quality: Quality, private physics: Physics | null, outerR: number) {
    this.cells = BAL.quality[quality].cells;
    this.far = BAL.quality[quality].far;
    const R = Math.ceil((outerR + 20) / BAL.world.chunk);
    const S = BAL.world.chunk;
    for (let cx = -R; cx < R; cx++) for (let cz = -R; cz < R; cz++) {
      const mx = (cx + 0.5) * S, mz = (cz + 0.5) * S;
      if (Math.hypot(mx, mz) < outerR + S * 0.9) this.wanted.push({ cx, cz });
    }
    this.total = this.wanted.length;
    const nw = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
    for (let i = 0; i < nw; i++) {
      const w = new Worker(new URL('./meshWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e) => this.onMsg(i, e.data);
      w.postMessage({ type: 'init', seed });
      this.workers.push(w); this.inflight.push(0);
    }
  }

  private key(cx: number, cz: number) { return cx + ',' + cz; }

  private onMsg(wi: number, m: any) {
    if (m.type === 'ready') { this.workersReady++; return; }
    if (m.type !== 'chunk') return;
    this.inflight[wi]--;
    const k = this.key(m.cx, m.cz);
    this.pending.delete(k); this.done.add(k);
    if (m.empty) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(m.col, 3));
    g.setIndex(new THREE.BufferAttribute(m.idx, 1));
    const box = new THREE.Box3(new THREE.Vector3(...(m.min as [number, number, number])), new THREE.Vector3(...(m.max as [number, number, number])));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, this.material);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.chunks.set(k, { cx: m.cx, cz: m.cz, mesh, pos: m.pos, idx: m.idx, center: box.getCenter(new THREE.Vector3()) });
  }

  /** Anteil bereits erzeugter Chunks im Umkreis r um p (für Ladebildschirm). */
  progressNear(p: THREE.Vector3, r: number): number {
    let n = 0, d = 0; const S = BAL.world.chunk;
    for (const w of this.wanted) {
      if (Math.hypot((w.cx + 0.5) * S - p.x, (w.cz + 0.5) * S - p.z) > r) continue;
      n++; if (this.done.has(this.key(w.cx, w.cz))) d++;
    }
    return n ? d / n : 1;
  }
  progressAll() { return this.done.size / Math.max(1, this.total); }

  update(focus: THREE.Vector3, foci: THREE.Vector3[]) {
    const S = BAL.world.chunk;
    // Anfragen: nächste Chunks zuerst
    if (this.workersReady === this.workers.length) {
      const open = this.wanted.filter((w) => { const k = this.key(w.cx, w.cz); return !this.pending.has(k) && !this.done.has(k); });
      if (open.length) {
        open.sort((a, b) => Math.hypot((a.cx + 0.5) * S - focus.x, (a.cz + 0.5) * S - focus.z) - Math.hypot((b.cx + 0.5) * S - focus.x, (b.cz + 0.5) * S - focus.z));
        let oi = 0;
        for (let wi = 0; wi < this.workers.length && oi < open.length; wi++) {
          while (this.inflight[wi] < 2 && oi < open.length) {
            const c = open[oi++]; this.pending.add(this.key(c.cx, c.cz)); this.inflight[wi]++;
            this.workers[wi].postMessage({ type: 'chunk', cx: c.cx, cz: c.cz, n: this.cells, gen: this.gen });
          }
        }
      }
    }
    // Sichtbarkeit + Collider
    let made = 0;
    for (const ch of this.chunks.values()) {
      const dxz = Math.hypot(ch.center.x - focus.x, ch.center.z - focus.z);
      ch.mesh.visible = dxz < this.far + 30;
      let near = 1e9;
      for (const f of foci) near = Math.min(near, Math.hypot(ch.center.x - f.x, ch.center.z - f.z));
      if (this.physics?.ready) {
        if (!ch.collider && near < 52 && made < 2) { ch.collider = this.physics.addTrimesh(ch.pos, ch.idx); made++; }
        else if (ch.collider && near > 95) { this.physics.removeCollider(ch.collider); ch.collider = undefined; }
      }
    }
  }

  dispose() { for (const w of this.workers) w.terminate(); for (const c of this.chunks.values()) { c.mesh.geometry.dispose(); if (c.collider && this.physics?.ready) this.physics.removeCollider(c.collider); } }
}


/** Glatt schattiertes Gelände mit prozeduralem Detail (Körnung, Schichtung, Bump) – wirkt wie Fels statt Low-Poly-Facetten. */
function makeTerrainMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    const noise = `
varying vec3 vWP;
float h3(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return 0.5*vn(p)+0.25*vn(p*2.03)+0.125*vn(p*4.1)+0.0625*vn(p*8.3); }
`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + noise)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float dn = fbm(vWP*0.9);
  float st = vn(vec3(vWP.x*0.15, vWP.y*1.6, vWP.z*0.15));
  diffuseColor.rgb *= 0.74 + 0.42*dn + 0.12*st;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 q = vWP*1.7;
    float b0 = fbm(q);
    vec3 dx = dFdx(vWP), dy = dFdy(vWP);
    float bx = fbm(q+dx*1.7)-b0, by = fbm(q+dy*1.7)-b0;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det)*(bx*r1 + by*r2);
    normal = normalize(abs(det)*normal - 0.3*grad);
  }`);
  };
  return m;
}
