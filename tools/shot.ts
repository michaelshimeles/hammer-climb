/**
 * Screenshots the running game at chosen places.
 *
 *   node tools/shot.ts 0,0.42 14,9.42            one PNG per position in .artifacts/shots
 *   node tools/shot.ts 14,9.42 --name greenhouse --size 1280x720 --url http://localhost:4311
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1]! : d; };
const url = opt('url', 'http://localhost:4311'), name = opt('name', 'shot');
const [width, height] = opt('size', '1280x720').split('x').map(Number) as [number, number];
mkdirSync('.artifacts/shots', { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 300)); });
await page.goto(url);
await page.waitForFunction(() => '__climb' in window, undefined, { timeout: 25_000 });
if (!args.includes('--title')) await page.addStyleTag({ content: '[data-screen]{display:none!important}' });
for (const [i, p] of args.filter((a) => /^-?[\d.]+,-?[\d.]+$/.test(a)).entries()) {
  const [x, y] = p.split(',').map(Number) as [number, number];
  await page.evaluate(([px, py]) => {
    const c = (window as unknown as { __climb: import('../src/client/main.ts').TestHandle }).__climb;
    c.manual(true); c.teleport(px!, py!); c.feed(Array.from({ length: 90 }, () => [0, 0]));
  }, [x, y]);
  await page.waitForTimeout(500);
  const file = `.artifacts/shots/${name}-${i}.png`;
  await page.screenshot({ path: file });
  console.log(file);
}
if (args.includes('--title')) { await page.waitForTimeout(800); await page.screenshot({ path: `.artifacts/shots/${name}-title.png` }); console.log(`.artifacts/shots/${name}-title.png`); }
await browser.close();
