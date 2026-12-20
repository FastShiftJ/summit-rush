import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto('http://127.0.0.1:4173/?debug');
await page.click('#b-solo'); await page.fill('#seed', process.argv[2] || 'TEST42'); await page.click('#go');
await page.waitForFunction(() => window.__game && window.__game.state === 'playing', null, { timeout: 120000 });
await page.evaluate(() => { const g = window.__game; g.locked = true; g.tpv = true; const s = g.world.spawn; g.ctrl.yaw = Math.atan2(s.x, s.z); });
const snap = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => { const g = window.__game, c = g.ctrl; return { p: c.pos.toArray().map(x => +x.toFixed(1)), m: c.mode, st: +g.status.stamina.toFixed(2), inj: +g.status.v.injury.toFixed(2), why: c.why, mat: c.grabMat, n: c.grabN.toArray().map(x=>+x.toFixed(2)) }; })));
await page.waitForTimeout(1500); await snap('start');
await page.keyboard.down('KeyW');
for (let i = 0; i < 8; i++) { await page.waitForTimeout(1000); await snap('walk' + i); const m = await page.evaluate(() => window.__game.ctrl.mode); }
await page.evaluate(() => { window.__sr.grab(true); });
for (let i = 0; i < 14; i++) { await page.waitForTimeout(1000); await snap('climb' + i); }
await page.evaluate(() => { window.__sr.grab(false); });
await page.keyboard.up('KeyW');
for (let i = 0; i < 5; i++) { await page.waitForTimeout(1000); await snap('after' + i); }
console.log('errors', errors.slice(0, 8));
await browser.close();
