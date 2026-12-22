import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket, type ClientOptions } from 'ws';
import { SLOW_BYTES, STUCK_BYTES, guardedSend, startServer, type AppOptions } from '../server/app.ts';
import { cleanName, clientIp, parseMessage } from '../server/validate.ts';
import { MAX_PLAYERS, type PlayerInfo, type ServerMessage } from '../src/shared/protocol.ts';

type App = Awaited<ReturnType<typeof startServer>>;
const until = async (what: string, ok: () => boolean, ms = 8000) => {
  for (const end = performance.now() + ms; !ok();) {
    if (performance.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let dist = '';
const JS = `console.log(${JSON.stringify('hammer '.repeat(2000))})`, SOUND = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), 'climb-dist-'));
  mkdirSync(join(dist, 'game/assets'), { recursive: true });
  const put = (name: string, data: string | Buffer) => writeFileSync(join(dist, 'game', name), data);
  put('index.html', '<!doctype html><title>game</title>');
  put('assets/index-Ab12_-Cd.js', JS);
  put('assets/wind-B7xKq2Lm.ogg', SOUND);
  put('voice.m4a', SOUND);
  for (const f of ['a.opus', 'a.mp3', 'a.woff2', 'a.webp', 'a.wasm', '.hidden']) put(f, 'x');
  writeFileSync(join(dist, 'secret.txt'), 'outside the folder');
});
afterAll(() => rmSync(dist, { recursive: true, force: true }));

