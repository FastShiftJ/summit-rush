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
const waitFor = async (f, a, to = 30000) => { const t = Date.now(); while (Date.now() - t < to) { if (await page.evaluate(f, a)) return true; await page.waitForTimeout(300); } return false; };
const ok = (name, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + name + ' ' + extra);
await ev(() => { window.__sr.lockFake(); });
await page.waitForTimeout(1500);
// 1. Sturz aus 40 m => Ragdoll/KO oder Tod
await ev(() => { const g = window.__game; const s = g.world.spawn; g.ctrl.teleport(new g.ctrl.pos.constructor(s.x, s.y + 38, s.z)); g.status.reset(0); });
for (let i = 0; i < 30; i++) { await page.waitForTimeout(500); const m = await ev(() => window.__game.ctrl.mode); if (m === 'ko' || m === 'dead') break; }
const r1 = await ev(() => { const g = window.__game; return { mode: g.ctrl.mode, inj: g.status.v.injury, rag: !!g.ragdoll, falls: g.stats.falls }; });
ok('Sturz -> KO', r1.mode === 'ko' && r1.rag && r1.inj > 0.5, JSON.stringify(r1));
// 2. KO-Timeout -> Tod -> Respawn
await ev(() => { window.__game.koTimer = 1; });
await waitFor(() => window.__game.ctrl.mode === 'dead');
const r2 = await ev(() => ({ mode: window.__game.ctrl.mode, deaths: window.__game.stats.deaths }));
ok('KO-Timeout -> Tod', r2.mode === 'dead' && r2.deaths === 1, JSON.stringify(r2));
await ev(() => { window.__game.deadTimer = 4.9; });
await waitFor(() => window.__game.ctrl.mode !== 'dead');
const r3 = await ev(() => { const g = window.__game; return { mode: g.ctrl.mode, rag: !!g.ragdoll, inj: g.status.v.injury }; });
ok('Respawn', (r3.mode === 'air' || r3.mode === 'ground') && !r3.rag && r3.inj < 0.01, JSON.stringify(r3));
// 3. Gepäck öffnen
const lug = await ev(() => { const g = window.__game; const l = g.world.luggage[0]; g.ctrl.teleport(new g.ctrl.pos.constructor(l.x + 1.2, l.y + 0.5, l.z)); return { id: l.id, items: l.items, y: l.y }; });
await waitFor(() => window.__game.ctrl.mode === 'ground');
await page.waitForTimeout(500);
await ev(() => { window.__sr.press('KeyE'); });
await page.waitForTimeout(800); await ev(() => { window.__sr.press('KeyE', false); });
await waitFor((id) => [...window.__game.items.items.values()].filter(i => i.id.startsWith(id + '_') && i.settled).length >= 1, lug.id, 40000);
const r4 = await ev((id) => { const g = window.__game; return { opened: g.opened.has(id), items: [...g.items.items.values()].filter(i => i.id.startsWith(id + '_')).map(i => [i.id, i.type, i.settled, +i.pos.y.toFixed(1)]) }; }, lug.id);
ok('Gepäck -> Items', r4.opened && r4.items.length === lug.items.length, JSON.stringify(r4) + ' expected ' + JSON.stringify(lug));
// 4. Item aufheben
await ev(() => { const g = window.__game; const it = [...g.items.items.values()].find(i => i.id.startsWith('L0_')) || [...g.items.items.values()][0]; g.ctrl.teleport(new g.ctrl.pos.constructor(it.pos.x + 0.5, it.pos.y + 0.3, it.pos.z)); });
await waitFor(() => window.__game.ctrl.mode === 'ground');
await ev(() => { window.__sr.press('KeyE'); }); await page.waitForTimeout(600); await ev(() => { window.__sr.press('KeyE', false); });
await page.waitForTimeout(800);
const r5 = await ev(() => ({ inv: window.__game.inv.slots }));
ok('Aufheben', r5.inv.some(Boolean), JSON.stringify(r5));
// 5. Essen
await ev(() => { const g = window.__game; g.inv.clear(); g.inv.slots[0] = 'berry_red'; g.inv.slots[1] = 'bar'; g.inv.slots[2] = 'bandage'; g.status.v.hunger = 0.4; g.status.v.injury = 0.3; g.inv.sel = 1; g.useHeld(true); });
let h = await ev(() => +window.__game.status.v.hunger.toFixed(2));
ok('Riegel senkt Hunger', h < 0.2, 'hunger=' + h);
await ev(() => { const g = window.__game; g.inv.sel = 2; g.useHeld(true); });
const inj = await ev(() => +window.__game.status.v.injury.toFixed(2));
ok('Verband heilt', inj < 0.05, 'injury=' + inj);
await ev(() => { const g = window.__game; g.inv.sel = 0; g.useHeld(true); });
const eff = await ev(() => { const g = window.__game; return { eff: g.world.foodEffects['berry_red'].label, poison: g.status.v.poison, hunger: g.status.v.hunger }; });
console.log('berry_red effect', JSON.stringify(eff));
// 6. Statusleiste voll -> KO
await ev(() => { const g = window.__game; g.status.v.hunger = 0.6; g.status.v.cold = 0.5; });
await waitFor(() => window.__game.ctrl.mode === 'ko', null, 10000);
const r6 = await ev(() => window.__game.ctrl.mode);
ok('Leiste voll -> KO', r6 === 'ko', r6);
await ev(() => { const g = window.__game; g.applyEvent?.('revived', { target: g.myId }, g.myId); g.wakeUp(); });
await page.waitForTimeout(800);
const r7 = await ev(() => { const g = window.__game; return { m: g.ctrl.mode, tot: +g.status.total().toFixed(2) }; });
ok('Aufwachen', r7.m !== 'ko' && r7.tot < 0.7, JSON.stringify(r7));
// 7. Lagerfeuer
await ev(() => { const g = window.__game; g.status.reset(0); const c = g.world.camps[0]; g.ctrl.teleport(new g.ctrl.pos.constructor(c.x + 2, c.y + 1, c.z)); });
await waitFor(() => window.__game.ctrl.mode === 'ground');
await ev(() => { window.__sr.press('KeyE'); }); await page.waitForTimeout(600); await ev(() => { window.__sr.press('KeyE', false); });
await page.waitForTimeout(600);
const r8 = await ev(() => ({ lit: window.__game.campLit }));
ok('Lagerfeuer', r8.lit[0] === true, JSON.stringify(r8));
// 8. Seil
await ev(() => { const g = window.__game; g.inv.clear(); g.inv.slots[0] = 'rope'; g.inv.sel = 0; });
// Kante finden: Spieler am Plateaurand von Camp1 (Wand darunter)
console.log('errors', errors.slice(0, 8));
await browser.close();
