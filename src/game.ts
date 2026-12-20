import * as THREE from 'three';
import { BAL } from './data/balance';
import { ITEMS, ItemId, FIXED_FOOD, FoodEffect } from './data/items';
import { World, BIOME_NAMES, MAT } from './world/worldgen';
import { hashSeed, RNG } from './world/rng';
import { Physics } from './world/physics';
import { Terrain } from './world/terrain';
import { Scenery } from './world/scenery';
import { Sky, Ambient } from './world/sky';
import { PlayerController, Input, Rope, Mode } from './player/controller';
import { Avatar } from './player/avatar';
import { Ragdoll } from './player/ragdoll';
import { StatusSystem, STATUS_ORDER, STATUS_META, StatusKey } from './status/status';
import { Inventory } from './items/inventory';
import { WorldItems } from './items/worlditems';
import { makeItemMesh } from './items/models';
import { Net, PlayerInfo } from './net/net';
import { UI, fmtTime } from './ui/ui';
import { Settings, loadSettings } from './ui/settings';
import { unlockAch, saveBest, loadAch } from './ui/achievements';
import { AudioSys } from './audio/audio';

interface Remote {
  id: string; name: string; color: number; avatar: Avatar; target: THREE.Vector3; cur: THREE.Vector3; yaw: number; curYaw: number;
  mode: Mode; mv: number; cx: number; cy: number; sprint: boolean; sit: boolean; hand: boolean; item: ItemId | null; torch: boolean;
  stamina: number; segs: number[]; life: number; speed: number; last: number; assist: string; alt: number; dropped?: boolean;
}
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const MODES: Mode[] = ['ground', 'air', 'swim', 'climb', 'rope', 'ko', 'dead'];

export class Game {
  s: Settings = loadSettings();
  audio = new AudioSys();
  ui: UI;
  net: Net | null = null;
  state: 'menu' | 'loading' | 'playing' | 'over' = 'menu';
  paused = false;
  multi = false;
  myId = 'local';
  seed = '';
  // three
  renderer!: THREE.WebGLRenderer; scene!: THREE.Scene; camera!: THREE.PerspectiveCamera;
  canvas = document.getElementById('c') as HTMLCanvasElement;
  physics!: Physics; world!: World; terrain!: Terrain; scenery!: Scenery; sky!: Sky; ambient!: Ambient;
  ctrl = new PlayerController(); status = new StatusSystem(); inv = new Inventory();
  avatar!: Avatar; ragdoll: Ragdoll | null = null; items!: WorldItems;
  remotes = new Map<string, Remote>();
  ropes: Rope[] = []; ropeMeshes = new Map<string, THREE.Mesh>(); pitons: { x: number; y: number; z: number }[] = []; pitonGroup = new THREE.Group();
  // input
  keys = new Set<string>(); mouse = [false, false, false]; mdx = 0; mdy = 0;
  jumpEdge = false; sitEdge = false; eEdge = false; qEdge = false; gEdge = false; rEdge = false;
  locked = false; backpackOpen = false; packPick = -1; showTab = false; tpv = false;
  // game state
  t0 = Date.now(); lastTime = 0; startMs = 0; clockOff = 0;
  stats = { falls: 0, eaten: 0, deaths: 0, revives: 0, maxH: 0, time: 0 };
  newAch: string[] = [];
  campLit = [false, false, false, false]; checkpoint = new THREE.Vector3();
  koTimer = 0; reviveHold = 0; deadTimer = 0; wasKo = false;
  chalkT = 0; torchOn = false; heatpackT = 0; roastT = 0; lavaCD = 0; ropeCounter = 0; itemCounter = 0;
  opened = new Set<string>(); taken = new Set<string>();
  winT = -1; won = false; heli: THREE.Group | null = null; flareLight: THREE.PointLight | null = null;
  sendAcc = 0; wipeAcc = 0; lastPos = new THREE.Vector3(); moveSpeed = 0; fallSpeedSm = 0;
  fpHands = new THREE.Group(); fpItem: THREE.Group | null = null; fpItemId: ItemId | null = null; torchLight!: THREE.PointLight;
  lastLand = 0; shake = 0; hurtV = 0; learned = new Set<string>(); tOld = performance.now(); frameN = 0;
  stormSeed = 0; fovCur = 75;

  constructor() {
    this.ui = new UI(this.s, {
      solo: (seed) => this.startSolo(seed), host: () => this.hostRoom(), join: (c) => this.joinRoom(c), startHost: () => this.net?.startGame(randSeed()),
      ready: (r) => this.net?.setReady(r), leave: () => this.leave(), resume: () => this.resume(),
      settingsChanged: (s) => { this.audio.setVolume(s.volume); this.ui.setControlsHint(s.showControls); },
      backToMenu: () => location.reload(), swapSlots: () => {},
    }, (k) => { this.audio.start(); this.audio.ui(k); });
    this.bindInput();
    addEventListener('pagehide', () => this.net?.close());
    this.ui.showMain();
    this.audio.volume = this.s.volume;
  }

  // ================================================================= Menü / Netz
  private async startSolo(seed: string) { this.multi = false; this.audio.start(); await this.beginRound(seed, Date.now(), [{ id: 'local', name: this.s.name, color: this.s.color, ready: true, host: true }]); }

  private makeNet() {
    const n = new Net(); this.net = n;
    n.h = {
      lobby: (pl) => { if (this.state === 'menu') this.ui.showLobby(pl, n.isHost, n.code, n.myId); },
      start: (seed, t0) => { this.multi = true; this.myId = n.myId; this.beginRound(seed, t0, n.players.slice()); },
      event: (k, d, from) => this.onNetEvent(k, d, from),
      state: (id, s) => this.onRemoteState(id, s),
      left: (id) => this.onPlayerLeft(id),
      hostLost: (reason) => { if (this.state === 'menu') { this.ui.showMessage('Verbindung getrennt', reason, () => location.reload(), 'Zum Hauptmenü'); } else this.ui.showMessage('Verbindung getrennt', reason + ' Die Runde wird beendet.', () => location.reload(), 'Zum Hauptmenü'); this.exitLock(); },
      error: (m) => console.warn('net', m),
    };
    return n;
  }
  private async hostRoom() {
    this.audio.start(); this.ui.showLoading('Raum wird erstellt …', 0.3);
    try { const n = this.makeNet(); const code = await n.host(this.s.name, this.s.color); this.myId = n.myId; this.ui.showLobby(n.players, true, code, n.myId); }
    catch (e: any) { this.ui.showMessage('Fehler', String(e?.message || e), () => this.ui.showMain()); }
  }
  private async joinRoom(code: string) {
    this.audio.start();
    try { const n = this.makeNet(); await n.join(code, this.s.name, this.s.color); this.myId = n.myId; this.ui.showLobby(n.players, false, n.code, n.myId, 'Warte auf Start durch den Host …'); }
    catch (e: any) { this.net?.close(); this.net = null; this.ui.showJoin(String(e?.message || e)); }
  }
  private leave() { this.exitLock(); this.net?.close(); location.reload(); }

