import * as THREE from 'three';
import { makeItemMesh } from '../items/models';
import { ItemId } from '../data/items';
import { Mode } from './controller';

export const PLAYER_COLORS = [0xff8a1f, 0x3b82f6, 0x22c55e, 0xe11d48, 0xa855f7, 0xfacc15, 0x14b8a6, 0xf472b6];

export interface AnimState {
  mode: Mode; speed: number; moveAmt: number; climbX: number; climbY: number; sprint: boolean; sit: boolean;
  hand: boolean; item: ItemId | null; ragdoll?: boolean; torch?: boolean;
}
const sm = (c: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, flatShading: true, ...o });

/** Einfache Low-Poly-Figur mit prozeduralen Animationen. Ursprung = Füße. */
export class Avatar {
  root = new THREE.Group();
  body = new THREE.Group();
  torso: THREE.Mesh; head: THREE.Group;
  armL = new THREE.Group(); armR = new THREE.Group(); legL = new THREE.Group(); legR = new THREE.Group();
  hand = new THREE.Group();
  heldItem: THREE.Group | null = null; heldId: ItemId | null = null;
  tag: THREE.Sprite;
  private phase = 0;
  private lieT = 0;
  private torchLight: THREE.PointLight;
  private shirt: THREE.MeshStandardMaterial;

