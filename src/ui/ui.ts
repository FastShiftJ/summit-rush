import './style.css';
import { Settings, saveSettings } from './settings';
import { PLAYER_COLORS } from '../player/avatar';
import { ACH, loadAch } from './achievements';
import { PlayerInfo } from '../net/net';
import { STATUS_ORDER, STATUS_META, StatusKey } from '../status/status';
import { ITEMS, ItemId } from '../data/items';

export interface Summary { won: boolean; time: number; height: number; falls: number; eaten: number; deaths: number; revives: number; players: number; seed: string; newAch: string[] }
export interface UICallbacks {
  solo(seed: string): void; host(): void; join(code: string): void; startHost(): void; ready(r: boolean): void;
  leave(): void; resume(): void; settingsChanged(s: Settings): void; backToMenu(): void; swapSlots(a: number, b: number): void;
}
const $ = (h: string) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstElementChild as HTMLElement; };
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
export const fmtTime = (s: number) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + String(r).padStart(2, '0'); };

export class UI {
  root = document.getElementById('ui')!;
  screen: HTMLElement | null = null;
  hud!: HTMLElement;
  private els: Record<string, HTMLElement> = {};
  private toastBox!: HTMLElement;
  private slotEls: HTMLElement[] = [];
  private lastSegKey = '';
  constructor(public s: Settings, private cb: UICallbacks, public onUi: (k: 'click' | 'ok' | 'err' | 'hover') => void) {
    this.buildHUD(); this.root.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.btn')) this.onUi('click'); });
  }

  // ------------------------------------------------------------ Screens
  private setScreen(el: HTMLElement | null) {
    this.screen?.remove(); this.screen = el; if (el) this.root.appendChild(el);
    this.hud.classList.toggle('hidden', !!el && !el.classList.contains('overlay'));
  }
  hideScreen() { this.setScreen(null); this.hud.classList.remove('hidden'); }
  hudVisible(v: boolean) { this.hud.classList.toggle('hidden', !v); }

  private nameBlock() {
    const sw = PLAYER_COLORS.map((c) => `<div class="sw ${c === this.s.color ? 'sel' : ''}" data-c="${c}" style="background:${hex(c)}"></div>`).join('');
    return `<label class="f">Spielername</label><input type="text" id="pname" maxlength="14" placeholder="Dein Name" value="${this.s.name.replace(/"/g, '')}"><label class="f">Farbe</label><div class="swatches">${sw}</div>`;
  }
  private wireName(el: HTMLElement) {
    const inp = el.querySelector('#pname') as HTMLInputElement | null;
    inp?.addEventListener('input', () => { this.s.name = inp.value.trim().slice(0, 14); saveSettings(this.s); });
    el.querySelectorAll<HTMLElement>('.sw').forEach((sw) => sw.addEventListener('click', () => {
      this.s.color = +sw.dataset.c!; saveSettings(this.s);
      el.querySelectorAll('.sw').forEach((x) => x.classList.toggle('sel', x === sw)); this.onUi('click');
    }));
  }
  private ensureName() { if (!this.s.name) { this.s.name = 'Kletterer' + Math.floor(Math.random() * 90 + 10); saveSettings(this.s); } }

