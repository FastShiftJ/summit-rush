import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const browser = await chromium.launch();
for (const name of ['iPhone 13', 'iPad Pro 11', 'Pixel 7']) {
  const ctx = await browser.newContext({ ...devices[name] }); const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:4173/'); await page.waitForTimeout(800);
  const t = await page.evaluate(() => ({ gate: !!document.querySelector('#pc-only'), btn: !!document.querySelector('#b-solo') }));
  console.log(t.gate && !t.btn ? 'PASS' : 'FAIL', name, JSON.stringify(t));
  if (name === 'iPad Pro 11') await page.screenshot({ path: '/tmp/mobile.png' });
}
const d = await browser.newPage({ viewport: { width: 1280, height: 720 } }); await d.goto('http://127.0.0.1:4173/'); await d.waitForTimeout(1500);
const t = await d.evaluate(() => ({ gate: !!document.querySelector('#pc-only'), btn: !!document.querySelector('#b-solo') }));
console.log(!t.gate && t.btn ? 'PASS' : 'FAIL', 'Desktop', JSON.stringify(t));
await browser.close();
