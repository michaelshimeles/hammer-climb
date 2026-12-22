/**
 * Opens every screen of the real game at four sizes, checks it, and saves pictures.
 *
 *   node tests/e2e-ui.ts                    everything
 *   node tests/e2e-ui.ts --only PART        one part: menus, play, links, desktop, phone
 *   node tests/e2e-ui.ts --only phone --size 390x844
 *   node tests/e2e-ui.ts --only share       remakes public/share.jpg, the picture shown with a shared link
 *
 * Each part takes well under a minute unless the machine is busy, and they can run separately.
 * Needs the dev server on http://localhost:4311. Pictures go to .artifacts/ui.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import type { TestHandle } from '../src/client/main.ts';
import type { UI } from '../src/client/ui/ui.ts';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1]! : d; };
const url = opt('url', 'http://localhost:4311'), only = opt('only', 'all');
const sizes = opt('size', '1920x1080,1280x720,390x844,844x390').split(',').map((s) => s.split('x').map(Number) as [number, number]);
mkdirSync('.artifacts/ui', { recursive: true });

let failed = 0;
const check = (ok: unknown, what: string) => { if (!ok) { failed++; console.log(`FAIL ${what}`); } };
/** Checks something that may take a few frames, since frames are slow on a busy machine. */
async function soon(test: () => Promise<unknown>, what: string) {
  const end = performance.now() + 8000;
  while (performance.now() < end) {
    if (await test().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 60));
  }
  check(false, what);
}
const began = performance.now();

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

type Win = Window & { __climb: TestHandle; __ui: UI; __draw: number };

async function open(size: [number, number], o: { save?: number; path?: string; hinted?: boolean; timer?: boolean; init?: () => void } = {}) {
  const touch = Math.min(...size) < 500;
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: touch, isMobile: touch, permissions: ['clipboard-read', 'clipboard-write'] });
  // Cut the live reload line, so someone saving a file cannot reload the page halfway through.
  await ctx.routeWebSocket((u) => u.pathname !== '/ws', () => {});
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => { if (!o.init) check(false, `page error: ${e.message}`); });
  page.on('request', (r) => { if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url())) check(false, `request to another site: ${r.url()}`); });
  if (o.init) await page.addInitScript(o.init);
  if (touch) await page.addInitScript(() => { navigator.share = async () => {}; });
  await page.addInitScript(([save, ui]) => {
    if (sessionStorage.getItem('ready')) return;
    sessionStorage.setItem('ready', '1');
    localStorage.setItem('hammer-climb.settings', '{"quality":"low"}');
    localStorage.setItem('hammer-climb.ui', ui);
    if (save) localStorage.setItem('hammer-climb.save', JSON.stringify({ v: 1, time: 4325, best: 41.3, fallen: 212, biggestFall: 31, finished: false, seenLines: [], state: { x: 14, y: save, a: 0, h: 0.6, r: 1.1, vx: 0, vy: 0, w: 0, hw: 0, rv: 0, cx: 0.9, cy: 0.6, tick: 0 } }));
  }, [o.save ?? 0, JSON.stringify({ hinted: !!o.hinted, timer: !!o.timer })] as const);
  await page.goto(url + (o.path ?? '/'));
  return page;
}

/** Waits for the game, then keeps hold of the UI object so rare moments can be shown on demand. */
async function ready(page: Page) {
  await page.waitForFunction(() => '__climb' in window, undefined, { timeout: 25_000 });
  await page.evaluate(async () => {
    const file = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/ui\/ui\.ts/.test(n))!;
    const m = (await import(/* @vite-ignore */ file)) as { UI: typeof UI };
    const hud = m.UI.prototype.hud;
    m.UI.prototype.hud = function (d) { (window as unknown as Win).__ui = this; hud.call(this, d); };
    // Drawing the mountain in software is slow, so only do it when a picture asks for a frame.
    const w = window as unknown as Win, { stage } = w.__climb, render = stage.render.bind(stage);
    stage.render = () => { if (w.__draw > 0) { w.__draw--; render(); } };
    await document.fonts.ready;
  });
  await page.waitForFunction(() => '__ui' in window);
}

