import * as THREE from 'three';
import { BAL, Quality } from '../data/balance';

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const vert = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`;
const frag = `varying vec3 vDir; uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float stars;
float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
void main(){
  float y = clamp(vDir.y, -0.2, 1.0);
  vec3 c = mix(hor, top, pow(max(y,0.0), 0.55));
  float s = max(dot(normalize(vDir), sunDir), 0.0);
  c += sunCol * (pow(s, 600.0) * 3.0 + pow(s, 24.0) * 0.35);
  vec3 q = floor(normalize(vDir) * 260.0);
  float st = step(0.9965, h(q)) * stars * smoothstep(0.0, 0.3, vDir.y);
  c += vec3(st);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Tag/Nacht, Licht, Nebel, Sonne – alles aus der Tageszeit + Sturmstärke. */
export class Sky {
  dome: THREE.Mesh;
  sun = new THREE.DirectionalLight(0xffffff, 2);
  hemi = new THREE.HemisphereLight(0xbcd4ff, 0x4a4036, 0.6);
  uniforms = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, stars: { value: 0 } };
  fog = new THREE.Fog(0x9bb7d0, 40, 240);
  sunDir = new THREE.Vector3();
  daylight = 1;
  far = 240;
  private cTop = new THREE.Color(); private cHor = new THREE.Color();
  constructor(private scene: THREE.Scene, quality: Quality) {
    this.far = BAL.quality[quality].far;
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), m);
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome, this.sun, this.sun.target, this.hemi);
    scene.fog = this.fog;
    this.sun.castShadow = quality !== 'low';
    const sc = this.sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
  }

  /** t: Tageszeit 0..1 (0 = Mitternacht, 0.5 = Mittag). storm 0..1, biomeFog 0..1 (z.B. Dschungeldunst) */
  update(t: number, storm: number, cam: THREE.Vector3, haze = 0) {
    const ang = (t - 0.25) * Math.PI * 2;
    const el = Math.sin(ang);
    this.sunDir.set(Math.cos(ang) * 0.8, el, -0.55 * Math.cos(ang) + 0.2).normalize();
    const day = sstep(-0.08, 0.28, el); const tw = Math.exp(-Math.pow(el / 0.18, 2));
    this.daylight = day;
    const night = 1 - day;
    // Farben
    this.cTop.setRGB(0.02, 0.03, 0.09).lerp(new THREE.Color(0.22, 0.47, 0.88), day);
    this.cHor.setRGB(0.045, 0.06, 0.13).lerp(new THREE.Color(0.66, 0.8, 0.94), day).lerp(new THREE.Color(1.0, 0.52, 0.28), tw * 0.8);
    const grey = new THREE.Color(0.62, 0.66, 0.72).multiplyScalar(0.25 + 0.75 * day);
    this.cTop.lerp(grey, storm * 0.75); this.cHor.lerp(grey, storm * 0.9);
    this.uniforms.top.value.copy(this.cTop); this.uniforms.hor.value.copy(this.cHor);
    this.uniforms.sunDir.value.copy(this.sunDir);
    this.uniforms.sunCol.value.setRGB(1, 0.85 - tw * 0.3, 0.6 - tw * 0.3).multiplyScalar(day * (1 - storm * 0.8));
    this.uniforms.stars.value = night * (1 - storm);
    this.dome.position.copy(cam);
    // Nebel
    this.fog.color.copy(this.cHor).lerp(this.cTop, 0.15);
    const far = this.far * (1 - 0.82 * storm) * (1 - 0.3 * haze);
    this.fog.near = far * (0.12 + 0.2 * (1 - storm)); this.fog.far = far;
    // Licht
    this.sun.color.setRGB(1, 0.93 - tw * 0.25, 0.82 - tw * 0.4);
    this.sun.intensity = Math.max(0, day * 2.4 * (1 - storm * 0.7));
    this.hemi.intensity = 0.16 + day * 0.62 + (storm > 0 ? 0.1 * storm : 0);
    this.hemi.color.setRGB(0.55 + 0.2 * day, 0.62 + 0.18 * day, 0.9);
    // Mondlicht in der Nacht über zweiten Winkel: Sonne wird zum Mond
    if (el < 0) { this.sunDir.multiplyScalar(-1); this.sun.intensity = night * 0.35; this.sun.color.setRGB(0.55, 0.65, 1); }
    // Schattenkamera folgt dem Spieler (gerastert, um Flackern zu vermeiden)
    const snap = 4;
    this.sun.target.position.set(Math.round(cam.x / snap) * snap, Math.round(cam.y / snap) * snap, Math.round(cam.z / snap) * snap);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 180);
  }
}