  constructor(public name: string, public color: number) {
    this.shirt = sm(color);
    const skin = sm(0xf0c08a), pants = sm(0x2d3748), pack = sm(0x6b4a2b), cap = sm(color, { color: new THREE.Color(color).multiplyScalar(0.7) });
    this.root.add(this.body);
    const hip = 0.88;
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.3), this.shirt); this.torso.position.y = hip + 0.34; this.torso.castShadow = true; this.body.add(this.torso);
    const bp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.2), pack); bp.position.set(0, 0.0, 0.24); bp.castShadow = true; this.torso.add(bp);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.44, 8), sm(0x3d5a80)); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.3, 0.26); this.torso.add(roll);
    this.head = new THREE.Group(); this.head.position.y = hip + 0.78; this.body.add(this.head);
    const hm = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), skin); hm.position.y = 0.17; hm.castShadow = true; this.head.add(hm);
    const capm = new THREE.Mesh(new THREE.SphereGeometry(0.215, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), cap); capm.position.y = 0.2; this.head.add(capm);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.2), cap); brim.position.set(0, 0.2, -0.2); this.head.add(brim);
    for (const sx of [-0.07, 0.07]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), sm(0x111111)); e.position.set(sx, 0.17, -0.18); this.head.add(e); }
    const limb = (len: number, w: number, m: THREE.Material) => { const g = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), m); g.position.y = -len / 2; g.castShadow = true; return g; };
    this.armL.position.set(-0.34, hip + 0.58, 0); this.armR.position.set(0.34, hip + 0.58, 0);
    this.armL.add(limb(0.58, 0.14, skin)); this.armR.add(limb(0.58, 0.14, skin));
    this.legL.position.set(-0.13, hip, 0); this.legR.position.set(0.13, hip, 0);
    this.legL.add(limb(0.88, 0.17, pants)); this.legR.add(limb(0.88, 0.17, pants));
    this.hand.position.set(0, -0.6, -0.05); this.armR.add(this.hand);
    this.body.add(this.armL, this.armR, this.legL, this.legR);
    this.torchLight = new THREE.PointLight(0xffa040, 0, 14, 1.6); this.torchLight.position.set(0.3, 1.8, -0.4); this.root.add(this.torchLight);
    // Namensschild
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d')!;
    x.font = '600 30px -apple-system, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const w = Math.min(244, x.measureText(name).width + 28);
    x.fillStyle = 'rgba(20,22,28,0.72)'; x.beginPath(); x.roundRect(128 - w / 2, 8, w, 48, 24); x.fill();
    x.fillStyle = '#' + new THREE.Color(color).getHexString(); x.fillRect(128 - w / 2 + 10, 28, 8, 8);
    x.fillStyle = '#fff'; x.fillText(name, 134, 33);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
    this.tag.scale.set(1.5, 0.375, 1); this.tag.position.y = 2.25; this.tag.renderOrder = 20; this.root.add(this.tag);
  }

  setItem(id: ItemId | null) {
    if (id === this.heldId) return;
    if (this.heldItem) { this.hand.remove(this.heldItem); this.heldItem = null; }
    this.heldId = id;
    if (id) { const m = makeItemMesh(id); m.position.set(0, -0.02, -0.05); m.rotation.x = -1.3; m.scale.setScalar(1.1); this.hand.add(m); this.heldItem = m; }
  }

  animate(dt: number, s: AnimState, t: number) {
    this.setItem(s.item);
    this.torchLight.intensity = s.torch ? 7 + Math.sin(t * 13) * 1.2 : 0;
    const lie = s.mode === 'ko' || s.mode === 'dead';
    this.lieT += ((lie ? 1 : 0) - this.lieT) * Math.min(1, 7 * dt);
    const speedPhase = s.mode === 'climb' || s.mode === 'rope' ? 5 : s.sprint ? 2.1 : 1.75;
    this.phase += dt * (s.mode === 'climb' || s.mode === 'rope' ? s.moveAmt * speedPhase * 1.4 : s.speed * speedPhase);
    const ph = this.phase, amp = Math.min(1, s.speed / 3.8);
    let aL = 0, aR = 0, lL = 0, lR = 0, bodyX = 0, bodyY = 0, armZ = 0.1;
    this.body.position.set(0, 0, 0);
    switch (s.mode) {
      case 'ground': case 'swim': {
        if (s.mode === 'swim') { aL = -1.9 + Math.sin(ph) * 0.8; aR = -1.9 - Math.sin(ph) * 0.8; lL = Math.sin(ph * 1.4) * 0.5; lR = -lL; bodyX = -1.0; bodyY = -0.1; this.body.position.y = -0.55; }
        else if (s.sit) { lL = lR = -1.45; aL = aR = -0.6; this.body.position.y = -0.44; bodyX = 0.1; }
        else { lL = Math.sin(ph) * 0.9 * amp; lR = -lL; aL = -lL * 0.8; aR = lL * 0.8; bodyX = s.sprint ? 0.2 : 0.03; }
        break;
      }
      case 'air': aL = -2.5 + Math.sin(t * 14) * 0.5; aR = -2.5 + Math.cos(t * 13) * 0.5; lL = 0.5 + Math.sin(t * 12) * 0.3; lR = -0.3 + Math.cos(t * 11) * 0.3; armZ = 0.6; break;
      case 'climb': {
        const m = s.moveAmt;
        aL = -2.75 + (Math.sin(ph) * 0.45 * m); aR = -2.75 - (Math.sin(ph) * 0.45 * m);
        lL = -0.5 + Math.sin(ph + 1.6) * 0.5 * m; lR = -0.5 - Math.sin(ph + 1.6) * 0.5 * m; bodyX = 0.12; armZ = 0.25; break;
      }
      case 'rope': aL = aR = -2.9; lL = Math.sin(ph) * 0.35; lR = -lL; armZ = 0.12; break;
      default: break;
    }
    if (s.hand && s.mode !== 'climb' && s.mode !== 'rope') { aR = -1.5; armZ = -0.1; }
    else if (this.heldItem && !lie && s.mode === 'ground' && !s.sit) { aR = -0.9 + (aR * 0.3); }
    this.armL.rotation.set(aL, 0, -armZ); this.armR.rotation.set(aR, 0, armZ);
    this.legL.rotation.x += (lL - this.legL.rotation.x) * Math.min(1, 14 * dt);
    this.legR.rotation.x += (lR - this.legR.rotation.x) * Math.min(1, 14 * dt);
    this.body.rotation.x = bodyX * (1 - this.lieT);
    this.head.rotation.x = -bodyX * 0.3;
    // Ohnmächtig: flach liegen
    this.body.rotation.x += -Math.PI / 2 * this.lieT;
    this.body.position.y += 0.22 * this.lieT; this.body.position.z = 0.0;
    this.legL.rotation.x *= 1 - this.lieT * 0.6; this.legR.rotation.x *= 1 - this.lieT * 0.6;
    if (s.mode === 'ko' || s.mode === 'dead') this.tag.material.opacity = 0.7; else this.tag.material.opacity = 1;
  }
  setVisible(v: boolean) { this.root.visible = v; }
  dispose() { this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); }
}