/** Fills the room with friends without needing a server. */
const crowd = (page: Page, list: [name: string, color: number, y: number, finished?: boolean, online?: boolean][], status = 'online') => page.evaluate(([people, s]) => {
  const { net } = (window as unknown as Win).__climb;
  net.leave();
  net.myId = 'p0';
  net.status = s as typeof net.status;
  people.forEach(([name, color, y, finished = false, online = true], i) => net.players.set(`p${i}`, { id: `p${i}`, name, color, best: y, finished, online }));
  net.poseOf = (id) => { const p = net.players.get(id); return p?.online ? { x: -500, y: p.best, a: 0, h: 0.6, r: 1.1 } : null; };
  net.onChange();
}, [list, status] as const);

const FRIENDS: [string, number, number, boolean?, boolean?][] = [['Ada', 0, 38], ['<b>Mo</b>', 1, 114, true], ['Priyanka the Bold', 2, 71], ['Zoë', 5, 39.4], ['Sam', 3, 4], ['Lu', 6, 12, false, false]];

/** Things that must hold for any screen: it fits sideways, nothing is cut off, targets are big enough. */
async function sane(page: Page, name: string) {
  const bad = await page.evaluate(() => {
    const out: string[] = [], shown = [...document.querySelectorAll('[data-screen]')].filter((e) => e.checkVisibility());
    if (shown.length > 1) out.push(`${shown.length} screens at once`);
    for (const scr of shown) {
      if (scr.scrollWidth > scr.clientWidth + 1) out.push('scrolls sideways');
      for (const e of scr.querySelectorAll<HTMLElement>('button, input:not([type=radio],[type=checkbox]), textarea')) {
        if (!e.checkVisibility()) continue;
        const r = e.getBoundingClientRect(), label = e.textContent || e.id || e.className;
        if (r.left < 0 || r.right > innerWidth + 1) out.push(`"${label}" leaves the screen`);
        if (r.height < (e.matches('[type=range]') ? 30 : 43)) out.push(`"${label}" is only ${r.height}px tall`);
        for (const c of [e, ...e.children]) if (!c.matches('input') && c.scrollWidth > c.clientWidth + 1 && c.clientWidth) out.push(`"${label}" is cut off`);
      }
    }
    if (/\u2014/.test(document.body.innerText)) out.push('has an em dash');
    return out;
  });
  for (const b of bad) check(false, `${name}: ${b}`);
}

/** One picture at each size of the group. The page is resized, not reloaded, because building the mountain is slow. */
async function shoot(page: Page, group: [number, number][], name: string) {
  await page.waitForTimeout(320);
  for (const [width, height] of group) {
    await page.setViewportSize({ width, height });
    if (group.length > 1) await page.waitForTimeout(350);
    await page.evaluate(() => { (window as unknown as Win).__draw = 2; });
    await page.waitForFunction(() => (window as unknown as Win).__draw === 0);
    await sane(page, `${width}x${height}-${name}`);
    await page.screenshot({ path: `.artifacts/ui/${width}x${height}-${name}.png` });
  }
}
const press = async (page: Page, id: string) => {
  const b = page.locator(`[data-testid="${id}"]:visible`);
  await ((await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) ? b.tap() : b.click());
};
const visible = (page: Page, sel: string) => page.locator(sel).first().isVisible();

/** Lets go of the mouse the way Escape does. */
const letGo = (page: Page) => page.evaluate(() => { document.exitPointerLock(); window.dispatchEvent(new Event('blur')); });

async function pictures(group: [number, number][]) {
  const first = group[0]!;
  let page = await open(first);
  await ready(page);
  await shoot(page, group, '01-title');
  await press(page, 'play');
  await page.waitForTimeout(1600);
  await shoot(page, group, '02-first-play');
  check(await visible(page, '.prompt.on'), 'first-play hint shows');
  await page.context().close();

  page = await open(first, { path: '/?room=abc234' });
  await ready(page);
  await shoot(page, group, '03-invite');
  await page.context().close();

  page = await open(first, { save: 38.6, hinted: true });
  await ready(page);
  await shoot(page, group, '04-title-saved');
  await press(page, 'new');
  await shoot(page, group, '05-confirm');
  await press(page, 'keep');
  await press(page, 'settings');
  await shoot(page, group, '06-settings');
  await press(page, 'back');
  await press(page, 'friends');
  await crowd(page, FRIENDS);
  await shoot(page, group, '07-friends');
  await press(page, 'friends-play');
  await page.evaluate(() => {
    const { __ui: ui } = window as unknown as Win;
    ui.announce('The Rooftops');
    ui.subtitle('Somebody carried every one of these up here, and then one day they put it down and did not come back for it.');
  });
  await page.waitForTimeout(1000);
  await shoot(page, group, '08-play');
  await letGo(page);
  await shoot(page, group, '09-pause');
  await page.evaluate(() => (window as unknown as Win).__ui.ending({ time: 8054, fallen: 1412, biggestFall: 88, wins: 1 }));
  await shoot(page, group, '10-ending');
  await page.context().close();
}

