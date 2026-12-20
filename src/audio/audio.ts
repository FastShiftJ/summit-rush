/** Prozeduraler Sound über Web Audio: Wind, Schritte, Greifen, Sturz, Feuer, UI. */
export class AudioSys {
  ctx: AudioContext | null = null;
  master!: GainNode;
  volume = 0.7;
  private wind!: { gain: GainNode; filt: BiquadFilterNode };
  private fire!: GainNode;
  private noiseBuf!: AudioBuffer;
  private whoosh!: { gain: GainNode; filt: BiquadFilterNode };
  private lastPop = 0;

  /** Muss aus einer Nutzergeste heraus aufgerufen werden. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as any).webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.volume; this.master.connect(c.destination);
    const len = c.sampleRate * 2; this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); let b0 = 0, b1 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.98 * b0 + 0.02 * w; b1 = 0.9 * b1 + 0.1 * w; d[i] = (b0 * 6 + b1 * 0.8 + w * 0.2); }
    const loop = (filtType: BiquadFilterType, freq: number, q: number) => {
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = filtType; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start();
      return { gain: g, filt: f };
    };
    this.wind = loop('bandpass', 500, 0.7);
    this.whoosh = loop('lowpass', 800, 0.5);
    const fl = loop('highpass', 1800, 0.4); this.fire = fl.gain;
  }
  setVolume(v: number) { this.volume = v; if (this.master) this.master.gain.value = v; }

  /** Dauerhafte Geräusche pro Frame: altitude 0..1, storm 0..1, fall = Fallgeschwindigkeit, fireNear 0..1 */
  update(altitude: number, storm: number, fallSpeed: number, fireNear: number, t: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const w = 0.04 + altitude * 0.18 + storm * 0.35;
    this.wind.gain.gain.setTargetAtTime(w, now, 0.4);
    this.wind.filt.frequency.setTargetAtTime(380 + altitude * 500 + storm * 700 + Math.sin(t * 0.5) * 120, now, 0.3);
    const f = Math.max(0, Math.min(1, (fallSpeed - 8) / 30));
    this.whoosh.gain.gain.setTargetAtTime(f * 0.7, now, 0.08);
    this.whoosh.filt.frequency.setTargetAtTime(500 + f * 2500, now, 0.1);
    this.fire.gain.setTargetAtTime(fireNear * 0.03 * (0.6 + Math.random() * 0.8), now, 0.05);
    if (fireNear > 0.1 && t - this.lastPop > 0.12 && Math.random() < 0.3) { this.lastPop = t; this.tone(900 + Math.random() * 2500, 0.03, 0.05 * fireNear, 'square'); }
  }
  private burst(dur: number, freq: number, vol: number, type: BiquadFilterType = 'lowpass', q = 1) {
    if (!this.ctx) return; const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.6 + Math.random() * 0.8;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); const t = c.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', slideTo?: number) {
    if (!this.ctx) return; const c = this.ctx; const t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  /** surf: 0 normal, 1 Sprint; mat: Oberflächen-Index */
  step(sprint: number, mat: number) {
    const f = [900, 1400, 700, 500, 300][mat] ?? 800; this.burst(0.09 + sprint * 0.03, f, 0.12 + sprint * 0.06, 'lowpass', 0.8);
  }
  grab() { this.burst(0.07, 2200, 0.16, 'bandpass', 3); this.tone(180, 0.08, 0.06, 'triangle'); }
  leap() { this.burst(0.25, 1200, 0.15, 'bandpass', 1); }
  land(h: number) { const v = Math.min(1, h / 25); this.burst(0.18 + v * 0.3, 250 + 200 * (1 - v), 0.2 + v * 0.7, 'lowpass', 1); if (h > 6) this.tone(80, 0.3, 0.25 * v + 0.1, 'sine', 40); }
  hurt() { this.tone(160, 0.35, 0.28, 'sawtooth', 60); this.burst(0.2, 400, 0.3); }
  eat() { for (let i = 0; i < 3; i++) setTimeout(() => this.burst(0.07, 1800, 0.1, 'bandpass', 2), i * 120); }
  heal() { this.tone(520, 0.12, 0.1, 'sine'); setTimeout(() => this.tone(780, 0.2, 0.1, 'sine'), 110); }
  ui(kind: 'click' | 'ok' | 'err' | 'hover' = 'click') {
    if (kind === 'click') this.tone(660, 0.06, 0.08, 'triangle');
    else if (kind === 'hover') this.tone(900, 0.03, 0.025, 'sine');
    else if (kind === 'ok') { this.tone(520, 0.1, 0.1, 'triangle'); setTimeout(() => this.tone(780, 0.16, 0.1, 'triangle'), 90); }
    else { this.tone(200, 0.2, 0.12, 'sawtooth', 120); }
  }
  light() { this.burst(0.5, 3000, 0.25, 'highpass'); this.tone(300, 0.4, 0.1, 'sawtooth', 700); }
  open() { this.burst(0.15, 1500, 0.15, 'bandpass', 2); this.tone(240, 0.2, 0.08, 'square', 120); }
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.5, 0.14, 'triangle'), i * 160)); }
  rope() { this.burst(0.3, 900, 0.15, 'bandpass', 1.5); }
}
