import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.goto('http://127.0.0.1:4173/?debug');
await page.click('#b-solo'); await page.fill('#seed', 'TEST42'); await page.click('#go');
await page.waitForFunction(() => window.__game && window.__game.state === 'playing', null, { timeout: 120000 });
const r = await page.evaluate(() => {
  const g = window.__game; const out = [];
  g.scenery.group.children.forEach((c) => { if (c.isInstancedMesh) { const a = c.geometry.attributes; const p = c.geometry.attributes.position; let nan = 0; for (let i = 0; i < p.array.length; i++) if (!isFinite(p.array[i])) nan++; const n = c.geometry.attributes.normal; let nn = 0; for (let i = 0; i < n.array.length; i++) if (!isFinite(n.array[i])) nn++; out.push({ count: c.count, verts: p.count, nan, nn, color0: c.instanceColor ? Array.from(c.instanceColor.array.slice(0, 3)).map(x=>+x.toFixed(2)) : null, vc: Array.from(a.color.array.slice(0,3)).map(x=>+x.toFixed(2)) }); } });
  return out;
});
console.log(JSON.stringify(r, null, 0));
await browser.close();