  showMain() {
    const el = $(`<div class="screen bg"><div class="panel glass">
      <div class="brand"><div class="studio">Fast-Shift_<b>J</b> Studios präsentiert</div><h1>SUMMIT RUSH</h1><p>Erklimmt gemeinsam den Berg. Überlebt. Kommt zurück.</p></div>
      ${this.nameBlock()}<div class="sep"></div>
      <button class="btn primary" id="b-solo">▶ Solo spielen</button>
      <div class="row"><button class="btn" id="b-host">Raum erstellen</button><button class="btn" id="b-join">Beitreten</button></div>
      <div class="row"><button class="btn" id="b-set">Einstellungen</button><button class="btn" id="b-ctl">Steuerung</button><button class="btn" id="b-ach">Abzeichen</button></div>
      <div class="muted" style="text-align:center;margin-top:12px">1–4 Spieler · zufälliger Berg pro Seed · läuft komplett im Browser</div>
    </div></div>`);
    this.wireName(el); this.setScreen(el);
    el.querySelector('#b-solo')!.addEventListener('click', () => { this.ensureName(); this.showSolo(); });
    el.querySelector('#b-host')!.addEventListener('click', () => { this.ensureName(); this.cb.host(); });
    el.querySelector('#b-join')!.addEventListener('click', () => { this.ensureName(); this.showJoin(); });
    el.querySelector('#b-set')!.addEventListener('click', () => this.showSettings(() => this.showMain()));
    el.querySelector('#b-ctl')!.addEventListener('click', () => this.showControls(() => this.showMain()));
    el.querySelector('#b-ach')!.addEventListener('click', () => this.showAchievements());
  }
  showSolo() {
    const seed = Math.random().toString(36).slice(2, 8).toUpperCase();
    const el = $(`<div class="screen bg"><div class="panel glass"><h2>Solo-Expedition</h2>
      <p class="muted">Jeder Seed erzeugt einen anderen Berg. Gleicher Seed = gleiche Welt (auch für Freunde im Koop).</p>
      <label class="f">Seed</label><input type="text" id="seed" value="${seed}" maxlength="24">
      <button class="btn primary" id="go" style="margin-top:16px">Los geht's</button><button class="btn" id="back">Zurück</button></div></div>`);
    this.setScreen(el);
    el.querySelector('#go')!.addEventListener('click', () => this.cb.solo((el.querySelector('#seed') as HTMLInputElement).value.trim() || seed));
    el.querySelector('#back')!.addEventListener('click', () => this.showMain());
  }
  showJoin(err = '') {
    const el = $(`<div class="screen bg"><div class="panel glass"><h2>Raum beitreten</h2>
      <label class="f">Raumcode</label><input type="text" class="code" id="code" maxlength="6" placeholder="K7Q2MX" autocomplete="off">
      <div class="err" id="err">${err}</div>
      <button class="btn primary" id="go">Verbinden</button><button class="btn" id="back">Zurück</button></div></div>`);
    this.setScreen(el);
    const inp = el.querySelector('#code') as HTMLInputElement; setTimeout(() => inp.focus(), 50);
    const go = () => { const c = inp.value.trim().toUpperCase(); if (c.length !== 6) { (el.querySelector('#err') as HTMLElement).textContent = 'Der Code hat 6 Zeichen.'; return; } (el.querySelector('#go') as HTMLButtonElement).disabled = true; (el.querySelector('#err') as HTMLElement).textContent = 'Verbinde …'; this.cb.join(c); };
    el.querySelector('#go')!.addEventListener('click', go); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    el.querySelector('#back')!.addEventListener('click', () => this.showMain());
  }
  showLobby(players: PlayerInfo[], isHost: boolean, code: string, myId: string, status = '') {
    const rows = players.map((p) => `<div class="pl"><div class="dot" style="background:${hex(p.color)}"></div><div class="nm">${p.name.replace(/</g, '&lt;')}${p.id === myId ? ' (du)' : ''}</div><div class="tag ${p.ready ? 'ok' : 'wait'}">${p.host ? 'Host' : p.ready ? '✓ bereit' : 'wartet …'}</div></div>`).join('');
    const me = players.find((p) => p.id === myId);
    const allReady = players.every((p) => p.ready);
    const el = $(`<div class="screen bg"><div class="panel glass"><h2>Lobby</h2>
      <div class="muted" style="text-align:center">Raumcode – teile ihn mit deinen Freunden</div>
      <div class="roomcode" id="rc" title="Klicken zum Kopieren">${code}</div>
      <div class="plist">${rows}</div><div class="muted">${players.length}/4 Spieler</div><div class="err" id="err" style="color:#ffb25e">${status}</div>
      ${isHost ? `<button class="btn primary" id="start" ${allReady ? '' : 'disabled'}>${allReady ? 'Runde starten' : 'Warte auf Bereit …'}</button>` : `<button class="btn primary" id="rdy">${me?.ready ? 'Nicht bereit' : 'Bereit'}</button>`}
      <button class="btn" id="leave">Verlassen</button></div></div>`);
    this.setScreen(el);
    el.querySelector('#rc')!.addEventListener('click', () => { navigator.clipboard?.writeText(code).catch(() => 0); this.toast('Code kopiert', 'acc'); });
    el.querySelector('#start')?.addEventListener('click', () => this.cb.startHost());
    el.querySelector('#rdy')?.addEventListener('click', () => this.cb.ready(!me?.ready));
    el.querySelector('#leave')!.addEventListener('click', () => this.cb.leave());
  }
  showLoading(text: string, pct: number) {
    let el = this.screen?.classList.contains('loading') ? this.screen : null;
    if (!el) { el = $(`<div class="screen bg loading"><div class="panel glass"><div class="brand"><div class="studio">Fast-Shift_<b>J</b> Studios</div><h1>SUMMIT RUSH</h1></div><div id="lt" class="muted" style="text-align:center"></div><div class="loadbar"><i id="lb"></i></div></div></div>`); this.setScreen(el); }
    (el.querySelector('#lt') as HTMLElement).textContent = text; (el.querySelector('#lb') as HTMLElement).style.width = Math.round(pct * 100) + '%';
  }
  showMessage(title: string, text: string, onOk: () => void, btn = 'OK') {
    const el = $(`<div class="screen bg"><div class="panel glass"><h2>${title}</h2><p class="muted">${text}</p><button class="btn primary" id="ok">${btn}</button></div></div>`);
    this.setScreen(el); el.querySelector('#ok')!.addEventListener('click', onOk);
  }
  showSettings(back: () => void, overlay = false) {
    const s = this.s;
    const el = $(`<div class="screen ${overlay ? 'overlay' : 'bg'}" style="${overlay ? 'background:rgba(5,6,9,.55);backdrop-filter:blur(8px)' : ''}"><div class="panel glass wide"><h2>Einstellungen</h2>
      <div class="slider"><span>Grafikqualität</span><select id="q"><option value="low">Niedrig</option><option value="medium">Mittel</option><option value="high">Hoch</option><option value="ultra">Ultra</option></select></div>
      <div class="slider"><span>Mausempfindlichkeit</span><input type="range" id="sens" min="0.2" max="3" step="0.05" value="${s.sens}"><b id="sensv"></b></div>
      <div class="slider"><span>Sichtfeld (FOV)</span><input type="range" id="fov" min="60" max="110" step="1" value="${s.fov}"><b id="fovv"></b></div>
      <div class="slider"><span>Lautstärke</span><input type="range" id="vol" min="0" max="1" step="0.01" value="${s.volume}"><b id="volv"></b></div>
      <div class="slider"><span>Steuerung anzeigen</span><input type="checkbox" id="sc" ${s.showControls ? 'checked' : ''} style="accent-color:#ff8a1f;width:20px;height:20px"></div>
      <div class="slider"><span>Dritte Person (V)</span><input type="checkbox" id="tp" ${s.thirdPerson ? 'checked' : ''} style="accent-color:#ff8a1f;width:20px;height:20px"></div>
      <p class="muted">Grafikänderungen greifen beim nächsten Rundenstart.</p>
      <button class="btn primary" id="ok">Fertig</button></div></div>`);
    (el.querySelector('#q') as HTMLSelectElement).value = s.quality;
    const upd = () => {
      s.quality = (el.querySelector('#q') as HTMLSelectElement).value as any; s.sens = +(el.querySelector('#sens') as HTMLInputElement).value; s.fov = +(el.querySelector('#fov') as HTMLInputElement).value;
      s.volume = +(el.querySelector('#vol') as HTMLInputElement).value; s.showControls = (el.querySelector('#sc') as HTMLInputElement).checked; s.thirdPerson = (el.querySelector('#tp') as HTMLInputElement).checked;
      (el.querySelector('#sensv') as HTMLElement).textContent = s.sens.toFixed(2); (el.querySelector('#fovv') as HTMLElement).textContent = s.fov + '°'; (el.querySelector('#volv') as HTMLElement).textContent = Math.round(s.volume * 100) + '%';
      saveSettings(s); this.cb.settingsChanged(s);
    };
    el.querySelectorAll('input,select').forEach((i) => i.addEventListener('input', upd)); upd();
    this.setScreen(el); el.querySelector('#ok')!.addEventListener('click', back);
  }
  controlsHTML() {
    return `<div class="keys"><kbd>W A S D</kbd><span>Laufen · beim Klettern: hoch/runter/seitlich</span><kbd>Shift</kbd><span>Sprinten (kostet Ausdauer)</span><kbd>Leertaste</kbd><span>Springen · beim Klettern: <b>Hechtsprung</b> nach oben</span><kbd>Linksklick halten</kbd><span>Greifen / Klettern, an Seilen hängen</span><kbd>Rechtsklick</kbd><span>Item benutzen (halten: Fernglas, Marshmallow rösten)</span><kbd>E</kbd><span>Aufheben / Interagieren (Gepäck, Lagerfeuer, Wiederbeleben halten)</span><kbd>Q</kbd><span>Item werfen</span><kbd>G</kbd><span>Item einem Mitspieler geben</span><kbd>F</kbd><span>Hand reichen (halten) – Mitspieler am Fels zieht sich hoch</span><kbd>1 2 3 / Mausrad</kbd><span>Slot wählen</span><kbd>B</kbd><span>Rucksack öffnen (Klick tauscht Slots)</span><kbd>C</kbd><span>Hinsetzen (Ausdauer regeneriert)</span><kbd>V</kbd><span>Ego-/Third-Person umschalten</span><kbd>Tab</kbd><span>Mitspieler anzeigen</span><kbd>Esc</kbd><span>Pause</span></div>`;
  }
  showControls(back: () => void, overlay = false) {
    const el = $(`<div class="screen ${overlay ? 'overlay' : 'bg'}" style="${overlay ? 'background:rgba(5,6,9,.55);backdrop-filter:blur(8px)' : ''}"><div class="panel glass wide"><h2>Steuerung</h2>${this.controlsHTML()}<button class="btn primary" id="ok" style="margin-top:16px">Verstanden</button></div></div>`);
    this.setScreen(el); el.querySelector('#ok')!.addEventListener('click', back);
  }
  showAchievements() {
    const got = loadAch();
    const rows = ACH.map((a) => `<div class="ach ${got[a.id] ? 'got' : ''}"><div class="ic">${a.icon}</div><div><b>${a.name}</b><span>${a.desc}</span></div></div>`).join('');
    const el = $(`<div class="screen bg"><div class="panel glass wide"><h2>Abzeichen (${Object.keys(got).length}/${ACH.length})</h2>${rows}<button class="btn primary" id="ok" style="margin-top:12px">Zurück</button></div></div>`);
    this.setScreen(el); el.querySelector('#ok')!.addEventListener('click', () => this.showMain());
  }
  showPause(multi: boolean) {
    const el = $(`<div class="screen overlay" style="background:rgba(5,6,9,.55);backdrop-filter:blur(8px)"><div class="panel glass"><h2>Pause</h2>
      ${multi ? '<p class="muted">Im Mehrspieler läuft das Spiel weiter.</p>' : ''}
      <button class="btn primary" id="res">Weiterspielen</button><button class="btn" id="set">Einstellungen</button><button class="btn" id="ctl">Steuerung</button><button class="btn" id="lv">Zum Hauptmenü</button></div></div>`);
    this.setScreen(el);
    el.querySelector('#res')!.addEventListener('click', () => this.cb.resume());
    el.querySelector('#set')!.addEventListener('click', () => this.showSettings(() => this.showPause(multi), true));
    el.querySelector('#ctl')!.addEventListener('click', () => this.showControls(() => this.showPause(multi), true));
    el.querySelector('#lv')!.addEventListener('click', () => this.cb.leave());
  }
  showSummary(sm: Summary) {
    const ach = sm.newAch.map((id) => ACH.find((a) => a.id === id)).filter(Boolean).map((a) => `<div class="ach got"><div class="ic">${a!.icon}</div><div><b>${a!.name}</b><span>${a!.desc}</span></div></div>`).join('');
    const el = $(`<div class="screen bg"><div class="panel glass wide"><div class="brand"><div class="studio">${sm.won ? 'Rettung eingetroffen' : 'Expedition beendet'}</div><h1>${sm.won ? 'Gipfel erreicht!' : 'Zusammenfassung'}</h1><p>Seed ${sm.seed} · ${sm.players} Spieler</p></div>
      <div class="stats"><div class="stat"><b>${Math.round(sm.height)} m</b><span>Max. Höhe</span></div><div class="stat"><b>${fmtTime(sm.time)}</b><span>Zeit</span></div><div class="stat"><b>${sm.falls}</b><span>Stürze</span></div><div class="stat"><b>${sm.eaten}</b><span>Gegessen</span></div><div class="stat"><b>${sm.deaths}</b><span>Tode</span></div><div class="stat"><b>${sm.revives}</b><span>Wiederbelebt</span></div></div>
      ${ach ? '<label class="f">Neue Abzeichen</label>' + ach : ''}
      <button class="btn primary" id="ok">Hauptmenü</button></div></div>`);
    this.setScreen(el); el.querySelector('#ok')!.addEventListener('click', () => this.cb.backToMenu());
  }

