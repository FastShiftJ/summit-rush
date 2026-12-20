import type { Game } from '../game';

/** Touch-Steuerung: Joystick links, Blick per Wischen rechts, Aktions-Buttons. */
export class TouchControls {
  private joy = { id: -1, ox: 0, oy: 0 };
  private look = { id: -1, x: 0, y: 0 };
  private base!: HTMLElement; private knob!: HTMLElement;
  private sprintOn = false;

  constructor(private g: any /* Game */, parent: HTMLElement) {
    const root = document.createElement('div'); root.id = 'touch';
    root.innerHTML = `
      <div id="tz-joy"></div><div id="tz-look"></div>
      <div id="joy-base"><div id="joy-knob"></div></div>
      <button class="tb" data-k="pause" style="top:14px;left:50%;transform:translateX(-50%)">⏸</button>
      <button class="tb sm" data-k="pack" style="top:22px;left:calc(50% + 46px)">🎒</button>
      <button class="tb sm" data-k="view" style="top:22px;left:calc(50% + 100px)">👁</button>
      <button class="tb sm" data-k="tab" style="top:22px;left:calc(50% + 154px)">👥</button>
      <button class="tb tog" data-k="sprint" style="left:26px;bottom:215px">⚡</button>
      <button class="tb big" data-k="grab" style="right:28px;bottom:34px">✊<small>Greifen</small></button>
      <button class="tb" data-k="jump" style="right:150px;bottom:30px">⤒<small>Sprung</small></button>
      <button class="tb" data-k="use" style="right:28px;bottom:166px">🖐<small>Nutzen</small></button>
      <button class="tb" data-k="act" style="right:130px;bottom:128px">E</button>
      <button class="tb sm" data-k="throw" style="right:222px;bottom:128px">Q</button>
      <button class="tb sm" data-k="give" style="right:222px;bottom:188px">G</button>
      <button class="tb sm" data-k="sit" style="left:26px;bottom:150px">C</button>
      <button class="tb sm" data-k="hand2" style="left:92px;bottom:150px">F</button>`;
    parent.appendChild(root);
    this.base = root.querySelector('#joy-base')!; this.knob = root.querySelector('#joy-knob')!;
    const opt = { passive: false } as AddEventListenerOptions;
    const zj = root.querySelector('#tz-joy')!, zl = root.querySelector('#tz-look')!;
    zj.addEventListener('touchstart', (e) => this.joyStart(e as TouchEvent), opt);
    zl.addEventListener('touchstart', (e) => this.lookStart(e as TouchEvent), opt);
    addEventListener('touchmove', (e) => this.move(e), opt);
    addEventListener('touchend', (e) => this.end(e)); addEventListener('touchcancel', (e) => this.end(e));
    root.querySelectorAll<HTMLElement>('.tb').forEach((b) => {
      const k = b.dataset.k!;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); this.btn(k, true); }, opt);
      const up = (e: Event) => { e.preventDefault(); b.classList.remove('on'); this.btn(k, false); };
      b.addEventListener('touchend', up, opt); b.addEventListener('touchcancel', up, opt);
    });
    // Hotbar antippen
    const bar = document.getElementById('hotbar');
    bar?.querySelectorAll<HTMLElement>('.slot').forEach((s, i) => s.addEventListener('touchstart', (e) => { e.preventDefault(); if (i < 3) this.g.inv.select(i); else this.btn('pack', true); }, opt));
  }

  private joyStart(e: TouchEvent) {
    e.preventDefault(); const t = e.changedTouches[0]; if (this.joy.id >= 0) return;
    this.joy = { id: t.identifier, ox: t.clientX, oy: t.clientY };
    this.base.style.display = 'block'; this.base.style.left = t.clientX - 60 + 'px'; this.base.style.top = t.clientY - 60 + 'px'; this.knob.style.transform = 'translate(0,0)';
  }
  private lookStart(e: TouchEvent) {
    e.preventDefault(); const t = e.changedTouches[0]; if (this.look.id >= 0) return;
    this.look = { id: t.identifier, x: t.clientX, y: t.clientY };
  }
  private move(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.joy.id) {
        e.preventDefault();
        let dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy; const l = Math.hypot(dx, dy), R = 60;
        if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
        this.knob.style.transform = `translate(${dx}px,${dy}px)`;
        this.g.touch.x = dx / R; this.g.touch.y = -dy / R;
        this.g.touch.fast = Math.hypot(dx, dy) / R > 0.97;
      } else if (t.identifier === this.look.id) {
        e.preventDefault();
        this.g.mdx += (t.clientX - this.look.x) * 1.7 * this.g.s.sens; this.g.mdy += (t.clientY - this.look.y) * 1.7 * this.g.s.sens;
        this.look.x = t.clientX; this.look.y = t.clientY;
      }
    }
  }
  private end(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.joy.id) { this.joy.id = -1; this.base.style.display = 'none'; this.g.touch.x = 0; this.g.touch.y = 0; this.g.touch.fast = false; }
      if (t.identifier === this.look.id) this.look.id = -1;
    }
  }
  private btn(k: string, down: boolean) {
    const g = this.g;
    switch (k) {
      case 'grab': g.mouse[0] = down; break;
      case 'use': g.mouse[2] = down; if (down) g.rEdge = true; break;
      case 'jump': if (down) g.jumpEdge = true; break;
      case 'act': if (down) g.eEdge = true; if (down) g.keys.add('KeyE'); else g.keys.delete('KeyE'); break;
      case 'throw': if (down) g.qEdge = true; break;
      case 'give': if (down) g.gEdge = true; break;
      case 'sit': if (down) g.sitEdge = true; break;
      case 'hand2': if (down) g.keys.add('KeyF'); else g.keys.delete('KeyF'); break;
      case 'sprint': if (down) { this.sprintOn = !this.sprintOn; g.touch.sprint = this.sprintOn; document.querySelector('[data-k=sprint]')?.classList.toggle('tog-on', this.sprintOn); } break;
      case 'pack': if (down) g.toggleBackpack(); break;
      case 'view': if (down) g.tpv = !g.tpv; break;
      case 'tab': g.showTab = down; break;
      case 'pause': if (down) g.pause(); break;
    }
  }
}
