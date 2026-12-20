// Zwei Browser-Kontexte: Host + Client über den öffentlichen PeerJS-Server
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const mk = async (name) => { const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }); const p = await ctx.newPage(); p.errs = []; p.on('console', (m) => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('pageerror', (e) => p.errs.push('pageerror: ' + e.message)); await p.goto('http://127.0.0.1:4173/?debug'); await p.fill('#pname', name); return p; };
const A = await mk('Alice'), B = await mk('Bob');
const ok = (name, cond, extra = '') => console.log((cond ? 'PASS ' : 'FAIL ') + name + ' ' + extra);
await A.click('#b-host');
await A.waitForSelector('#rc', { timeout: 30000 });
const code = (await A.textContent('#rc')).trim();
console.log('room code', code);
await B.click('#b-join'); await B.fill('#code', code); await B.click('#go');
await B.waitForSelector('#rdy', { timeout: 30000 });
ok('Beitritt', true);
await B.click('#rdy');
await A.waitForFunction(() => !document.querySelector('#start')?.disabled, null, { timeout: 15000 });
ok('Bereit-Status', true);
await A.click('#start');
for (const p of [A, B]) await p.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 120000 });
ok('Beide in der Runde', true);
const seeds = await Promise.all([A, B].map((p) => p.evaluate(() => window.__game.seed)));
ok('Gleicher Seed', seeds[0] === seeds[1], seeds.join('/'));
const lug = await Promise.all([A, B].map((p) => p.evaluate(() => JSON.stringify(window.__game.world.luggage.map(l => [l.id, l.items.join(','), +l.x.toFixed(2)])).length + ':' + window.__game.world.camps.map(c => c.x.toFixed(2)).join(','))));
ok('Gleiche Welt (Gepäck/Camps)', lug[0] === lug[1], lug[0].slice(0, 40));
await A.waitForTimeout(3000);
// Bob zu Alice teleportieren und gegenseitige Sichtbarkeit prüfen
await A.evaluate(() => { const g = window.__game; g.locked = true; });
await B.evaluate(() => { const g = window.__game; g.locked = true; const s = g.world.spawn; g.ctrl.teleport(new g.ctrl.pos.constructor(s.x + 5, s.y + 1, s.z + 3)); });
await A.waitForFunction(() => { const g = window.__game; const r = [...g.remotes.values()][0]; return r && Math.abs(r.cur.x - g.world.spawn.x - 5) < 1.5; }, null, { timeout: 30000 });
ok('Remote-Position sichtbar (Host sieht Client)', true);
const bSees = await B.evaluate(() => [...window.__game.remotes.values()].map(r => r.name));
ok('Client sieht Host', bSees.includes('Alice'), JSON.stringify(bSees));
// Item-Aufnahme synchron
const lid = await A.evaluate(() => window.__game.world.luggage[0].id);
await A.evaluate(() => { const g = window.__game; const l = g.world.luggage[0]; g.ctrl.teleport(new g.ctrl.pos.constructor(l.x + 1.2, l.y + 0.5, l.z)); });
await A.waitForFunction(() => window.__game.ctrl.mode === 'ground', null, { timeout: 30000 });
await A.waitForTimeout(500);
await A.evaluate(() => window.__sr.press('KeyE')); await A.waitForTimeout(700); await A.evaluate(() => window.__sr.press('KeyE', false));
await B.waitForFunction((id) => window.__game.opened.has(id), lid, { timeout: 30000 });
ok('Gepäck-Öffnen synchronisiert', true);
await B.waitForFunction((id) => [...window.__game.items.items.values()].some(i => i.id.startsWith(id + '_')), lid, { timeout: 30000 });
ok('Gepäck-Items beim Client sichtbar', true);
// Lagerfeuer: Client sendet Request, alle müssen am Camp sein
await A.evaluate(() => { const g = window.__game; const c = g.world.camps[0]; g.ctrl.teleport(new g.ctrl.pos.constructor(c.x + 2, c.y + 1, c.z)); });
await B.evaluate(() => { const g = window.__game; const c = g.world.camps[0]; g.ctrl.teleport(new g.ctrl.pos.constructor(c.x - 2, c.y + 1, c.z)); });
await B.waitForFunction(() => window.__game.ctrl.mode === 'ground', null, { timeout: 30000 });
await A.waitForFunction(() => { const g = window.__game; const r = [...g.remotes.values()][0]; const c = g.world.camps[0]; return Math.hypot(r.cur.x - c.x, r.cur.z - c.z) < 4; }, null, { timeout: 30000 });
await B.evaluate(() => window.__sr.press('KeyE')); await B.waitForTimeout(700); await B.evaluate(() => window.__sr.press('KeyE', false));
await A.waitForFunction(() => window.__game.campLit[0], null, { timeout: 30000 });
await B.waitForFunction(() => window.__game.campLit[0], null, { timeout: 30000 });
ok('Lagerfeuer synchron entzündet', true);
// KO + Wiederbeleben
await B.evaluate(() => { const g = window.__game; g.knockOut('Test'); });
await A.waitForFunction(() => [...window.__game.remotes.values()][0].life === 1, null, { timeout: 30000 });
ok('KO-Status beim Host sichtbar', true);
await A.evaluate(() => { const g = window.__game; const r = [...g.remotes.values()][0]; g.req('revive', { target: r.id, pos: null }); });
await B.waitForFunction(() => window.__game.ctrl.mode !== 'ko', null, { timeout: 30000 });
ok('Wiederbelebung wirkt', true);
// Verbindungsabbruch
await B.close();
await A.waitForFunction(() => window.__game.remotes.size === 0, null, { timeout: 30000 });
ok('Disconnect: Spieler verschwindet', true);
console.log('errsA', A.errs.slice(0, 5)); 
await browser.close();