  // ------------------------------------------------------------ HUD
  private buildHUD() {
    this.hud = $(`<div id="hud" class="hidden">
      <div id="vignette"></div><div id="crosshair"></div>
      <div id="top-left" class="glass"><div class="biome" id="biome">Strand</div><b id="alt">0 m</b><div class="muted" id="clock"></div></div>
      <div id="compass" class="glass hidden"><div class="mid"></div><div class="tape" id="tape"></div><div class="tgt" id="tgt">🔥</div></div>
      <div id="team"></div><div id="toasts"></div><div id="prompt" class="glass hidden"></div><div id="msg-center" class="glass hidden"></div>
      <div id="helpline" class="glass"></div>
      <div id="bottom"><div id="hotbar"></div><div id="stamwrap"><div id="stamicons"></div><div id="stambar"><div id="stamfill"></div><div id="stamsegs"></div><div id="stamtxt"></div></div></div></div>
      <div id="backpack" class="glass hidden"><b>Rucksack</b><div class="muted">Klicke zwei Slots nacheinander, um sie zu tauschen.</div><div class="grid" id="bpgrid"></div></div>
      <div id="tabs" class="glass hidden"></div>
      <div id="fade"></div>
    </div>`);
    this.root.appendChild(this.hud);
    for (const id of ['biome', 'alt', 'clock', 'compass', 'tape', 'tgt', 'team', 'prompt', 'msg-center', 'helpline', 'hotbar', 'stamicons', 'stambar', 'stamfill', 'stamsegs', 'stamtxt', 'backpack', 'bpgrid', 'tabs', 'vignette', 'crosshair', 'fade']) this.els[id] = this.hud.querySelector('#' + id) as HTMLElement;
    this.toastBox = this.hud.querySelector('#toasts') as HTMLElement;
    for (let i = 0; i < 3; i++) { const e = $(`<div class="slot glass"><span class="k">${i + 1}</span><span class="ic"></span><span class="nm"></span></div>`); this.els.hotbar.appendChild(e); this.slotEls.push(e); }
    const pk = $(`<div class="slot pack glass" title="Rucksack (B)"><span class="ic">🎒</span></div>`); this.els.hotbar.appendChild(pk); this.slotEls.push(pk);
    this.setControlsHint(this.s.showControls);
  }
  setControlsHint(v: boolean) {
    this.els.helpline.classList.toggle('hidden', !v);
    this.els.helpline.innerHTML = 'WASD Laufen · LMB halten Greifen · Leertaste Hechtsprung<br>E Interagieren · Q Werfen · F Hand reichen · B Rucksack · Esc Pause';
  }
  toast(msg: string, kind: 'good' | 'bad' | 'acc' | '' = '', ms = 3200) {
    const t = $(`<div class="toast glass ${kind}">${msg}</div>`); this.toastBox.appendChild(t);
    while (this.toastBox.children.length > 4) this.toastBox.firstElementChild!.remove();
    setTimeout(() => t.classList.add('fade'), ms); setTimeout(() => t.remove(), ms + 600);
  }
  prompt(html: string | null) {
    const p = this.els.prompt; if (!html) { p.classList.add('hidden'); this.els.crosshair.classList.remove('act'); return; }
    if (p.innerHTML !== html) p.innerHTML = html; p.classList.remove('hidden'); this.els.crosshair.classList.add('act');
  }
  centerMsg(html: string | null) { const m = this.els['msg-center']; if (!html) m.classList.add('hidden'); else { if (m.innerHTML !== html) m.innerHTML = html; m.classList.remove('hidden'); } }
  fade(v: number) { this.els.fade.style.opacity = String(v); }
  vignette(color: string, v: number) { this.els.vignette.style.background = `radial-gradient(ellipse at center, transparent 45%, ${color} 130%)`; this.els.vignette.style.opacity = String(Math.min(1, v)); }