const size: [number, number] = [1280, 720];
const save = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('hammer-climb.save')!) as { time: number; state: { y: number } });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('hammer-climb.settings')!) as Record<string, unknown>);

/** Saved climb: confirm protects it, settings stick, the practice hammer answers, rooms and links work. */
async function menus() {
  const page = await open(size, { save: 38.6 });
  await ready(page);
  check((await page.textContent('[data-testid=play]'))?.replaceAll('\u00a0', ' ').includes('38 m up, 1 h 12 min'), 'Continue shows height and time');
  await press(page, 'new');
  await page.keyboard.press('Escape');
  await soon(async () => visible(page, '[data-screen=title]'), 'Escape leaves the confirm screen');
  check((await save(page)).time === 4325, 'saying no keeps the climb');

  await press(page, 'settings');
  await page.getByRole('button', { name: 'Trackpad' }).click();
  check((await stored(page)).sensitivity === 1.8, 'trackpad preset');
  await page.getByLabel('Mouse speed').focus();
  await page.keyboard.press('End');
  await soon(async () => (await stored(page)).sensitivity === 4, 'mouse speed reaches 4 by keyboard');
  await page.keyboard.press('Home');
  await soon(async () => (await stored(page)).sensitivity === 0.2, 'mouse speed reaches 0.2 by keyboard');
  await page.getByRole('button', { name: 'Mouse', exact: true }).click();
  const tool = () => page.getAttribute('.pad-tool > g', 'transform');
  const before = await tool();
  await page.mouse.move(400, 300);
  await page.mouse.move(300, 420, { steps: 8 });
  await soon(async () => before !== (await tool()), 'practice hammer follows the mouse');
  await page.getByLabel('Brick').check({ force: true });
  await page.getByLabel('Subtitles').uncheck();
  await page.getByLabel('Show a timer').check();
  await page.locator('[data-screen=settings]').getByLabel('Your name').fill('  Ada <script> ');
  await page.locator('[data-screen=settings]').getByLabel('Your name').blur();
  const s = await stored(page);
  check(s.color === 1 && s.subtitles === false && s.name === 'Ada <script>', `settings saved: ${JSON.stringify(s)}`);
  await page.keyboard.press('Escape');

  // One click makes a room and copies the link.
  await press(page, 'friends');
  await soon(async () => (await page.textContent('.copied'))?.startsWith('Copied'), 'copying is confirmed');
  const link = await page.inputValue('[data-testid=room-link]');
  check(/\?room=[a-z0-9]{6}$/.test(link), `room link: ${link}`);
  check((await page.evaluate(() => navigator.clipboard.readText())) === link, 'link is on the clipboard');
  await crowd(page, FRIENDS);
  await soon(async () => (await page.locator('.here li').count()) === FRIENDS.length, 'everyone in the room is listed');
  check((await page.locator('.here b').count()) === 0, 'names are shown as text, never as markup');
  check((await page.textContent('.here'))?.includes('<b>Mo</b>'), 'odd names survive');
  for (const [state, words] of [['connecting', 'Opening'], ['reconnecting', 'trying again'], ['full', 'full']] as const) {
    await crowd(page, FRIENDS.slice(0, 1), state);
    await soon(async () => (await page.textContent('.room-state'))?.includes(words), `says so when ${state}`);
    await page.screenshot({ path: `.artifacts/ui/state-${state}.png` });
  }
  await crowd(page, FRIENDS.slice(0, 1), 'reconnecting');
  await page.context().setOffline(true);
  await soon(async () => (await page.textContent('.room-state'))?.includes('offline'), 'says so when offline');
  await page.screenshot({ path: '.artifacts/ui/state-offline.png' });
  await page.context().setOffline(false);

  // Blocked clipboard: the link ends up selected.
  await crowd(page, FRIENDS.slice(0, 1));
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); document.execCommand = () => false; });
  await press(page, 'copy');
  await soon(async () => (await page.evaluate(() => getSelection()?.toString())) === link, 'blocked clipboard leaves the link selected');
  await page.screenshot({ path: '.artifacts/ui/state-blocked.png' });
  await press(page, 'leave');
  check(!(await visible(page, '[data-testid=room-link]')) && !page.url().includes('room='), 'leaving clears the room');
  await page.context().close();
}

