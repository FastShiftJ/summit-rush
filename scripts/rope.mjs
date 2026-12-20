import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto('http://127.0.0.1:4173/?debug');
await page.click('#b-solo'); await page.fill('#seed', 'TEST42'); await page.click('#go');
await page.waitForFunction(() => window.__game && window.__game.state === 'playing', null, { timeout: 120000 });
const ev = (f, a) => page.evaluate(f, a);
const waitFor = async (f, a, to = 30000) => { const t = Date.now(); while (Date.now() - t < to) { if (await page.evaluate(f, a)) return true; await page.waitForTimeout(250); } return false; };
const ok = (name, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + name + ' ' + extra);
await ev(() => { window.__sr.lockFake(); });
// Kante: erstes Ledge nach dem Strand
const info = await ev(() => {
  const g = window.__game, w = g.world; const P = w.pieces.find((p, i) => p.kind === 'ledge' && p.biome === 0);
  let best = null;
  for (let ang = w.campAngles[0] - 1; ang < w.campAngles[0] + 1 && !best; ang += 0.03) {
    const s = w.solve(P.r0 - 1.5, ang); const y = w.surfaceY(s.x, s.z); const l = Math.hypot(s.x, s.z); const dx = s.x / l, dz = s.z / l;
    let good = false, bad = false;
    for (let d = 0.3; d <= 3.4; d += 0.3) { const x = s.x + dx * d, z = s.z + dz * d; if (w.surfaceY(x, z) > y + 0.4) { bad = true; break; } if (w.sdf(x, y - 1.3, z) > 0.4) good = true; }
    if (good && !bad) best = { s, y, yaw: Math.atan2(-dx, -dz) };
  }
  if (!best) return null;
  g.ctrl.teleport(new g.ctrl.pos.constructor(best.s.x, best.y + 0.3, best.s.z)); g.ctrl.yaw = best.yaw; g.ctrl.pitch = 0;
  g.inv.clear(); g.inv.slots[0] = 'rope'; g.inv.sel = 0; return { ...best, ledgeR: [P.r1, P.r0], h: P.h0 };
});
console.log(JSON.stringify(info));
await waitFor(() => window.__game.ctrl.mode === 'ground');
await ev(() => { window.__game.useHeld(true); });
await page.waitForTimeout(800);
const rope = await ev(() => window.__game.ropes[0]); console.log('toasts:', await ev(() => document.querySelector('#toasts').innerText), 'mode', await ev(() => window.__game.ctrl.mode), await ev(() => { const g = window.__game, p = g.ctrl.pos, w = g.world; const out = []; for (let d = 0; d <= 5; d += 0.5) { const x = p.x - Math.sin(g.ctrl.yaw) * d, z = p.z - Math.cos(g.ctrl.yaw) * d; out.push([d, +w.sdf(x, p.y - 1.3, z).toFixed(2), +w.surfaceY(x, z).toFixed(1)]); } return JSON.stringify(out) + ' feet ' + p.y.toFixed(1); }));
ok('Seil platziert', !!rope, JSON.stringify(rope));
if (rope) {
  // unter das Seil stellen
  await ev(() => { const g = window.__game; const r = g.ropes[0]; g.ctrl.teleport(new g.ctrl.pos.constructor(r.x - r.fx * 0.2, r.bottom + 0.2, r.z - r.fz * 0.2)); g.ctrl.yaw = Math.atan2(-r.fx, -r.fz); g.ctrl.pitch = 0.3; });
  await waitFor(() => window.__game.ctrl.mode !== 'air', null, 15000);
  await page.keyboard.down('KeyW'); await ev(() => window.__sr.grab(true));
  let reached = false;
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(500);
    const s = await ev(() => { const c = window.__game.ctrl; return { why: c.why, m: c.mode, y: +c.pos.y.toFixed(1), st: +window.__game.status.stamina.toFixed(2) }; });
    if (i % 4 === 0) console.log(JSON.stringify(s), 'top', rope.top);
    if (s.m === 'ground' && s.y > rope.top - 0.5) { reached = true; break; }
  }
  ok('Seil hochgeklettert & oben angekommen', reached);
}
console.log('errors', errors.slice(0, 5));
await browser.close();