const apps: App[] = [], sockets: WebSocket[] = [];
const serve = async (o: Partial<AppOptions> = {}) => { const a = await startServer({ port: 0, dist: join(dist, 'game'), ...o }); apps.push(a); return a; };
afterEach(async () => {
  for (const s of sockets.splice(0)) s.terminate();
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

/** Sends the path exactly as written, which fetch would tidy up. */
const get = (app: App, path: string, headers: Record<string, string> = {}, method = 'GET') =>
  new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>((ok, fail) => {
    const req = request({ port: app.port, path, headers, method, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d)).on('end', () => ok({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', fail).end();
  });

/** Bare protocol client that keeps everything it hears. */
class Peer {
  readonly heard: ServerMessage[] = [];
  raw = '';
  code = 0;
  readonly ws: WebSocket;
  constructor(app: App, options: ClientOptions = {}) {
    this.ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`, options);
    sockets.push(this.ws);
    this.ws.on('message', (d) => { this.raw += String(d); this.heard.push(JSON.parse(String(d)) as ServerMessage); });
    this.ws.on('close', (c) => { this.code = c; });
    this.ws.on('error', () => { this.code ||= -1; });
  }
  send(m: unknown) { this.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  of<T extends ServerMessage['t']>(t: T) { return this.heard.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[]; }
  get id() { return this.of('joined').at(-1)!.id; }
  /** What this peer believes the room looks like, from messages alone. */
  get room() {
    const m = new Map<string, PlayerInfo>();
    for (const h of this.heard) {
      if (h.t === 'joined') { m.clear(); for (const p of h.players) m.set(p.id, p); }
      if (h.t === 'player') m.set(h.player.id, h.player);
      if (h.t === 'left') m.delete(h.id);
    }
    return m;
  }
}
async function enter(app: App, n: number, room = 'garden', more: object = {}, options?: ClientOptions) {
  const p = new Peer(app, options);
  await until('open', () => p.ws.readyState === 1);
  p.send({ t: 'join', room, key: `secret-key-${n}`, name: `P${n}`, color: n % 8, best: 0, ...more });
  await until('joined', () => p.of('joined').length > 0);
  return p;
}
const pose = (x: number, ms = x) => ({ t: 'pose', ms, p: [x, 1, 0, 0, 1] });

describe('static files', () => {
  it('serves types, cache rules and health', async () => {
    const app = await serve();
    const health = await get(app, '/healthz');
    expect([health.status, JSON.parse(String(health.body))]).toEqual([200, { ok: true, uptime: expect.any(Number), sockets: 0, rooms: 0, players: 0 }]);
    const types: Record<string, string> = {
      '/': 'text/html; charset=utf-8', '/assets/index-Ab12_-Cd.js': 'text/javascript; charset=utf-8', '/assets/wind-B7xKq2Lm.ogg': 'audio/ogg',
      '/a.opus': 'audio/ogg', '/a.mp3': 'audio/mpeg', '/voice.m4a': 'audio/mp4', '/a.woff2': 'font/woff2', '/a.webp': 'image/webp', '/a.wasm': 'application/wasm',
    };
    for (const [path, type] of Object.entries(types)) expect([path, (await get(app, path)).headers['content-type']]).toEqual([path, type]);
    expect((await get(app, '/')).headers['cache-control']).toBe('no-cache');
    expect((await get(app, '/assets/index-Ab12_-Cd.js')).headers['cache-control']).toContain('immutable');
    expect((await get(app, '/voice.m4a')).headers['cache-control']).not.toContain('immutable');
  });

  it('compresses text, not audio, and answers revalidation', async () => {
    const app = await serve(), js = '/assets/index-Ab12_-Cd.js';
    const br = await get(app, js, { 'accept-encoding': 'gzip, deflate, br' }), gz = await get(app, js, { 'accept-encoding': 'gzip, br;q=0' });
    expect([br.headers['content-encoding'], String(brotliDecompressSync(br.body))]).toEqual(['br', JS]);
    expect([gz.headers['content-encoding'], String(gunzipSync(gz.body))]).toEqual(['gzip', JS]);
    expect(br.body.length).toBeLessThan(JS.length / 10);
    expect((await get(app, js)).headers['content-encoding']).toBeUndefined();
    expect((await get(app, '/voice.m4a', { 'accept-encoding': 'br' })).headers['content-encoding']).toBeUndefined();
    expect((await get(app, js, { 'accept-encoding': 'br', 'if-none-match': br.headers.etag! })).status).toBe(304);
    const head = await get(app, js, {}, 'HEAD');
    expect([head.status, head.headers['content-length'], head.body.length]).toEqual([200, String(JS.length), 0]);
  });

  it('serves byte ranges', async () => {
    const app = await serve(), at = '/voice.m4a';
    const ask = async (range: string) => { const r = await get(app, at, { range }); return [r.status, r.headers['content-range'], r.body.length]; };
    expect(await ask('bytes=0-99')).toEqual([206, 'bytes 0-99/5000', 100]);
    expect(await ask('bytes=4900-')).toEqual([206, 'bytes 4900-4999/5000', 100]);
    expect(await ask('bytes=-10')).toEqual([206, 'bytes 4990-4999/5000', 10]);
    expect(await ask('bytes=4990-99999')).toEqual([206, 'bytes 4990-4999/5000', 10]);
    expect((await ask('bytes=5000-'))[0]).toBe(416);
    expect(await ask('bytes=nonsense')).toEqual([200, undefined, 5000]);
    expect((await get(app, at, { range: 'bytes=100-199' })).body.equals(SOUND.subarray(100, 200))).toBe(true);
    expect((await get(app, at, { range: 'bytes=0-9', 'if-range': '"old"' })).status).toBe(200);
  });

  it('falls back to the page only for navigation', async () => {
    const app = await serve(), html = { accept: 'text/html,*/*' };
    expect(String((await get(app, '/some/link?room=abcdef', html)).body)).toContain('<title>game');
    expect((await get(app, '/some/link')).status).toBe(404);
    expect((await get(app, '/assets/gone-12345678.js', html)).status).toBe(404);
    expect((await get(app, '/', {}, 'POST')).status).toBe(405);
  });

  it('never leaves its folder', async () => {
    const app = await serve();
    const tries = ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/assets/../../secret.txt', '/assets/%2e%2e%2f%2e%2e%2fsecret.txt', '/..%5csecret.txt', '//../secret.txt',
      '/.hidden', '/%00', '/index.html%00.js', '/%E0%A4%A', `${dist}/secret.txt`, '/../game-other/x'];
    for (const path of tries) {
      const r = await get(app, path);
      expect([path, [400, 404].includes(r.status), String(r.body).includes('outside')]).toEqual([path, true, false]);
    }
  });

  it('says so when the game is not built', async () => {
    const app = await serve({ dist: join(dist, 'nowhere') });
    expect((await get(app, '/')).status).toBe(503);
    expect((await get(app, '/healthz')).status).toBe(200);
  });
});

describe('rooms', () => {
  it('batches poses to others only, at the flush rate', async () => {
    const app = await serve(), a = await enter(app, 1), b = await enter(app, 2), c = await enter(app, 3);
    await until('all known', () => a.room.size === 3);
    for (let i = 0; i < 40; i++) { a.send(pose(i)); b.send(pose(100 + i)); await wait(25); }
    await wait(100);
    const got = c.of('poses'), list = got.flatMap((m) => m.list);
    console.log(`80 poses from 2 players over 1 s reached a third in ${got.length} messages`);
    expect(list.filter(([id]) => id === a.id).map(([, ms]) => ms)).toEqual(Array.from({ length: 40 }, (_, i) => i));
    expect(list.filter(([id]) => id === b.id)).toHaveLength(40);
    expect(got.length).toBeLessThan(60);
    expect(a.of('poses').flatMap((m) => m.list).some(([id]) => id === a.id)).toBe(false);
  });

  it('keeps id, seat and best across a drop, and forgets nobody early', async () => {
    const app = await serve({ graceMs: 400 }), a = await enter(app, 1), b = await enter(app, 2, 'garden', { best: 12.345 }), id = b.id;
    b.send(pose(5));
    await until('pose', () => a.of('poses').length > 0);
    b.ws.terminate();
    await until('offline', () => a.room.get(id)?.online === false);
    const b2 = await enter(app, 2);
    expect(b2.id).toBe(id);
    await until('online', () => a.room.get(id)?.online === true);
    expect(b2.room.get(id)!.best).toBe(12.35);
    b2.ws.terminate();
    await until('removed', () => !a.room.has(id));
    expect((await enter(app, 2)).id).toBe(id);
  });

  it('gives a newcomer the last pose of everyone, resting or not', async () => {
    const app = await serve(), a = await enter(app, 1);
    a.send(pose(7));
    await wait(100);
    const b = await enter(app, 2);
    await until('pose', () => b.of('poses').length > 0);
    expect(b.of('poses')[0]!.list).toEqual([[a.id, 7, [7, 1, 0, 0, 1]]]);
  });

  it('frees the seat at once when someone leaves on purpose', async () => {
    const app = await serve(), a = await enter(app, 1), b = await enter(app, 2);
    await until('two', () => a.room.size === 2);
    b.ws.close(1000);
    await until('gone', () => a.room.size === 1);
    expect(a.of('left')).toHaveLength(1);
  });

  it('a second tab replaces the first without a gap', async () => {
    const app = await serve(), a = await enter(app, 1), b = await enter(app, 2), b2 = await enter(app, 2);
    await until('old tab closed', () => b.code === 4001);
    expect(b2.id).toBe(b.id);
    await wait(100);
    expect(a.of('player').every((m) => m.player.online)).toBe(true);
    expect(a.of('left')).toHaveLength(0);
    b2.send(pose(3));
    await until('new tab drives', () => a.of('poses').length > 0);
  });

  it('holds twelve, then says full, but still lets a member back in', async () => {
    const app = await serve(), all = await Promise.all(Array.from({ length: MAX_PLAYERS }, (_, i) => enter(app, i)));
    expect(new Set(all.map((p) => p.id)).size).toBe(MAX_PLAYERS);
    const late = new Peer(app);
    await until('open', () => late.ws.readyState === 1);
    late.send({ t: 'join', room: 'garden', key: 'secret-key-99', name: '', color: 0, best: 0 });
    await until('refused', () => late.code !== 0);
    expect(late.of('error')[0]!.code).toBe('full');
    all[3]!.ws.terminate();
    expect((await enter(app, 3)).id).toBe(all[3]!.id);
  });

  it('forgets a room a while after the last player leaves', async () => {
    const app = await serve({ graceMs: 100, roomIdleMs: 400 }), a = await enter(app, 1), id = a.id;
    a.ws.terminate();
    await until('nobody', () => app.rooms.counts().players === 0);
    expect(app.rooms.counts().rooms).toBe(1);
    await until('room gone', () => app.rooms.counts().rooms === 0);
    expect((await enter(app, 1)).id).not.toBe(id);
  });

  it('drops the longest-empty room when out of space', async () => {
    const app = await serve({ maxRooms: 2 });
    const a = await enter(app, 1, 'room1');
    a.ws.close(1000);
    await until('empty', () => app.rooms.counts().players === 0);
    await enter(app, 2, 'room2');
    await enter(app, 3, 'room3');
    expect(app.rooms.counts()).toEqual({ rooms: 2, players: 2 });
  });

  it('never tells anyone a key', async () => {
    const app = await serve({ graceMs: 200 }), a = await enter(app, 1), b = await enter(app, 2), b2 = await enter(app, 2);
    b2.send({ t: 'rename', name: 'secret', color: 3 });
    b2.send({ t: 'best', best: 5, finished: true });
    b2.send({ t: 'nonsense' });
    b2.send(pose(1));
    await wait(150);
    b2.ws.terminate();
    await until('left', () => a.of('left').length > 0);
    const all = a.raw + b.raw + b2.raw + String((await get(app, '/healthz')).body);
    expect(all.length).toBeGreaterThan(500);
    expect(all).not.toContain('secret-key');
    expect(all).not.toContain('"key"');
  });

  it('keeps the best height and the finish through a restarted climb', async () => {
    const app = await serve(), a = await enter(app, 1), b = await enter(app, 2);
    b.send({ t: 'best', best: 114, finished: true });
    b.send({ t: 'best', best: 0, finished: false });
    await until('best', () => a.room.get(b.id)?.best === 114);
    await wait(80);
    expect(a.room.get(b.id)).toMatchObject({ best: 114, finished: true });
  });
});

describe('hostile input', () => {
  it('checks every field', () => {
    const j = (m: unknown) => parseMessage(JSON.stringify(m)), good = { t: 'join', room: 'abcdef', key: '12345678', name: 'x', color: 1, best: 1 };
    expect(j(good)).toEqual({ ok: good });
    expect(j({ ...good, extra: 1, __proto__: { a: 1 } })).toEqual({ ok: good });
    for (const room of ['', 'abc', 'ABCDEF', 'a b c d', '../../x', 'x'.repeat(13), 5, null, ['abcdef']]) expect(j({ ...good, room })).toEqual({ bad: 'bad-room' });
    for (const key of ['', 'short', 'x'.repeat(101), 7, null, 'has space in it', 'nul\0nul\0nul']) expect(j({ ...good, key })).toEqual({ bad: 'bad-message' });
    expect(j({ ...good, best: 1e9, color: 99 })).toEqual({ ok: { ...good, best: 200, color: 0 } });
    const p = [1, 2, 0, 0, 1];
    expect(j({ t: 'pose', ms: 1.26, p: [1.23456, 2, 0, 3.14159, 1] })).toEqual({ ok: { t: 'pose', ms: 1.3, p: [1.235, 2, 0, 3.142, 1] } });
    for (const bad of [[1, 2, 0, 0], [...p, 1], ['1', 2, 0, 0, 1], [null, 2, 0, 0, 1], [1e9, 2, 0, 0, 1], [1, 2, 0, 9, 1], [1, 2, 0, 0, -1], { length: 5 }, 'xxxxx', null]) expect(j({ t: 'pose', ms: 1, p: bad })).toEqual({ bad: 'bad-message' });
    expect(parseMessage('{"t":"pose","ms":1,"p":[1e999,0,0,0,1]}')).toEqual({ bad: 'bad-message' });
    for (const ms of [-1, 1e99, '1', null]) expect(j({ t: 'pose', ms, p })).toEqual({ bad: 'bad-message' });
    for (const text of ['', '{', 'null', '1', '"x"', '[]', '{}', '{"t":"__proto__"}', '{"t":"best","best":null,"finished":true}', '{"t":"best","best":1,"finished":1}']) expect(parseMessage(text)).toEqual({ bad: 'bad-message' });
  });

  it('cleans names', () => {
    expect(cleanName('  Ann \n\t Lee  ')).toBe('Ann Lee');
    expect(cleanName('a\u0000b\u202Ec\u200Bd\u0007')).toBe('abcd');
    expect(cleanName('x'.repeat(500))).toBe('x'.repeat(16));
    expect(Array.from(cleanName('🏔️'.repeat(20))).length).toBeLessThanOrEqual(16);
    expect(cleanName('Zoë 山田')).toBe('Zoë 山田');
    for (const v of ['', '   ', '\u200d\u200d', '\u202e', '\u0301', 5, null, {}]) expect(cleanName(v)).toBe('');
    expect(cleanName('\ud800bad').isWellFormed()).toBe(true);
  });

  it('gives nameless players different names', async () => {
    const app = await serve(), a = await enter(app, 1, 'garden', { name: '\u0000 ' }), b = await enter(app, 2, 'garden', { name: 42 });
    expect([...b.room.values()].map((p) => p.name)).toEqual(['Climber 1', 'Climber 2']);
    a.send({ t: 'rename', name: '<b>Hi</b>', color: 2 });
    await until('renamed', () => b.room.get(a.id)?.name === '<b>Hi</b>');
  });

  it('cuts off junk, oversized and flooding senders while the room carries on', async () => {
    const app = await serve(), a = await enter(app, 1), b = await enter(app, 2);
    const big = await enter(app, 3), junk = await enter(app, 4), binary = await enter(app, 5), flood = await enter(app, 6), stranger = new Peer(app);
    big.send('x'.repeat(2000));
    for (let i = 0; i < 300; i++) { junk.send('{"t":'); binary.ws.send(Buffer.alloc(100, 255)); }
    for (let i = 0; i < 2000; i++) flood.send(pose(i % 400, i));
    await until('stranger open', () => stranger.ws.readyState === 1);
    stranger.send('hello');
    await until('all cut off', () => [big, junk, binary, flood, stranger].every((p) => p.code !== 0));
    expect([big, junk, binary, flood, stranger].map((p) => p.code)).toEqual([1009, 1008, 1008, 1008, 1008]);
    const through = b.of('poses').flatMap((m) => m.list).length;
    console.log(`flood of 2000 poses: ${through} relayed`);
    expect(through).toBeLessThan(200);
    a.send(pose(50));
    await until('still works', () => b.of('poses').some((m) => m.list.some(([id]) => id === a.id)));
  });

  it('limits messages that everyone hears', async () => {
    const app = await serve(), a = await enter(app, 1), b = await enter(app, 2);
    for (let i = 0; i < 60; i++) a.send({ t: 'rename', name: `n${i}`, color: 0 });
    await wait(300);
    expect(b.of('player').length).toBeLessThan(25);
  });

  it('refuses the wrong path and too many sockets from one address', async () => {
    const app = await serve({ perIp: 3 }), from = (ip: string) => ({ headers: { 'x-forwarded-for': `6.6.6.6, ${ip}` } });
    for (let i = 0; i < 3; i++) await enter(app, i, 'garden', {}, from('9.9.9.9'));
    const more = new Peer(app, from('9.9.9.9')), other = new Peer(app, from('8.8.8.8'));
    await until('refused', () => more.code !== 0);
    await until('others fine', () => other.ws.readyState === 1);
    sockets[0]!.terminate();
    await until('slot freed', () => app.rooms.counts().players === 2);
    await enter(app, 7, 'garden', {}, from('9.9.9.9'));
    const wrong = new WebSocket(`ws://127.0.0.1:${app.port}/other`);
    const err = await new Promise<Error>((ok) => { wrong.on('error', ok); });
    expect(err.message).toContain('404');
  });

  it('works out the address behind proxies', () => {
    expect(clientIp('::ffff:203.0.113.9', '1.2.3.4')).toBe('203.0.113.9');
    expect(clientIp('::ffff:172.17.0.1', 'junk, 1.2.3.4')).toBe('1.2.3.4');
    expect(clientIp('10.0.0.1', '1.2.3.4, 5.6.7.8', 2)).toBe('1.2.3.4');
    expect(clientIp('127.0.0.1', undefined)).toBe('127.0.0.1');
    expect(clientIp('2001:db8:1:2:aaaa::1', undefined)).toBe(clientIp('2001:db8:1:2:bbbb:1:2:3', undefined));
    expect(clientIp('2001:db8:1:2::1', undefined)).not.toBe(clientIp('2001:db8:1:3::1', undefined));
  });

  it('drops dead sockets and ones that never join', async () => {
    const app = await serve({ heartbeatMs: 150, joinMs: 200 }), a = await enter(app, 1);
    const dead = await enter(app, 2, 'garden', {}, { autoPong: false }), idle = new Peer(app);
    await until('dead one offline', () => a.room.get(dead.id)?.online === false);
    await until('idle one closed', () => idle.code !== 0);
    expect(idle.code).toBe(1008);
    expect(a.code).toBe(0);
  });

  it('skips poses for a slow reader and cuts off a stuck one', () => {
    const ws = { readyState: 1 as const, bufferedAmount: 0, send: vi.fn(), terminate: vi.fn() };
    guardedSend(ws, 'pose', true);
    ws.bufferedAmount = SLOW_BYTES + 1;
    guardedSend(ws, 'pose', true);
    guardedSend(ws, 'player');
    expect(ws.send.mock.calls.map((c) => c[0] as string)).toEqual(['pose', 'player']);
    ws.bufferedAmount = STUCK_BYTES + 1;
    guardedSend(ws, 'player');
    expect([ws.send.mock.calls.length, ws.terminate.mock.calls.length]).toEqual([2, 1]);
  });
});

it('stops cleanly on SIGTERM and tells players to come back', async () => {
  const kid = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', exit: number | null = null;
  kid.stdout.on('data', (d) => { out += String(d); });
  kid.stderr.on('data', (d) => { out += String(d); });
  kid.on('exit', (c) => { exit = c; });
  try {
    await until('listening', () => /listening on \d+/.test(out), 15_000);
    const p = await enter({ port: Number(/listening on (\d+)/.exec(out)![1]) } as App, 1);
    const t = performance.now();
    kid.kill('SIGTERM');
    await until('exit', () => exit !== null);
    console.log(`SIGTERM to exit: ${(performance.now() - t).toFixed(0)} ms`);
    expect([exit, p.code]).toEqual([0, 1012]);
    expect(out.trim()).toMatch(/^listening on \d+$/);
  } finally { kid.kill('SIGKILL'); }
}, 30_000);