/** Play, hint, pause, coming back too soon after Escape, restart and ending. */
async function play() {
  const page = await open(size, { save: 38.6, timer: true });
  await ready(page);
  await press(page, 'play');
  await page.waitForTimeout(900);
  check((await page.textContent('.hud-height')) !== '' && (await page.textContent('.hud-timer'))!.startsWith('1:12:'), 'height and timer show');
  check(await visible(page, '.prompt.on'), 'hint shows');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await soon(async () => page.evaluate(() => document.querySelector('.hint-hand')!.getAnimations().every((a) => a.playState !== 'running')), 'the hint holds still for people who ask for less motion');
  await page.emulateMedia({ reducedMotion: null });
  const held = await page.evaluate(() => !!document.pointerLockElement);
  console.log(held ? 'mouse is held in this browser' : 'this browser does not hold the mouse');
  const writes = await page.evaluate(() => new Promise<number>((done) => {
    let n = 0;
    const o = new MutationObserver((l) => { n += l.length; });
    o.observe(document.querySelector('.hud')!, { subtree: true, childList: true, characterData: true, attributes: true });
    setTimeout(() => { o.disconnect(); done(n); }, 1000);
  }));
  check(writes <= 4, `resting HUD wrote to the page ${writes} times in a second`);
  await crowd(page, FRIENDS, 'reconnecting');
  await soon(async () => (await page.textContent('.strip-net')) === 'Looking for your friends', 'a lost room is mentioned while playing');
  await shoot(page, [size], 'state-lost-room');
  await page.evaluate(() => (window as unknown as Win).__climb.net.leave());
  await page.evaluate(async () => {
    for (let i = 0; i < 80; i++) {
      document.querySelector('#game')!.dispatchEvent(new PointerEvent('pointermove', { movementX: i % 2 ? 9 : -9, pointerType: 'mouse', bubbles: true }));
      await new Promise((r) => setTimeout(r, 45));
    }
  });
  await soon(async () => !(await visible(page, '.prompt.on')), 'hint goes away after moving for a few seconds');
  await letGo(page);
  await soon(async () => visible(page, '[data-screen=pause]'), 'letting go of the mouse pauses');
  await press(page, 'resume');
  check(await visible(page, '.tag.waiting'), 'Resume waits while the browser would refuse');
  await soon(async () => (await page.locator('[data-screen]:visible').count()) === 0, 'then play goes on');
  await soon(async () => (await page.evaluate(() => !!document.pointerLockElement)) === held, 'and the mouse is held again');

  // A browser that will not hold the mouse still plays, and says what to do.
  await letGo(page);
  await page.evaluate(() => { HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new Error('refused')); });
  await press(page, 'resume');
  await soon(async () => (await page.locator('.prompt.on').textContent())?.includes('Click to hold the mouse'), 'a refused mouse is explained');
  await page.waitForTimeout(700);
  await page.screenshot({ path: '.artifacts/ui/state-hold.png' });
  await page.keyboard.press('Escape');
  await soon(async () => visible(page, '[data-screen=pause]'), 'Escape pauses even when the mouse is not held');

  // Restart asks first, then really starts at the bottom.
  await press(page, 'restart');
  await press(page, 'confirm');
  await soon(async () => (await page.textContent('.hud-height')) === '0 m' && (await save(page)).time < 5, 'restart goes to the bottom');

  // Ending and share text. The game lets go of the mouse before it shows this.
  await letGo(page);
  await page.evaluate(() => (window as unknown as Win).__ui.ending({ time: 8054, fallen: 1412, biggestFall: 88, wins: 3 }));
  check((await page.inputValue('textarea')).includes('1412 m') && (await page.textContent('[data-screen=ending]'))?.includes('That makes 3'), 'ending shows the numbers');
  await press(page, 'again');
  await soon(async () => (await page.locator('[data-screen]:visible').count()) === 0, 'Climb again plays');
  await page.context().close();
}

