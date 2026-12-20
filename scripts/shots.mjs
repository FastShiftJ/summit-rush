// Mehrere Screenshots aus verschiedenen Positionen: node scripts/shots.mjs outprefix seed
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const pre = process.argv[2] || 'shot'; const seed = process.argv[3] || 'TEST42';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto('http://127.0.0.1:4173/?debug');
await page.click('#b-solo'); await page.fill('#seed', seed); await page.click('#go');
await page.waitForFunction(() => window.__game && window.__game.state === 'playing', null, { timeout: 120000 });
await page.evaluate(() => { const g = window.__game; g.locked = true; g.tpv = true; g.paused = false; });
const views = JSON.parse(process.argv[4] || '[]');
const defaults = [
  { n: 'spawn', f: (g) => { const s = g.world.spawn; g.ctrl.teleport(new g.ctrl.pos.constructor(s.x, s.y + 1, s.z)); g.ctrl.yaw = Math.atan2(s.x, s.z); g.ctrl.pitch = -0.1; } },
];
await page.waitForTimeout(2500);
for (const v of (views.length ? views : [{ n: 'spawn' }])) {
  await page.evaluate((v) => {
    const g = window.__game; const w = g.world; const V = g.ctrl.pos.constructor;
    let p = v.pos; if (v.camp !== undefined) { const c = w.camps[v.camp]; p = [c.x + (v.dx || 0), c.y + 1.2, c.z + (v.dz || 0)]; }
    if (v.spawn) { const s = w.spawn; p = [s.x, s.y + 1, s.z]; }
    if (v.summit) { const s = w.summit; p = [s.x + 3, s.y + 1.5, s.z + 3]; }
    if (p) g.ctrl.teleport(new V(p[0], p[1], p[2]));
    if (v.yaw !== undefined) g.ctrl.yaw = v.yaw; if (v.lookAtCenter) { g.ctrl.yaw = Math.atan2(g.ctrl.pos.x, g.ctrl.pos.z); }
    if (v.pitch !== undefined) g.ctrl.pitch = v.pitch; if (v.tpv !== undefined) g.tpv = v.tpv; if (v.time !== undefined) g.t0 = Date.now() - ((v.time - 0.28) * 660 * 1000);
  }, v);
  await page.waitForTimeout(v.wait || 3500);
  await page.screenshot({ path: `${pre}-${v.n}.png` });
  console.log(v.n, JSON.stringify(await page.evaluate(() => { const g = window.__game; return { pos: g.ctrl.pos.toArray().map(x => +x.toFixed(1)), mode: g.ctrl.mode, chunks: g.terrain.chunks.size }; })));
}
console.log('errors', errors.slice(0, 8));
await browser.close();