  // ================================================================= Runde starten
  async beginRound(seed: string, t0: number, players: PlayerInfo[]) {
    if (this.state === 'loading' || this.state === 'playing') return;
    this.state = 'loading'; this.seed = seed; this.t0 = t0;
    const Q = BAL.quality[this.s.quality];
    this.ui.showLoading('Physik wird gestartet …', 0.05);
    await new Promise((r) => setTimeout(r, 30));
    this.physics = new Physics(); await this.physics.init();
    this.ui.showLoading('Berg wird gebaut …', 0.15);
    await new Promise((r) => setTimeout(r, 30));
    this.world = new World(seed);
    this.stormSeed = hashSeed(seed + 'storm') % 1000;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.s.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * Q.pixelRatio);
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = Q.shadows; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.s.fov, innerWidth / innerHeight, 0.08, 1400);
    this.scene.add(this.camera);
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.renderer.setSize(innerWidth, innerHeight); });
    this.sky = new Sky(this.scene, this.s.quality);
    this.ambient = new Ambient(Q.particles); this.scene.add(this.ambient.group);
    this.ui.showLoading('Insel wird bevölkert …', 0.3);
    await new Promise((r) => setTimeout(r, 30));
    this.scenery = new Scenery(this.world); this.scene.add(this.scenery.group);
    this.scene.add(this.pitonGroup);
    this.items = new WorldItems(this.physics, () => this.myId); this.scene.add(this.items.group);
    for (const g of this.world.groundItems) this.items.spawn(g.id, g.type, g.x, g.y - 0.1, g.z, { settled: true });
    this.terrain = new Terrain(seed, this.s.quality, this.physics, this.world.outerR); this.scene.add(this.terrain.group);
    // Spieler
    const mine = players.find((p) => p.id === this.myId) || players[0];
    this.avatar = new Avatar(mine.name, mine.color); this.scene.add(this.avatar.root); this.avatar.tag.visible = false;
    this.torchLight = new THREE.PointLight(0xffa040, 0, 16, 1.5); this.torchLight.position.set(0.3, -0.2, -0.5); this.camera.add(this.torchLight);
    this.camera.add(this.fpHands); this.fpHands.visible = false;
    const skin = new THREE.MeshStandardMaterial({ color: 0xf0c08a, flatShading: true });
    for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.34), skin); h.position.set(sx * 0.2, -0.05, -0.5); this.fpHands.add(h); }
    const idx = Math.max(0, players.findIndex((p) => p.id === this.myId));
    for (const p of players) if (p.id !== this.myId) this.addRemote(p);
    this.world.spawn.x; const sp = this.world.spawn;
    const ang = (idx / 4) * 6.28; this.ctrl.ev = this.makeCtrlEvents();
    const start = new THREE.Vector3(sp.x + Math.cos(ang) * 1.5, sp.y + 1.5, sp.z + Math.sin(ang) * 1.5);
    this.checkpoint.copy(start);
    this.ctrl.teleport(start); this.ctrl.yaw = Math.atan2(sp.x, sp.z) + Math.PI; // zum Berg schauen
    this.ctrl.yaw = Math.atan2(sp.x, sp.z);
    this.ctrl.yaw = Math.atan2(-(0 - sp.x), -(0 - sp.z));
    // Lade-Phase
    const focus = new THREE.Vector3(start.x, start.y, start.z);
    for (let guard = 0; guard < 600; guard++) {
      this.terrain.update(focus, [focus]);
      const p = this.terrain.progressNear(focus, 70);
      this.ui.showLoading('Gelände wird modelliert …', 0.35 + 0.6 * p);
      if (p >= 0.999 && guard > 3) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    this.ambient.recenter(this.camera.position.set(start.x, start.y, start.z));
    this.tpv = this.s.thirdPerson;
    this.state = 'playing'; this.startMs = performance.now(); this.tOld = performance.now();
    this.ui.hideScreen(); this.ui.setControlsHint(this.s.showControls);
    this.ui.toast('Erreiche den Gipfel – gemeinsam!', 'acc', 4000);
    const a = unlockAch('first'); if (a) this.achToast(a.name, a.id);
    this.requestLock();
    requestAnimationFrame((t) => this.frame(t));
  }
  private addRemote(p: PlayerInfo) {
    const av = new Avatar(p.name, p.color); this.scene.add(av.root);
    const sp = this.world.spawn;
    this.remotes.set(p.id, { id: p.id, name: p.name, color: p.color, avatar: av, target: new THREE.Vector3(sp.x, sp.y, sp.z), cur: new THREE.Vector3(sp.x, sp.y, sp.z), yaw: 0, curYaw: 0, mode: 'ground', mv: 0, cx: 0, cy: 0, sprint: false, sit: false, hand: false, item: null, torch: false, stamina: 1, segs: [0, 0, 0, 0, 0, 0], life: 0, speed: 0, last: performance.now(), assist: '', alt: 0 });
  }

  // ================================================================= Ereignisse (Netz)
  get isHost() { return !this.net || this.net.isHost; }
  /** Request an den Host (oder lokal im Solo/als Host). */
  req(k: string, d: any) { if (this.net) this.net.request(k, d); else this.hostHandle(k, d, this.myId); }
  private bc(k: string, d: any, from: string) { this.net?.broadcast(k, d, from); this.applyEvent(k, d, from); }
  private onNetEvent(k: string, d: any, from: string) { if (this.isHost) this.hostHandle(k, d, from); else this.applyEvent(k, d, from); }
  private playerPos(id: string): THREE.Vector3 | null { if (id === this.myId) return this.ctrl.pos; return this.remotes.get(id)?.cur ?? null; }
  private lifeOf(id: string): number { if (id === this.myId) return this.ctrl.mode === 'dead' ? 2 : this.ctrl.mode === 'ko' ? 1 : 0; return this.remotes.get(id)?.life ?? 0; }

  /** Autorität: validiert Requests und verteilt das Ergebnis. */
  private hostHandle(k: string, d: any, from: string) {
    switch (k) {
      case 'pick': if (this.items.items.has(d.id) && !this.taken.has(d.id)) { this.taken.add(d.id); this.bc('taken', { id: d.id, by: from }, from); } break;
      case 'drop': this.bc('spawn', { ...d, owner: from }, from); break;
      case 'lug': if (!this.opened.has(d.id)) { this.opened.add(d.id); this.bc('lugopen', { id: d.id, by: from }, from); } break;
      case 'camp': {
        const c = this.world.camps[d.id]; if (!c || this.campLit[d.id]) break;
        const ids = [this.myId, ...this.remotes.keys()].filter((id) => this.lifeOf(id) !== 2);
        const near = ids.filter((id) => { const p = this.playerPos(id); return p && Math.hypot(p.x - c.x, p.z - c.z) < BAL.camp.gatherRadius && Math.abs(p.y - c.y) < 8; });
        if (near.length < ids.length) this.bc('toast', { to: from, text: `Alle Lebenden müssen am Lagerfeuer sein (${near.length}/${ids.length}).`, kind: 'bad' }, from);
        else this.bc('camplit', { id: d.id }, from);
        break;
      }
      case 'revive': this.bc('revived', d, from); break;
      case 'rope': this.bc('ropeadd', d, from); break;
      case 'piton': this.bc('pitonadd', d, from); break;
      case 'fx': this.bc('fx', d, from); break;
      case 'give': this.bc('gave', d, from); break;
      case 'life': this.bc('life', { id: from, state: d.state }, from); break;
      case 'flare': {
        const s = this.world.summit; const ids = [this.myId, ...this.remotes.keys()];
        if (ids.some((id) => { const p = this.playerPos(id); return p && Math.hypot(p.x - s.x, p.z - s.z) < 20 && p.y > s.y - 10; })) this.bc('win', {}, from);
        else this.bc('toast', { to: from, text: 'Zünde die Signalfackel am Gipfel!', kind: 'bad' }, from);
        break;
      }
    }
  }

  /** Wird auf allen Maschinen (inkl. Host) ausgeführt. */
  private applyEvent(k: string, d: any, from: string) {
    if (this.state !== 'playing' && this.state !== 'over') return;
    switch (k) {
      case 'taken': {
        const it = this.items.items.get(d.id); const type = it?.type; this.items.remove(d.id); this.taken.add(d.id);
        if (d.by === this.myId && type) { const i = this.inv.add(type); if (i < 0) { this.dropItem(type); this.ui.toast('Inventar voll', 'bad'); } else { this.audio.ui('ok'); this.ui.toast(`${ITEMS[type].icon} ${ITEMS[type].name}`, 'good', 1800); } }
        break;
      }
      case 'spawn': this.items.spawn(d.id, d.type, d.x, d.y, d.z, { vel: new THREE.Vector3(d.vx, d.vy, d.vz), owner: d.owner }); break;
      case 'lugopen': {
        const l = this.world.luggage.find((q) => q.id === d.id); if (!l || this.scenery.isOpen(d.id)) break;
        this.scenery.openLuggage(d.id); this.opened.add(d.id); this.audio.open();
        l.items.forEach((type, i) => {
          const r = new RNG(d.id + '/' + i); const a = r.range(0, 6.28), sp = r.range(1.5, 3.2);
          this.items.spawn(`${d.id}_${i}`, type, l.x, l.y + 0.6, l.z, { vel: new THREE.Vector3(Math.cos(a) * sp, r.range(3, 5.5), Math.sin(a) * sp), owner: d.by });
        });
        break;
      }
      case 'camplit': {
        this.campLit[d.id] = true; this.scenery.setCampLit(d.id, true); const c = this.world.camps[d.id];
        this.checkpoint.set(c.x + 1.5, c.y + 1.2, c.z + 1.5); this.audio.light();
        this.ui.toast(`🔥 Lagerfeuer ${d.id + 1} entzündet – Checkpoint!`, 'acc', 4500);
        const a = unlockAch('camp' + (d.id + 1)); if (a) this.achToast(a.name, a.id);
        this.status.add('injury', -0.08); this.status.add('cold', -0.3);
        if (this.ctrl.mode === 'dead' || this.ctrl.mode === 'ko') this.respawn(new THREE.Vector3(c.x + 1.5, c.y + 1.2, c.z - 1.5), true);
        break;
      }
      case 'revived': if (d.target === this.myId) {
        if (this.ctrl.mode === 'ko') this.wakeUp(); else if (this.ctrl.mode === 'dead') { const p = d.pos ? new THREE.Vector3(d.pos[0], d.pos[1] + 0.5, d.pos[2]) : this.checkpoint.clone(); this.respawn(p, true); }
      } else if (d.by === this.myId) { this.stats.revives++; const a = unlockAch('savior'); if (a) this.achToast(a.name, a.id); }
        { const r = this.remotes.get(d.target); if (r) r.life = 0; } break;
      case 'ropeadd': this.addRope(d.rope); this.audio.rope(); break;
      case 'pitonadd': this.addPiton(d.x, d.y, d.z); break;
      case 'fx': if (d.target === this.myId) { for (const key of Object.keys(d.patch) as StatusKey[]) this.status.add(key, d.patch[key]); this.audio.heal(); this.ui.toast(`${this.nameOf(from)} hat dich behandelt`, 'good'); } break;
      case 'gave': if (d.target === this.myId) { const i = this.inv.add(d.item); if (i < 0) this.dropItem(d.item); this.ui.toast(`${this.nameOf(d.from)} gibt dir ${ITEMS[d.item as ItemId].name}`, 'good'); this.audio.ui('ok'); } break;
      case 'life': { if (d.id !== this.myId) { const r = this.remotes.get(d.id); if (r) { r.life = d.state; if (d.state === 1) this.ui.toast(`${r.name} ist bewusstlos – hilf mit E (halten)!`, 'bad'); if (d.state === 2) this.ui.toast(`${r.name} ist gestorben 💀`, 'bad'); } } break; }
      case 'toast': if (d.to === this.myId) { this.ui.toast(d.text, d.kind || ''); this.audio.ui('err'); } break;
      case 'win': this.onWin(); break;
      case 'wipe': this.ui.toast('Alle am Boden – zurück zum Checkpoint', 'bad', 4000); this.respawn(new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]), true); break;
    }
  }
  private nameOf(id: string) { return id === this.myId ? this.s.name : this.remotes.get(id)?.name ?? 'Jemand'; }

  private onRemoteState(id: string, s: any) {
    const r = this.remotes.get(id); if (!r || !s) return;
    r.target.set(s.x, s.y, s.z); r.yaw = s.yw; r.mode = MODES[s.m] ?? 'ground'; r.mv = s.mv; r.cx = s.cx; r.cy = s.cy; r.sprint = !!s.sp; r.sit = !!s.si; r.hand = !!s.h; r.item = s.it || null; r.torch = !!s.to;
    r.stamina = s.st / 100; r.segs = s.sg.map((v: number) => v / 100); r.life = s.l; r.last = performance.now(); r.assist = s.as || ''; r.alt = s.y;
    if (s.i) for (const [iid, x, y, z] of s.i) this.items.remote(iid, x, y, z);
    if (s.r) for (const [iid, x, y, z] of s.r) this.items.remote(iid, x, y, z, true);
  }
  private onPlayerLeft(id: string) {
    const r = this.remotes.get(id); if (!r) return;
    this.scene?.remove(r.avatar.root); this.remotes.delete(id); this.ui.toast(`${r.name} hat das Spiel verlassen`, 'bad');
  }

  // ================================================================= Eingabe
  private bindInput() {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (this.state === 'playing') {
        if (e.code === 'Tab') { e.preventDefault(); this.showTab = true; }
        if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
        this.keys.add(e.code);
        switch (e.code) {
          case 'Space': this.jumpEdge = true; e.preventDefault(); break;
          case 'KeyC': this.sitEdge = true; break;
          case 'KeyE': this.eEdge = true; break;
          case 'KeyQ': this.qEdge = true; break;
          case 'KeyG': this.gEdge = true; break;
          case 'KeyV': this.tpv = !this.tpv; break;
          case 'KeyB': this.toggleBackpack(); break;
          case 'Digit1': this.inv.select(0); break; case 'Digit2': this.inv.select(1); break; case 'Digit3': this.inv.select(2); break;
        }
      }
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Tab') this.showTab = false; });
    addEventListener('blur', () => this.keys.clear());
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing') return; this.audio.start();
      if (!this.locked) { this.requestLock(); return; }
      this.mouse[e.button] = true; if (e.button === 2) this.rEdge = true;
    });
    addEventListener('mouseup', (e) => { this.mouse[e.button] = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (this.locked) { this.mdx += e.movementX; this.mdy += e.movementY; } });
    addEventListener('wheel', (e) => { if (this.state === 'playing' && this.locked) this.inv.select(this.inv.sel + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === this.canvas;
      if (was && !this.locked && this.state === 'playing' && !this.backpackOpen) this.pause();
    });
  }
  private requestLock() { try { const p: any = this.canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* ignore */ } }
  private exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  private pause() { if (this.state !== 'playing') return; this.paused = true; this.ui.showPause(this.multi); }
  resume() { this.paused = false; this.ui.hideScreen(); this.requestLock(); }
  private toggleBackpack() {
    this.backpackOpen = !this.backpackOpen; this.packPick = -1;
    if (this.backpackOpen) { this.exitLock(); this.refreshBackpack(); } else { this.ui.showBackpack(false); this.requestLock(); }
  }
  private refreshBackpack() {
    this.ui.showBackpack(true, this.inv.slots, (i) => {
      if (this.packPick < 0) this.packPick = i; else { if (this.packPick !== i) this.inv.swap(this.packPick, i); this.packPick = -1; }
      this.refreshBackpack();
    }, this.packPick);
  }

  private makeCtrlEvents() {
    return {
      land: (h: number, water: boolean) => this.onLand(h, water),
      grab: () => { this.audio.grab(); },
      leap: () => { this.audio.leap(); },
      step: (surf: number) => { const b = this.world.biomeAt(this.ctrl.pos.y); this.audio.step(surf, b); },
      slip: () => { this.ui.toast('Ausdauer leer – du rutschst ab!', 'bad', 1800); },
      crumble: () => { this.ui.toast('Der Fels bricht!', 'bad', 1500); this.audio.land(4); },
    };
  }

  // ================================================================= Zeit / Wetter
  gameSeconds() { return (Date.now() - this.t0) / 1000; }
  timeOfDay() { return (BAL.time.startTime + this.gameSeconds() / BAL.time.dayLength) % 1; }
  globalStorm() {
    const t = this.gameSeconds() / BAL.time.stormPeriod + this.stormSeed;
    const v = 0.5 + 0.5 * Math.sin(t * 6.283) * Math.sin(t * 6.283 * 0.37 + 1.3) + 0.25 * Math.sin(t * 2.7);
    return sstep(0.55, 0.85, v);
  }
  stormAt(y: number) { const f = sstep(100, 125, y) * (1 - sstep(195, 220, y)) + 0.75 * sstep(262, 285, y); return Math.min(1, f) * this.globalStorm(); }

  // ================================================================= Sturz / Leben / Tod
  private onLand(h: number, water: boolean) {
    this.audio.land(h);
    if (water || h <= BAL.fall.safe) return;
    const dmg = (h - BAL.fall.safe) * BAL.fall.perMeter;
    if (h > 8) { this.stats.falls++; this.shake = Math.min(1, h / 30); }
    this.audio.hurt(); this.hurtV = Math.min(1, 0.4 + h / 40);
    if (h >= BAL.fall.death) { this.die('Zu tiefer Sturz'); return; }
    this.status.add('injury', dmg);
    this.ui.toast(`Aua! −${Math.round(dmg * 100)}% Ausdauer durch Verletzung`, 'bad', 2400);
    if (h >= BAL.fall.ragdoll) this.knockOut('Sturz aus großer Höhe', true);
  }
  private knockOut(reason: string, impact = false) {
    if (this.ctrl.mode === 'ko' || this.ctrl.mode === 'dead') return;
    const v = this.ctrl.vel.clone(); this.ctrl.mode = 'ko'; this.koTimer = this.multi ? BAL.fall.koSeconds : 28; this.wasKo = true;
    this.spawnRagdoll(impact ? v.multiplyScalar(0.6) : new THREE.Vector3());
    this.ui.toast('Bewusstlos: ' + reason, 'bad', 3500); this.req('life', { state: 1 });
  }
  private spawnRagdoll(vel: THREE.Vector3) {
    this.ragdoll?.dispose();
    this.ragdoll = new Ragdoll(this.physics, this.ctrl.pos, vel, this.ctrl.yaw, this.s.color); this.scene.add(this.ragdoll.group); this.avatar.setVisible(false);
  }
  private wakeUp() {
    const p = this.ragdoll ? this.ragdoll.position(new THREE.Vector3()) : this.ctrl.pos.clone();
    this.ragdoll?.dispose(); this.ragdoll = null; this.avatar.setVisible(true);
    this.ctrl.pos.set(p.x, p.y + 0.4, p.z); this.ctrl.vel.set(0, 0, 0); this.ctrl.mode = 'air'; this.ctrl.fallTop = p.y;
    // Leiste entlasten, damit man nicht sofort wieder umfällt
    const tot = this.status.total(); if (tot > 0.65) for (const k of STATUS_ORDER) this.status.v[k] *= 0.6 / tot;
    this.status.stamina = Math.min(this.status.usable(), BAL.fall.reviveRestore); this.ui.centerMsg(null); this.audio.heal();
    this.ui.toast('Du bist wieder bei Bewusstsein', 'good'); this.req('life', { state: 0 });
    const a = unlockAch('ko'); if (a) this.achToast(a.name, a.id);
  }
  private die(reason: string) {
    if (this.ctrl.mode === 'dead') return;
    const v = this.ctrl.vel.clone();
    if (!this.ragdoll) this.spawnRagdoll(v.multiplyScalar(0.5));
    this.ctrl.mode = 'dead'; this.stats.deaths++; this.deadTimer = 0;
    if (this.multi) for (const id of this.inv.all()) this.dropItem(id);
    if (this.multi) this.inv.clear();
    this.ui.toast('Du bist gestorben: ' + reason, 'bad', 4000); this.audio.hurt(); this.req('life', { state: 2 });
  }
  private respawn(pos: THREE.Vector3, resetStatus: boolean) {
    this.ragdoll?.dispose(); this.ragdoll = null; this.avatar.setVisible(true);
    this.ctrl.teleport(pos); if (resetStatus) this.status.reset(0.3);
    this.koTimer = 0; this.ui.centerMsg(null); this.hurtV = 0; this.req('life', { state: 0 });
    this.audio.heal(); this.ui.toast('Zurück im Spiel', 'good');
  }
  private achToast(name: string, id: string) { this.newAch.push(id); this.ui.toast(`🏅 Abzeichen: ${name}`, 'acc', 4500); }
  private ach(id: string) { const a = unlockAch(id); if (a) this.achToast(a.name, id); }

  // ================================================================= Items nutzen
  private dropItem(type: ItemId, vel?: THREE.Vector3) {
    const e = this.ctrl.eye(new THREE.Vector3());
    const f = this.ctrl.forward(new THREE.Vector3());
    const v = vel ?? new THREE.Vector3(f.x * 2, 2.5, f.z * 2);
    this.req('drop', { id: `${this.myId.slice(-4)}_${this.itemCounter++}`, type, x: e.x + f.x * 0.5, y: e.y - 0.3, z: e.z + f.z * 0.5, vx: v.x, vy: v.y, vz: v.z });
  }
  private throwHeld() {
    const id = this.inv.held; if (!id) return;
    this.inv.removeAt(this.inv.sel); const f = this.ctrl.forward(new THREE.Vector3());
    this.dropItem(id, new THREE.Vector3(f.x * BAL.player.throwSpeed, f.y * BAL.player.throwSpeed + 2.2, f.z * BAL.player.throwSpeed));
  }
  private aimedMate(maxD: number): Remote | null {
    const e = this.ctrl.eye(new THREE.Vector3()), f = this.ctrl.forward(new THREE.Vector3()); let best: Remote | null = null, bs = 0.82;
    for (const r of this.remotes.values()) {
      const c = r.cur.clone().setY(r.cur.y + 1.1).sub(e); const d = c.length(); if (d > maxD) continue;
      const dot = c.normalize().dot(f); if (dot > bs) { bs = dot; best = r; }
    }
    return best;
  }
  private eat(id: ItemId) {
    const fx: FoodEffect | undefined = FIXED_FOOD[id] ?? this.world.foodEffects[id]; if (!fx) return;
    if (fx.hunger) this.status.add('hunger', fx.hunger); if (fx.injury) this.status.add('injury', fx.injury); if (fx.cold) this.status.add('cold', fx.cold);
    if (fx.poison) this.status.add('poison', fx.poison); if (fx.heat) this.status.add('heat', fx.heat); if (fx.drowsy) this.status.add('drowsy', fx.drowsy);
    if (fx.energy) this.status.energyBoost = 14;
    this.audio.eat(); this.stats.eaten++;
    if (!FIXED_FOOD[id]) this.ui.toast(`${ITEMS[id].name}: ${fx.label}`, fx.poison ? 'bad' : 'good', 3200); else this.ui.toast(`${ITEMS[id].icon} ${ITEMS[id].name}`, 'good', 1500);
    if (fx.poison) this.ach('poison'); if (this.stats.eaten >= 10) this.ach('gourmet');
    this.inv.removeAt(this.inv.sel);
  }
  private nearLitCamp(r: number): boolean {
    const p = this.ctrl.pos;
    return this.world.camps.some((c, i) => this.campLit[i] && Math.hypot(c.x - p.x, c.z - p.z) < r && Math.abs(c.y - p.y) < 4);
  }
  private useHeld(start: boolean) {
    const id = this.inv.held; if (!id) return;
    const mate = ['bandage', 'medkit', 'antidote', 'heatpack'].includes(id) ? this.aimedMate(3.6) : null;
    const heal = (patch: Partial<Record<StatusKey, number>>, label: string) => {
      if (mate) { this.req('fx', { target: mate.id, patch }); this.ui.toast(`${label} an ${mate.name}`, 'good'); }
      else for (const k of Object.keys(patch) as StatusKey[]) this.status.add(k, patch[k]!);
      this.audio.heal(); this.inv.removeAt(this.inv.sel);
    };
    switch (id) {
      case 'berry_red': case 'berry_blue': case 'berry_yellow': case 'mush_white': case 'mush_brown': case 'mush_purple': case 'mush_orange': case 'bar': case 'can': case 'marshmallow_roasted': this.eat(id); break;
      case 'marshmallow': if (start) { if (this.nearLitCamp(5)) this.roastT = 0.001; else this.eat(id); } break;
      case 'bandage': heal({ injury: -0.28 }, 'Verband'); break;
      case 'medkit': heal({ injury: -0.7 }, 'Erste Hilfe'); break;
      case 'antidote': heal({ poison: -1 }, 'Gegenmittel'); break;
      case 'heatpack': if (mate) heal({ cold: -0.25 }, 'Wärmepack'); else { this.status.add('cold', -0.2); this.heatpackT = 70; this.audio.heal(); this.inv.removeAt(this.inv.sel); } break;
      case 'chalk': this.chalkT = BAL.climb.chalkTime; this.ui.toast('Hände eingekreidet – weniger Verbrauch', 'good'); this.audio.rope(); this.inv.removeAt(this.inv.sel); break;
      case 'torch': this.torchOn = !this.torchOn; this.audio.light(); break;
      case 'rope': if (this.placeRope(false)) this.inv.removeAt(this.inv.sel); break;
      case 'rope_launcher': if (this.placeRope(true)) this.inv.removeAt(this.inv.sel); break;
      case 'piton': if (this.placePiton()) this.inv.removeAt(this.inv.sel); break;
      case 'flare': {
        const s = this.world.summit, p = this.ctrl.pos;
        if (Math.hypot(p.x - s.x, p.z - s.z) < 20 && p.y > s.y - 10) { this.req('flare', {}); this.inv.removeAt(this.inv.sel); }
        else this.ui.toast('Spare die Signalfackel für den Gipfel!', 'bad');
        break;
      }
      case 'totem': {
        const dead = [...this.remotes.values()].filter((r) => r.life === 2 && r.cur.distanceTo(this.ctrl.pos) < 12)[0];
        if (dead) { this.req('revive', { target: dead.id, pos: [this.ctrl.pos.x, this.ctrl.pos.y, this.ctrl.pos.z] }); this.inv.removeAt(this.inv.sel); this.audio.heal(); }
        else this.ui.toast('Kein toter Mitspieler in der Nähe', 'bad');
        break;
      }
      default: break;
    }
  }
  private placePiton(): boolean {
    const e = this.ctrl.eye(new THREE.Vector3()), f = this.ctrl.forward(new THREE.Vector3());
    const hit = this.world.raycast(e.x, e.y, e.z, f.x, f.y, f.z, 4.2);
    if (!hit) { this.ui.toast('Keine Wand in Reichweite', 'bad'); return false; }
    this.req('piton', { x: hit.x + hit.nx * 0.08, y: hit.y + hit.ny * 0.08, z: hit.z + hit.nz * 0.08 }); return true;
  }
  private placeRope(launcher: boolean): boolean {
    const w = this.world, C = BAL.climb, p = this.ctrl.pos;
    const down = (x: number, topY: number, z: number, maxLen: number) => { let y = topY - 0.6; for (let l = 0; l < maxLen; l += 0.5) { if (w.sdf(x, y - 0.5, z) < 0.3) return y; y -= 0.5; } return topY - maxLen; };
    const id = `${this.myId.slice(-4)}r${this.ropeCounter++}`;
    if (!launcher) {
      const fx = -Math.sin(this.ctrl.yaw), fz = -Math.cos(this.ctrl.yaw);
      if (this.ctrl.mode !== 'ground') { this.ui.toast('Stelle dich an eine Kante', 'bad'); return false; }
      for (let d = 0.5; d <= C.edgeSearch; d += 0.3) {
        const x = p.x + fx * d, z = p.z + fz * d;
        if (w.sdf(x, p.y - 1.3, z) > 0.35) {
          const rx = p.x + fx * (d + 0.5), rz = p.z + fz * (d + 0.5);
          const bottom = down(rx, p.y, rz, C.ropeLen);
          this.req('rope', { rope: { id, x: rx, z: rz, top: p.y + 0.15, bottom, edge: true, sx: p.x + fx * Math.max(0, d - 0.9), sz: p.z + fz * Math.max(0, d - 0.9), fx: -fx, fz: -fz } });
          this.ach('rope'); return true;
        }
      }
      this.ui.toast('Kein Abgrund in der Nähe – stell dich an die Kante', 'bad'); return false;
    }
    const e = this.ctrl.eye(new THREE.Vector3()), f = this.ctrl.forward(new THREE.Vector3());
    const hit = w.raycast(e.x, e.y, e.z, f.x, f.y, f.z, C.launcherRange);
    if (!hit) { this.ui.toast('Kein Ziel in Reichweite', 'bad'); return false; }
    const hx = -hit.nx, hz = -hit.nz, hl = Math.hypot(hx, hz) || 1;
    const x = hit.x + hit.nx * 0.5, z = hit.z + hit.nz * 0.5, top = hit.y + 0.4;
    this.req('rope', { rope: { id, x, z, top, bottom: down(x, top, z, C.launcherLen), edge: false, sx: x, sz: z, fx: hx / hl, fz: hz / hl } }); return true;
  }
  private addRope(r: Rope) {
    if (this.ropes.some((q) => q.id === r.id)) return; this.ropes.push(r);
    const len = r.top - r.bottom; const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 5), new THREE.MeshStandardMaterial({ color: 0xc9a56b, roughness: 1 }));
    m.position.set(r.x, r.bottom + len / 2, r.z); m.castShadow = true; this.scene.add(m); this.ropeMeshes.set(r.id, m);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshStandardMaterial({ color: 0x8a6a3b })); knot.position.set(r.x, r.top, r.z); this.scene.add(knot);
  }
  private addPiton(x: number, y: number, z: number) {
    this.pitons.push({ x, y, z }); const m = makeItemMesh('piton'); m.position.set(x, y - 0.1, z); m.scale.setScalar(1.2); this.pitonGroup.add(m);
  }

  // ================================================================= Interaktion
  private interactTarget(): { kind: string; text: string; act: () => void; hold?: boolean; ref?: any } | null {
    const p = this.ctrl.pos, e = this.ctrl.eye(new THREE.Vector3()), f = this.ctrl.forward(new THREE.Vector3());
    if (this.ctrl.mode === 'climb' || this.ctrl.mode === 'rope' || this.ctrl.mode === 'ko' || this.ctrl.mode === 'dead') return null;
    // KO-Mitspieler wiederbeleben
    for (const r of this.remotes.values()) if (r.life === 1 && r.cur.distanceTo(p) < 3.2) return { kind: 'revive', text: `<kbd>E</kbd> halten: ${r.name} wiederbeleben`, act: () => {}, hold: true, ref: r };
    // Gepäck
    let bestL: { id: string; d: number } | null = null;
    for (const l of this.world.luggage) { if (this.opened.has(l.id)) continue; const d = Math.hypot(l.x - p.x, l.z - p.z); if (d < 2.6 && Math.abs(l.y - p.y) < 2.2 && (!bestL || d < bestL.d)) bestL = { id: l.id, d }; }
    const it = this.items.nearest(this.ctrl.pos.clone().setY(p.y + 0.6), BAL.items.pickupRange, f, e);
    if (it && it.settled && !this.taken.has(it.id) && (!bestL || it.pos.distanceTo(p) < bestL.d)) {
      return { kind: 'pick', text: `<kbd>E</kbd> Aufheben: ${ITEMS[it.type].icon} ${ITEMS[it.type].name}`, act: () => { if (!this.inv.hasRoom()) { this.ui.toast('Inventar voll – wirf etwas weg (Q)', 'bad'); return; } this.req('pick', { id: it.id }); } };
    }
    if (bestL) return { kind: 'lug', text: '<kbd>E</kbd> Gepäck öffnen', act: () => this.req('lug', { id: bestL!.id }) };
    for (const c of this.world.camps) {
      const d = Math.hypot(c.x - p.x, c.z - p.z); if (d > 4.5 || Math.abs(c.y - p.y) > 3) continue;
      if (!this.campLit[c.id]) {
        const ids = [this.myId, ...this.remotes.keys()].filter((id) => this.lifeOf(id) !== 2);
        return { kind: 'camp', text: `<kbd>E</kbd> Lagerfeuer entzünden${this.multi ? ` · ${ids.length} Spieler` : ''}`, act: () => this.req('camp', { id: c.id }) };
      }
    }
    return null;
  }
  private nearCampText() {
    const p = this.ctrl.pos;
    for (let i = 0; i < 4; i++) { const c = this.world.camps[i]; if (this.campLit[i] && Math.hypot(c.x - p.x, c.z - p.z) < 4.5) return this.inv.held === 'marshmallow' ? 'Halte Rechtsklick: Marshmallow rösten' : '🔥 Am Lagerfeuer ausruhen (C = sitzen)'; }
    return null;
  }

  private onWin() {
    if (this.won) return; this.won = true; this.winT = 0; this.audio.win();
    const s = this.world.summit;
    this.flareLight = new THREE.PointLight(0xff2a2a, 22, 80, 1.6); this.flareLight.position.set(s.x, s.y + 3, s.z); this.scene.add(this.flareLight);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 2.2, 38, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3b2e, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    col.position.set(s.x, s.y + 19, s.z); this.scene.add(col);
    const h = new THREE.Group(); const body = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe8e8ea, flatShading: true })); body.scale.set(1, 0.8, 1.6); h.add(body);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 5), new THREE.MeshStandardMaterial({ color: 0xd8d8da })); tail.position.set(0, 0.3, 4); h.add(tail);
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.06, 0.45), new THREE.MeshStandardMaterial({ color: 0x222 })); rotor.position.y = 1.9; rotor.name = 'rotor'; h.add(rotor);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.3, 0.1), new THREE.MeshStandardMaterial({ color: 0xff8a1f })); stripe.position.set(0, 0, -1.9); h.add(stripe);
    h.position.set(s.x + 260, s.y + 90, s.z - 180); this.scene.add(h); this.heli = h;
    this.ui.centerMsg('🚁 Signal gesichtet!<small>Die Rettung ist unterwegs …</small>');
  }
  private finish(won: boolean) {
    if (this.state === 'over') return; this.state = 'over'; this.exitLock();
    const time = this.stats.time; const alive = this.remotes.size + 1;
    if (won) {
      this.ach('summit'); this.ach(alive > 1 ? 'team' : 'solo'); if (time < 1200) this.ach('speed'); if (this.stats.falls === 0) this.ach('clean'); saveBest(time, this.stats.maxH);
    }
    this.ui.hudVisible(false);
    this.ui.showSummary({ won, time, height: this.stats.maxH, falls: this.stats.falls, eaten: this.stats.eaten, deaths: this.stats.deaths, revives: this.stats.revives, players: alive, seed: this.seed, newAch: this.newAch });
  }

  // ================================================================= Frame
  private frame(now: number) {
    if (this.state === 'menu' || this.state === 'loading') return;
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.05, (now - this.tOld) / 1000); this.tOld = now;
    if (this.state === 'playing' && !(this.paused && !this.multi)) { try { this.tick(dt); } catch (e) { console.error(e); } }
    this.renderer.render(this.scene, this.camera);
    this.frameN++;
  }

  private tick(dt: number) {
    const c = this.ctrl, w = this.world, st = this.status;
    this.stats.time += dt;
    const sec = this.gameSeconds();
    // ---- Blick
    if (this.locked && !this.backpackOpen) {
      const k = 0.0022 * this.s.sens;
      c.yaw -= this.mdx * k; c.pitch = Math.max(-1.5, Math.min(1.5, c.pitch - this.mdy * k));
    }
    this.mdx = this.mdy = 0;
    const alive = c.mode !== 'ko' && c.mode !== 'dead';
    const kb = (a: string, b: string) => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0);
    const inputOn = (this.locked || this.backpackOpen === false) && !this.paused;
    const inp: Input = { fwd: inputOn ? kb('KeyW', 'KeyS') : 0, right: inputOn ? kb('KeyD', 'KeyA') : 0, jump: this.jumpEdge && inputOn, sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'), grab: this.mouse[0] && this.locked, sit: this.sitEdge };
    this.jumpEdge = false; this.sitEdge = false;

    // ---- Umgebung
    const tod = this.timeOfDay(), storm = this.stormAt(c.pos.y);
    const biome = w.biomeAt(c.pos.y);
    const feet = c.pos;
    // ---- Spielerbewegung
    if (alive) {
      // Hand reichen / gehalten werden
      let assist = 0, assistId = '';
      if ((c.mode === 'climb' || c.mode === 'rope')) for (const r of this.remotes.values()) if (r.hand && r.life === 0 && r.cur.distanceTo(feet) < BAL.climb.handReach + 0.6) { assist = 1; assistId = r.id; break; }
      const others: THREE.Vector3[] = []; for (const r of this.remotes.values()) if (r.life === 0) others.push(r.cur);
      if (this.chalkT > 0) this.chalkT -= dt;
      c.update(dt, inp, { world: w, status: st, ropes: this.ropes, pitons: this.pitons, others, chalk: this.chalkT > 0, storm, assist });
      (this as any)._assistId = assistId;
      if (inp.fwd !== 0 || inp.right !== 0 || c.mode !== 'ground') { /* aktiv */ }
    }
    if (c.mode === 'ko' || c.mode === 'dead') this.ragdollStep(dt);
    // ---- Fremdkollision-Positionsfix
    // ---- Zeit/Umgebung → Status
    const night = 1 - this.sky.daylight;
    const nearFire = this.nearLitCamp(BAL.camp.fireRadius);
    let inPool = false, nearLava = false;
    for (const p of w.pools) { const d = Math.hypot(p.x - feet.x, p.z - feet.z); if (Math.abs(p.y - feet.y) > 2) continue; if (p.kind === 'water' && d < p.r) inPool = true; if (p.kind === 'lava') { if (d < p.r + 9) nearLava = true; if (d < p.r + 0.2 && feet.y < p.y + 1.1 && this.lavaCD <= 0) { this.lavaBurn(p); } } }
    this.lavaCD -= dt;
    const shade = biome === 3 && (w.sdf(feet.x, feet.y + 3, feet.z) < 0 || w.sdf(feet.x, feet.y + 6, feet.z) < 0);
    if (this.heatpackT > 0) this.heatpackT -= dt;
    const resting = alive && (c.mode === 'ground' || c.sitting) && !(inp.sprint && (inp.fwd || inp.right));
    st.update(dt, { biome, night, storm, nearFire, inWater: c.mode === 'swim', inPool, sitting: c.sitting, shade, nearLava, torch: this.torchOn && this.inv.held === 'torch', heatpack: this.heatpackT > 0, resting: alive && resting });
    if (alive && st.unconscious()) this.knockOut('Ausdauerleiste voll');
    if (c.mode === 'ko') {
      this.koTimer -= dt;
      this.ui.centerMsg(`😵 Bewusstlos<small>${this.multi ? 'Ein Mitspieler kann dich wiederbeleben' : 'Du wachst bald nicht mehr auf …'} (${Math.ceil(this.koTimer)} s)</small>`);
      if (this.koTimer <= 0) this.die('Zu lange bewusstlos');
    } else if (c.mode === 'dead') {
      this.deadTimer += dt;
      if (!this.multi) { this.ui.centerMsg(`💀 Gestorben<small>Zurück zum letzten Lagerfeuer in ${Math.max(0, Math.ceil(5 - this.deadTimer))} s</small>`); if (this.deadTimer > 5) this.respawn(this.checkpoint.clone(), true); }
      else this.ui.centerMsg('💀 Gestorben<small>Beim nächsten Lagerfeuer oder per Totem kommst du zurück. Du siehst deinen Mitspielern zu.</small>');
    }
    // ---- Interaktion
    this.handleInteraction(dt, alive);
    // ---- Items
    this.handleItemInput(dt, alive);
    const moving: [string, number, number, number][] = [], rest: any[] = [];
    this.items.update(dt, sec, moving, rest);
    this.movingItems = moving; this.restItems.push(...rest.map((it) => [it.id, +it.pos.x.toFixed(2), +it.pos.y.toFixed(2), +it.pos.z.toFixed(2)] as [string, number, number, number]));
    // ---- Winning
    if (this.winT >= 0) { this.winT += dt; this.updateHeli(dt); if (this.winT > 9) { this.winT = -1; this.finish(true); } }
    // ---- Werte
    this.stats.maxH = Math.max(this.stats.maxH, c.pos.y);
    if (c.pos.y > 100) this.ach('h100'); if (c.pos.y > 200) this.ach('h200');
    const dpos = c.pos.distanceTo(this.lastPos); this.moveSpeed += (dpos / Math.max(dt, 1e-4) - this.moveSpeed) * Math.min(1, 8 * dt); this.lastPos.copy(c.pos);
    this.fallSpeedSm += ((c.mode === 'air' ? -c.vel.y : 0) - this.fallSpeedSm) * Math.min(1, 10 * dt);
    // Weltgrenze
    const rr = Math.hypot(c.pos.x, c.pos.z);
    if (alive && rr > w.outerR + 18) { c.pos.x *= (w.outerR + 17) / rr; c.pos.z *= (w.outerR + 17) / rr; this.ui.toast('Das offene Meer ist zu gefährlich.', 'bad', 1800); }
    if (alive && c.pos.y < -30) this.die('Abgestürzt');
    // ---- Physik / Welt
    this.physics.step(dt);
    const foci = [c.pos]; if (this.ragdoll) foci.push(this.ragdoll.position(new THREE.Vector3())); for (const it of this.items.items.values()) if (it.body) foci.push(it.pos);
    this.camUpdate(dt, inp);
    this.terrain.update(this.camera.position, foci);
    this.sky.update(tod, storm, this.camera.position, 0);
    this.scenery.update(dt, this.camera.position, night);
    this.ambient.update(dt, this.camera.position, biome, 0, storm);
    // ---- Avatare
    this.updateAvatars(dt, sec);
    // ---- Audio
    this.audio.update(sstep(0, 300, c.pos.y), storm, this.fallSpeedSm, nearFire ? 1 : this.nearCampDist() < 14 ? 0.5 : 0, sec);
    // ---- Netz-Senden
    this.sendAcc += dt;
    if (this.net && this.sendAcc >= 1 / BAL.net.sendHz) { this.sendAcc = 0; this.sendState(); }
    else if (!this.net) { this.restItems.length = 0; }
    // Host: alle am Boden → Wipe
    if (this.isHost && this.multi) { this.wipeAcc += dt; if (this.wipeAcc > 1) { this.wipeAcc = 0; const ids = [this.myId, ...this.remotes.keys()]; if (ids.every((id) => this.lifeOf(id) !== 0)) { const p = this.checkpoint; this.bc('wipe', { pos: [p.x, p.y, p.z] }, this.myId); } } }
    this.updateHUD(dt, tod, storm, biome, inp);
  }
  movingItems: [string, number, number, number][] = []; restItems: [string, number, number, number][] = [];
  private nearCampDist() { let m = 1e9; for (let i = 0; i < 4; i++) if (this.campLit[i]) { const c = this.world.camps[i]; m = Math.min(m, Math.hypot(c.x - this.ctrl.pos.x, c.z - this.ctrl.pos.z)); } return m; }
  private lavaBurn(p: { x: number; z: number; y: number }) {
    this.lavaCD = 1.4; this.status.add('injury', BAL.status.lavaBurnInjury); this.status.add('heat', 0.15);
    const dx = this.ctrl.pos.x - p.x, dz = this.ctrl.pos.z - p.z, l = Math.hypot(dx, dz) || 1;
    this.ctrl.vel.set((dx / l) * 5, 7, (dz / l) * 5); if (this.ctrl.mode !== 'climb') this.ctrl.mode = 'air'; this.ctrl.fallTop = this.ctrl.pos.y;
    this.ui.toast('🔥 Lava! Verbrennung', 'bad', 2000); this.audio.hurt(); this.hurtV = 0.8;
  }
  private ragdollStep(dt: number) {
    if (!this.ragdoll) return; this.ragdoll.update();
    const p = this.ragdoll.position(new THREE.Vector3()); this.ctrl.pos.set(p.x, p.y - 1.1, p.z); void dt;
  }

  private handleInteraction(dt: number, alive: boolean) {
    const tgt = alive ? this.interactTarget() : null;
    let prompt: string | null = tgt ? tgt.text : null;
    if (!prompt && alive) prompt = this.nearCampText();
    if (tgt?.kind === 'revive') {
      const r = tgt.ref as Remote;
      if (this.keys.has('KeyE')) {
        this.reviveHold += dt; prompt = `Wiederbeleben … ${Math.round((this.reviveHold / BAL.fall.reviveSeconds) * 100)}%`;
        if (this.reviveHold >= BAL.fall.reviveSeconds) { this.reviveHold = 0; this.req('revive', { target: r.id, pos: null }); this.audio.heal(); }
      } else this.reviveHold = 0;
    } else this.reviveHold = 0;
    if (this.eEdge) { this.eEdge = false; if (tgt && tgt.kind !== 'revive') { tgt.act(); } }
    if (this.roastT > 0) { prompt = `Rösten … ${Math.round((this.roastT / BAL.camp.roastTime) * 100)}%`; }
    if (!this.paused) this.ui.prompt(prompt);
  }

  private handleItemInput(dt: number, alive: boolean) {
    if (this.qEdge) { this.qEdge = false; if (alive) this.throwHeld(); }
    if (this.gEdge) {
      this.gEdge = false;
      if (alive && this.inv.held) { const m = this.aimedMate(4.5); if (m) { const id = this.inv.held; this.inv.removeAt(this.inv.sel); this.req('give', { target: m.id, item: id, from: this.myId }); this.ui.toast(`${ITEMS[id].name} an ${m.name} gegeben`, 'good'); } else this.ui.toast('Schau einen Mitspieler an (G)', 'bad', 1500); }
    }
    if (this.rEdge) { this.rEdge = false; if (alive && this.locked) this.useHeld(true); }
    // Marshmallow rösten (halten)
    if (this.roastT > 0) {
      if (this.mouse[2] && this.inv.held === 'marshmallow' && this.nearLitCamp(5)) {
        this.roastT += dt;
        if (this.roastT >= BAL.camp.roastTime) { this.roastT = 0; this.inv.slots[this.inv.sel] = 'marshmallow_roasted'; this.audio.ui('ok'); this.ui.toast('🍡 Perfekt geröstet!', 'good'); this.ach('roast'); }
      } else this.roastT = 0;
    }
    this.torchLight.intensity = this.torchOn && this.inv.held === 'torch' ? 9 + Math.sin(performance.now() * 0.02) : 0;
    if (this.inv.held !== 'torch') this.torchOn = false;
  }

  // ================================================================= Kamera
  private camUpdate(dt: number, inp: Input) {
    const c = this.ctrl, cam = this.camera;
    const e = c.eye(new THREE.Vector3());
    const downed = c.mode === 'ko' || c.mode === 'dead';
    let fov = this.s.fov;
    if (this.inv.held === 'binoculars' && this.mouse[2] && this.locked) fov = 22;
    this.fovCur += (fov - this.fovCur) * Math.min(1, 10 * dt); if (Math.abs(cam.fov - this.fovCur) > 0.05) { cam.fov = this.fovCur; cam.updateProjectionMatrix(); }
    let yaw = c.yaw, pitch = c.pitch, tp = this.tpv || downed;
    let center = e;
    if (downed) {
      // Nachbar beobachten, falls tot und andere leben
      const spec = c.mode === 'dead' ? [...this.remotes.values()].find((r) => r.life === 0) : null;
      center = spec ? spec.cur.clone().setY(spec.cur.y + 1.5) : (this.ragdoll ? this.ragdoll.position(new THREE.Vector3()).setY(this.ragdoll.position(new THREE.Vector3()).y + 0.5) : e);
      tp = true;
    }
    if (tp) {
      const dist = 4.2; const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); // zur Kamera hin
      const h = this.world.raycast(center.x, center.y, center.z, dir.x, dir.y, dir.z, dist + 0.4);
      const d = h ? Math.max(0.6, h.t - 0.35) : dist;
      cam.position.copy(center).addScaledVector(dir, d);
    } else {
      cam.position.copy(center);
    }
    if (this.shake > 0.01) { cam.position.x += (Math.random() - 0.5) * this.shake * 0.25; cam.position.y += (Math.random() - 0.5) * this.shake * 0.25; this.shake *= Math.pow(0.02, dt); }
    cam.rotation.set(pitch, yaw, 0, 'YXZ');
    void inp;
    // Erste-Person Hände/Item
    const fp = !tp && !downed;
    const climbing = c.mode === 'climb' || c.mode === 'rope';
    this.fpHands.visible = fp && climbing;
    if (this.fpHands.visible) { const t = performance.now() * 0.006 * (1 + c.moveAmt * 2); this.fpHands.children[0].position.y = -0.1 + Math.sin(t) * 0.07 * c.moveAmt + 0.12; this.fpHands.children[1].position.y = -0.1 - Math.sin(t) * 0.07 * c.moveAmt + 0.12; }
    const held = fp && !climbing ? this.inv.held : null;
    if (held !== this.fpItemId) {
      if (this.fpItem) { this.camera.remove(this.fpItem); this.fpItem = null; }
      this.fpItemId = held;
      if (held) { const m = makeItemMesh(held); m.position.set(0.3, -0.34, -0.55); m.rotation.set(0.5, -0.5, 0); m.scale.setScalar(1.5); m.traverse((o) => { (o as THREE.Mesh).castShadow = false; }); this.camera.add(m); this.fpItem = m; }
    }
    if (this.fpItem) { const bob = Math.sin(performance.now() * 0.008) * 0.01 * Math.min(1, this.moveSpeed / 4); this.fpItem.position.y = -0.34 + bob; }
  }

  // ================================================================= Avatare
  private updateAvatars(dt: number, sec: number) {
    const c = this.ctrl, t = performance.now() / 1000;
    this.avatar.root.position.copy(c.pos);
    const climbing = c.mode === 'climb' || c.mode === 'rope';
    this.avatar.root.rotation.y = climbing ? c.bodyYaw : c.yaw;
    const showSelf = (this.tpv || c.mode === 'ko' || c.mode === 'dead') && !this.ragdoll;
    this.avatar.body.visible = showSelf; this.avatar.tag.visible = false;
    this.avatar.root.visible = !this.ragdoll;
    const handOut = this.keys.has('KeyF') && c.mode === 'ground';
    this.avatar.animate(dt, { mode: c.mode, speed: this.moveSpeed, moveAmt: c.moveAmt, climbX: c.climbDir.x, climbY: c.climbDir.y, sprint: c.sprinting, sit: c.sitting, hand: handOut, item: this.inv.held, torch: false }, t);
    this.myHand = handOut;
    for (const r of this.remotes.values()) {
      const k = 1 - Math.exp(-14 * dt); const prev = r.cur.clone(); r.cur.lerp(r.target, k);
      r.speed += (r.cur.distanceTo(prev) / Math.max(dt, 1e-4) - r.speed) * Math.min(1, 8 * dt);
      let dy = r.yaw - r.curYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); r.curYaw += dy * Math.min(1, 14 * dt);
      r.avatar.root.position.copy(r.cur); r.avatar.root.rotation.y = r.curYaw;
      r.avatar.animate(dt, { mode: r.mode, speed: r.speed, moveAmt: r.mv, climbX: r.cx, climbY: r.cy, sprint: r.sprint, sit: r.sit, hand: r.hand, item: r.item, torch: r.torch }, t);
      const dist = r.cur.distanceTo(this.camera.position); r.avatar.tag.visible = dist < 70; r.avatar.tag.scale.setScalar(Math.max(1, dist / 14)); r.avatar.tag.scale.set(1.5 * Math.max(1, dist / 14), 0.375 * Math.max(1, dist / 14), 1);
      if (this.multi && this.net && performance.now() - r.last > 9000 && !r.dropped) {
        r.dropped = true;
        if (this.net.isHost) this.net.dropPlayer(r.id);
        else if (this.net.players.find((p) => p.id === r.id)?.host) { this.net.closed = true; this.net.h.hostLost('Die Verbindung zum Host ist abgebrochen.'); }
      }
    }
    void sec;
  }
  myHand = false;

  private updateHeli(dt: number) {
    if (!this.heli) return; const s = this.world.summit; const target = new THREE.Vector3(s.x + 4, s.y + 9, s.z);
    this.heli.position.lerp(target, Math.min(1, dt * 0.55)); this.heli.lookAt(target.x, this.heli.position.y, target.z); this.heli.rotateY(Math.PI);
    const rot = this.heli.getObjectByName('rotor'); if (rot) rot.rotation.y += dt * 40;
    if (this.flareLight) this.flareLight.intensity = 20 + Math.sin(performance.now() * 0.02) * 5;
    if (this.winT > 4) this.ui.fade(Math.min(1, (this.winT - 4) / 4));
  }

  private sendState() {
    const c = this.ctrl, st = this.status;
    const assist = (this as any)._assistId || '';
    const climbing = c.mode === 'climb' || c.mode === 'rope';
    const s: any = {
      x: +c.pos.x.toFixed(2), y: +c.pos.y.toFixed(2), z: +c.pos.z.toFixed(2), yw: +(climbing ? c.bodyYaw : c.yaw).toFixed(2), m: Math.max(0, MODES.indexOf(c.mode)),
      mv: +c.moveAmt.toFixed(2), cx: +c.climbDir.x.toFixed(1), cy: +c.climbDir.y.toFixed(1), sp: c.sprinting ? 1 : 0, si: c.sitting ? 1 : 0, h: this.myHand ? 1 : 0,
      it: this.inv.held, to: this.torchOn && this.inv.held === 'torch' ? 1 : 0, st: Math.round(st.stamina * 100), sg: STATUS_ORDER.map((k) => Math.round(st.v[k] * 100)),
      l: c.mode === 'dead' ? 2 : c.mode === 'ko' ? 1 : 0, as: assist,
    };
    if (this.movingItems.length) s.i = this.movingItems;
    if (this.restItems.length) { s.r = this.restItems.splice(0, 8); }
    this.net!.sendState(s);
  }

  // ================================================================= HUD
  private hudAcc = 0;
  private updateHUD(dt: number, tod: number, storm: number, biome: number, inp: Input) {
    const c = this.ctrl, st = this.status; this.hudAcc += dt;
    this.ui.drawBar(st.v, st.stamina, st.usable(), storm > 0.3);
    this.ui.drawSlots(this.inv.slots, this.inv.sel, this.inv.packCount());
    if (this.backpackOpen && this.frameN % 20 === 0) this.refreshBackpack();
    if (this.hudAcc > 0.15) {
      this.hudAcc = 0;
      const hh = Math.floor(tod * 24), mm = Math.floor((tod * 24 - hh) * 60);
      const stormTxt = storm > 0.3 ? ' · ❄️ Schneesturm' : '';
      this.ui.setTop(BIOME_NAMES[biome] + stormTxt, c.pos.y, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${fmtTime(this.stats.time)}`);
      this.ui.team([...this.remotes.values()].map((r) => ({ name: r.name, color: r.color, stamina: r.stamina, segs: STATUS_ORDER.map((k, i) => [STATUS_META[k].color, r.segs[i] ?? 0] as [string, number]), alt: r.alt, state: r.life === 2 ? 'dead' : r.life === 1 ? 'ko' : 'ok' })));
      if (this.showTab) {
        const rows = [{ n: this.s.name + ' (du)', c: this.s.color, a: c.pos.y, l: c.mode === 'dead' ? 2 : c.mode === 'ko' ? 1 : 0 }, ...[...this.remotes.values()].map((r) => ({ n: r.name, c: r.color, a: r.cur.y, l: r.life }))];
        this.ui.tabList(true, '<b>Expedition</b><div class="plist">' + rows.map((r) => `<div class="pl"><div class="dot" style="background:#${r.c.toString(16).padStart(6, '0')}"></div><div class="nm">${r.n}</div><div class="tag">${r.l === 2 ? '💀' : r.l === 1 ? '😵' : Math.round(r.a) + ' m'}</div></div>`).join('') + `</div><div class="muted">Seed ${this.seed}${this.net ? ' · Raum ' + this.net.code : ''}</div>`);
      } else this.ui.tabList(false);
      // Kompass
      const hasC = this.inv.held === 'compass';
      let bearing: number | null = null;
      if (hasC) { const next = this.campLit.findIndex((l) => !l); const tgt = next >= 0 ? this.world.camps[next] : this.world.summit; bearing = Math.atan2(tgt.x - c.pos.x, -(tgt.z - c.pos.z)); }
      this.ui.compass(hasC, c.yaw, bearing);
    }
    // Vignette: Kälte/Hitze/Schmerz
    this.hurtV = Math.max(0, this.hurtV - dt * 0.6);
    const cold = st.v.cold, heat = st.v.heat, pois = st.v.poison;
    if (this.hurtV > 0.05) this.ui.vignette('rgba(200,20,30,.85)', this.hurtV);
    else if (cold > 0.15) this.ui.vignette('rgba(120,200,255,.7)', Math.min(1, cold * 1.3));
    else if (heat > 0.15) this.ui.vignette('rgba(255,110,30,.65)', Math.min(1, heat * 1.3));
    else if (pois > 0.12) this.ui.vignette('rgba(150,60,220,.6)', Math.min(1, pois * 1.4));
    else this.ui.vignette('transparent', 0);
    void inp;
  }

  // ---- Debug/Test
  debug() {
    return {
      game: this, teleport: (x: number, y: number, z: number) => { this.ctrl.teleport(new THREE.Vector3(x, y, z)); },
      press: (code: string, down = true) => { if (down) { this.keys.add(code); if (code === 'KeyE') this.eEdge = true; if (code === 'Space') this.jumpEdge = true; } else this.keys.delete(code); },
      grab: (v: boolean) => { this.mouse[0] = v; }, lockFake: () => { this.locked = true; }, unlock: () => { this.locked = false; },
    };
  }
}
function randSeed() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
void MAT; void loadAch;