/** Partikel rund um die Kamera: Schnee, Glut, Blätter, Rauch am Lagerfeuer. */
export class Ambient {
  group = new THREE.Group();
  private sets: { pts: THREE.Points; n: number; vel: Float32Array; speed: number; box: number; kind: string }[] = [];
  private t = 0;
  constructor(private scale: number) {
    const mk = (kind: string, n: number, size: number, color: number, blend: THREE.Blending, box: number) => {
      n = Math.floor(n * scale);
      const g = new THREE.BufferGeometry(); const p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * box; p[i * 3 + 1] = (Math.random() - 0.5) * box; p[i * 3 + 2] = (Math.random() - 0.5) * box; }
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const m = new THREE.PointsMaterial({ size: size * 0.8, color, map: softDot(), alphaTest: 0.02, transparent: true, opacity: 0.85, depthWrite: false, blending: blend, sizeAttenuation: true, fog: true });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.group.add(pts);
      this.sets.push({ pts, n, vel: new Float32Array(n * 3), speed: 1, box, kind });
    };
    mk('snow', 1800, 0.13, 0xffffff, THREE.NormalBlending, 44);
    mk('ember', 380, 0.12, 0xff7a1a, THREE.AdditiveBlending, 40);
    mk('leaf', 160, 0.2, 0x5aa83a, THREE.NormalBlending, 40);
    mk('dust', 200, 0.08, 0xe9dcb8, THREE.NormalBlending, 40);
  }
  update(dt: number, cam: THREE.Vector3, biome: number, blendT: number, storm: number) {
    this.t += dt;
    const want: Record<string, number> = {
      snow: biome === 2 || biome === 4 ? (0.25 + 0.75 * storm) : 0,
      ember: biome === 3 ? 1 : 0,
      leaf: biome === 1 ? 0.7 : 0,
      dust: biome === 0 ? 0.5 : 0,
    };
    void blendT;
    for (const s of this.sets) {
      const w = want[s.kind] ?? 0;
      const vis = Math.floor(s.n * w);
      s.pts.geometry.setDrawRange(0, vis);
      s.pts.visible = vis > 0;
      if (!vis) continue;
      const p = s.pts.geometry.attributes.position as THREE.BufferAttribute; const a = p.array as Float32Array;
      const B = s.box, half = B / 2;
      for (let i = 0; i < vis; i++) {
        let x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
        const phase = i * 1.7 + this.t;
        if (s.kind === 'snow') { y -= (1.8 + storm * 5) * dt; x += (Math.sin(phase * 0.7) * 0.4 + storm * 9) * dt; z += (Math.cos(phase * 0.5) * 0.3 + storm * 3) * dt; }
        else if (s.kind === 'ember') { y += (1.2 + (i % 5) * 0.4) * dt; x += Math.sin(phase) * 0.5 * dt; z += Math.cos(phase * 0.8) * 0.5 * dt; }
        else if (s.kind === 'leaf') { y -= 0.6 * dt; x += Math.sin(phase) * 1.2 * dt; z += Math.cos(phase * 0.9) * 1.2 * dt; }
        else { x += 0.8 * dt * Math.sin(phase * 0.2) + 0.5 * dt; y += Math.sin(phase) * 0.1 * dt; }
        // Umbruch relativ zur Kamera
        const rx = x - (cam.x), ry = y - (cam.y), rz = z - (cam.z);
        if (rx > half) x -= B; else if (rx < -half) x += B;
        if (ry > half) y -= B; else if (ry < -half) y += B;
        if (rz > half) z -= B; else if (rz < -half) z += B;
        a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
      }
      p.needsUpdate = true;
    }
  }
  /** Beim ersten Frame Partikel um die Kamera verteilen. */
  recenter(cam: THREE.Vector3) {
    for (const s of this.sets) { const a = s.pts.geometry.attributes.position.array as Float32Array; for (let i = 0; i < s.n; i++) { a[i * 3] += cam.x; a[i * 3 + 1] += cam.y; a[i * 3 + 2] += cam.z; } s.pts.geometry.attributes.position.needsUpdate = true; }
  }
}


let dotTex: THREE.Texture | null = null;
/** Weiche runde Partikel statt eckiger Quadrate. */
function softDot(): THREE.Texture {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c); return dotTex;
}
