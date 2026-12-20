// Prüft, ob das Terrain schwebende Fetzen enthält (Zusammenhangskomponenten über alle Chunks)
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
await page.goto('http://127.0.0.1:4173/?debug');
await page.click('#b-solo'); await page.fill('#seed', process.argv[2] || 'TEST42'); await page.click('#go');
await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 120000 });
await page.waitForFunction(() => window.__game.terrain.progressAll() > 0.999, null, { timeout: 120000 });
const r = await page.evaluate(() => {
  const parent = new Map(); const key = (x, y, z) => Math.round(x * 50) + ',' + Math.round(y * 50) + ',' + Math.round(z * 50);
  const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
  const tri = new Map();
  for (const c of window.__game.terrain.chunks.values()) {
    const p = c.pos, ix = c.idx; const ks = [];
    for (let i = 0; i < p.length; i += 3) { const k = key(p[i], p[i + 1], p[i + 2]); ks.push(k); if (!parent.has(k)) parent.set(k, k); }
    for (let i = 0; i < ix.length; i += 3) { union(ks[ix[i]], ks[ix[i + 1]]); union(ks[ix[i]], ks[ix[i + 2]]); }
    for (let i = 0; i < ix.length; i += 3) { const r = ks[ix[i]]; tri.set(r, (tri.get(r) || 0) + 1); }
  }
  const sizes = new Map(); for (const [k, n] of tri) { const r = find(k); sizes.set(r, (sizes.get(r) || 0) + n); }
  const arr = [...sizes.values()].sort((a, b) => b - a);
  const big = [...sizes.entries()].sort((a,b)=>b[1]-a[1])[0][0]; const loc = [];
  for (const [k, n] of sizes) if (k !== big && n > 8 && loc.length < 8) loc.push(k.split(',').map(v=>Math.round(v/50)).join(',')+':'+n);
  return { comps: arr.length, top: arr.slice(0, 4), small: arr.filter((n) => n < 2000 && n > 40).length, tiny: arr.filter((n) => n <= 40).length, loc };
});
console.log(JSON.stringify(r));
await browser.close();