/** Two real players, keyboard only, invite links, and a browser without WebGL. */
async function links() {
  const host = await open(size, { hinted: true });
  await ready(host);
  await press(host, 'friends');
  await host.waitForFunction(() => /open|friend/.test(document.querySelector('.room-state')!.textContent!));
  const guest = await open(size, { hinted: true, path: new URL(await host.inputValue('[data-testid=room-link]')).search });
  await ready(guest);
  await guest.keyboard.type('Guest');
  await guest.keyboard.press('Enter');
  await host.waitForFunction(() => document.querySelector('.here')!.textContent!.includes('Guest'));
  check((await host.textContent('.room-state'))?.includes('one friend'), 'the host sees the guest arrive');
  await guest.waitForSelector('.strip-row');
  await guest.context().close();
  await host.waitForFunction(() => /away|Nobody/.test(document.querySelector('.friends')!.textContent!));
  await host.context().close();

  // Keyboard only.
  let page = await open(size, { save: 38.6 });
  await ready(page);
  await page.keyboard.press('Tab');
  check((await page.evaluate(() => (document.activeElement as HTMLElement).dataset.testid)) === 'play', 'first Tab lands on the main button');
  await page.waitForTimeout(200);
  await page.screenshot({ path: '.artifacts/ui/state-focus.png' });
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await soon(async () => visible(page, '[data-screen=settings]'), 'arrow keys and Enter work the menu');
  await page.context().close();

  // Invite link.
  page = await open(size, { path: '/?room=abc234', hinted: true });
  await ready(page);
  check(await page.evaluate(() => document.activeElement?.matches('input')), 'invite starts in the name box');
  await page.keyboard.type('Zoë');
  await page.keyboard.press('Enter');
  await soon(async () => (await stored(page)).name === 'Zoë' && (await page.locator('[data-screen]:visible').count()) === 0, 'Enter joins and plays');
  await page.context().close();
  page = await open(size, { path: '/?room=%3Cimg%20src=x%3E' });
  await ready(page);
  check(await visible(page, '[data-screen=title]'), 'a nonsense room link opens the normal title');
  await page.context().close();

  // No WebGL.
  page = await open(size, { init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...r: unknown[]) { return /webgl/.test(k) ? null : (g as (...a: unknown[]) => unknown).call(this, k, ...r); } as typeof g; } });
  await page.waitForSelector('.fatal');
  check((await page.textContent('.fatal'))?.includes('hardware acceleration'), 'missing WebGL is explained');
  await page.waitForTimeout(300);
  await page.screenshot({ path: '.artifacts/ui/state-fatal.png' });
  await page.context().close();
}

/** The picture that chat apps show next to a shared link: the title over the first stretch, no menu. */
async function share() {
  const page = await open([1200, 630], { init: () => { localStorage.setItem('hammer-climb.settings', '{"quality":"high","color":0}'); sessionStorage.setItem('ready', '1'); } });
  await page.waitForFunction(() => '__climb' in window, undefined, { timeout: 60_000 });
  await page.addStyleTag({ content: '.menu{display:none!important}.column{width:500px!important;margin:12px 0 0 24px!important}.lettering{width:500px!important}' });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'public/share.jpg', quality: 86, type: 'jpeg', timeout: 60_000 });
  await page.context().close();
}

const phone = (s: [number, number]) => Math.min(...s) < 500;
const pics = (g: [number, number][]) => async () => { if (g.length) await pictures(g); };
const parts: Record<string, () => Promise<void>> = { menus, play, links, desktop: pics(sizes.filter((s) => !phone(s))), phone: pics(sizes.filter(phone)), share };

try {
  for (const [name, run] of Object.entries(parts)) if (only === name || (only === 'all' && name !== 'share')) await run();
} catch (e) {
  failed++;
  console.log('FAIL', e instanceof Error ? e.message.split('\n').slice(0, 6).join('\n') : e);
}
await browser.close();
console.log(`${failed ? `${failed} failed` : 'all good'} in ${((performance.now() - began) / 1000).toFixed(0)}s`);
process.exitCode = failed ? 1 : 0;