  drawBar(values: Record<StatusKey, number>, stamina: number, usable: number, storm = false) {
    this.els.stamfill.style.width = (stamina * 100).toFixed(1) + '%';
    let right = 0; const segs: string[] = []; let icons = '';
    for (const k of STATUS_ORDER) {
      const v = values[k]; if (v < 0.004) continue;
      segs.push(`<div class="seg" style="right:${(right * 100).toFixed(2)}%;width:${(v * 100).toFixed(2)}%;background-color:${STATUS_META[k].color}"></div>`);
      if (v > 0.035) icons += `<span title="${STATUS_META[k].name}" style="right:${((right + v / 2) * 100).toFixed(2)}%">${STATUS_META[k].icon}</span>`;
      right += v;
    }
    const key = segs.join('') + icons;
    if (key !== this.lastSegKey) { this.els.stamsegs.innerHTML = segs.join(''); this.els.stamicons.innerHTML = icons; this.lastSegKey = key; }
    this.els.stambar.classList.toggle('low', stamina < 0.12 && usable > 0);
    this.els.stamtxt.textContent = Math.round(stamina * 100) + '';
    void storm;
  }
  drawSlots(slots: (ItemId | null)[], sel: number, packCount: number) {
    for (let i = 0; i < 3; i++) {
      const id = slots[i]; const e = this.slotEls[i]; e.classList.toggle('sel', i === sel);
      (e.querySelector('.ic') as HTMLElement).textContent = id ? ITEMS[id].icon : ''; (e.querySelector('.nm') as HTMLElement).textContent = id ? ITEMS[id].name : '';
    }
    this.slotEls[3].classList.toggle('off', packCount === 0);
    (this.slotEls[3].querySelector('.ic') as HTMLElement).innerHTML = '🎒' + (packCount ? `<sup style="font-size:11px;color:#ff8a1f">${packCount}</sup>` : '');
  }
  showBackpack(v: boolean, slots?: (ItemId | null)[], onPick?: (i: number) => void, picked = -1) {
    const b = this.els.backpack; b.classList.toggle('hidden', !v); if (!v || !slots) return;
    const g = this.els.bpgrid; g.innerHTML = '';
    slots.forEach((id, i) => {
      const e = $(`<div class="slot glass ${i === picked ? 'sel' : ''}"><span class="k">${i < 3 ? i + 1 : ''}</span><span class="ic">${id ? ITEMS[id].icon : ''}</span></div>`);
      e.title = id ? ITEMS[id].name + ' – ' + ITEMS[id].desc : (i < 3 ? 'Hotbar-Slot' : 'Frei');
      e.addEventListener('click', () => onPick?.(i)); g.appendChild(e);
    });
  }
  setTop(biome: string, alt: number, clock: string) { this.els.biome.textContent = biome; this.els.alt.textContent = Math.round(alt) + ' m'; this.els.clock.textContent = clock; }
  team(list: { name: string; color: number; stamina: number; segs: [string, number][]; alt: number; state: string }[]) {
    const h = list.map((m) => {
      let right = 0, sg = '';
      for (const [c, v] of m.segs) { sg += `<div class="sg" style="right:${right * 100}%;width:${v * 100}%;background:${c}"></div>`; right += v; }
      return `<div class="mate glass ${m.state !== 'ok' ? 'down' : ''}"><div class="t"><span style="color:${hex(m.color)}">● ${m.name.replace(/</g, '&lt;')}</span><i>${m.state === 'ko' ? '😵 bewusstlos' : m.state === 'dead' ? '💀 tot' : Math.round(m.alt) + ' m'}</i></div><div class="mini"><div class="fl" style="width:${m.stamina * 100}%"></div>${sg}</div></div>`;
    }).join('');
    if (this.els.team.innerHTML !== h) this.els.team.innerHTML = h;
  }
  tabList(v: boolean, html = '') { this.els.tabs.classList.toggle('hidden', !v); if (v) this.els.tabs.innerHTML = html; }
  compass(on: boolean, yaw: number, targetBearing: number | null) {
    this.els.compass.classList.toggle('hidden', !on); if (!on) return;
    const dirs = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
    // Yaw 0 = Blick nach -Z (Norden). Anzeige: 280px ≙ 160°
    const deg = ((-yaw * 180) / Math.PI + 360) % 360, ppd = 280 / 160;
    let html = '';
    for (let i = -4; i <= 12; i++) {
      const d = i * 45, rel = ((d - deg + 540) % 360) - 180; if (Math.abs(rel) > 90) continue;
      html += `<span style="position:absolute;left:${140 + rel * ppd}px;transform:translateX(-50%)">${dirs[((i % 8) + 8) % 8]}</span>`;
    }
    this.els.tape.innerHTML = html;
    const tgt = this.els.tgt;
    if (targetBearing === null) tgt.style.display = 'none';
    else { const rel = ((((targetBearing * 180) / Math.PI - deg) + 540) % 360) - 180; tgt.style.display = 'flex'; tgt.style.left = Math.max(6, Math.min(254, 140 + rel * ppd - 8)) + 'px'; }
  }
}
