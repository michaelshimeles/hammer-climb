import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ServerMessage } from '../src/shared/protocol.ts';
import { Rooms, type Link, type RoomOptions, type Seat } from './rooms.ts';
import { staticFiles } from './static.ts';
import { Bucket, MAX_MESSAGE_BYTES, clientIp, parseMessage } from './validate.ts';

export interface AppOptions extends RoomOptions {
  port: number;
  host?: string;
  /** Folder with the built game. */
  dist: string;
  /** Pose batches per second. Faster than clients send, so batching adds little delay. */
  flushHz: number;
  /** A socket that stays silent for two of these is dropped. */
  heartbeatMs: number;
  /** A socket must join a room within this time. */
  joinMs: number;
  /** Connections allowed from one address. A household shares one. */
  perIp: number;
  maxSockets: number;
  /** Reverse proxies in front of the server. */
  proxyHops: number;
}

const DEFAULTS: AppOptions = {
  port: 4310, dist: fileURLToPath(new URL('../dist', import.meta.url)),
  graceMs: 120_000, roomIdleMs: 15 * 60_000, maxRooms: 2000,
  flushHz: 30, heartbeatMs: 10_000, joinMs: 10_000, perIp: 40, maxSockets: 2000, proxyHops: 1,
};

/** Above this many unsent bytes a player gets no more poses. Above the second they are cut off. */
export const SLOW_BYTES = 32 * 1024, STUCK_BYTES = 512 * 1024;

/** Sends without letting a slow reader pile up memory here. */
export function guardedSend(ws: Pick<WebSocket, 'readyState' | 'bufferedAmount' | 'send' | 'terminate'>, text: string, droppable = false) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > STUCK_BYTES) ws.terminate();
  else if (!droppable || ws.bufferedAmount <= SLOW_BYTES) ws.send(text);
}

export async function startServer(options: Partial<AppOptions> = {}) {
  const o = { ...DEFAULTS, ...options };
  const rooms = new Rooms(o);
  const files = staticFiles(o.dist);
  const sockets = new Map<WebSocket, { alive: boolean; seat: Seat | null; openedAt: number }>();
  const perIp = new Map<string, number>();
  let stopping = false;

  const http = createServer((req, res) => {
    const path = req.url?.split('?')[0];
    if (path === '/healthz') {
      const body = JSON.stringify({ ok: !stopping, uptime: Math.round(process.uptime()), sockets: sockets.size, ...rooms.counts() });
      return void res.writeHead(stopping ? 503 : 200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(body);
    }
    if (path === '/ws') return void res.writeHead(426, { upgrade: 'websocket' }).end();
    files(req, res).catch(() => { if (res.headersSent) res.destroy(); else res.writeHead(500).end('Something went wrong'); });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });

  http.on('upgrade', (req, socket, head) => {
    const refuse = (status: string) => socket.on('error', () => {}).end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    if (req.url?.split('?')[0] !== '/ws') return void refuse('404 Not Found');
    if (stopping || sockets.size >= o.maxSockets) return void refuse('503 Service Unavailable');
    const ip = clientIp(req.socket.remoteAddress, String(req.headers['x-forwarded-for'] ?? ''), o.proxyHops);
    if ((perIp.get(ip) ?? 0) >= o.perIp) return void refuse('429 Too Many Requests');
    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
      ws.on('close', () => { const n = perIp.get(ip)! - 1; if (n) perIp.set(ip, n); else perIp.delete(ip); });
      accept(ws);
    });
  });

  /** Closes politely, then for certain. */
  function drop(ws: WebSocket, code: number, reason: string) {
    ws.close(code, reason);
    setTimeout(() => ws.terminate(), 2000).unref();
  }

  function accept(ws: WebSocket) {
    const me = { alive: true, seat: null as Seat | null, openedAt: performance.now() };
    sockets.set(ws, me);
    const link: Link = { send: (text, droppable) => guardedSend(ws, text, droppable), close: (code, reason) => drop(ws, code, reason) };
    const say = (m: ServerMessage) => link.send(JSON.stringify(m));
    // Room for a burst of poses after a stall. Messages that everyone hears get a tighter limit.
    const all = new Bucket(120, 60), loud = new Bucket(20, 3), mercy = new Bucket(60, 1);
    const strike = () => { if (!mercy.take(performance.now())) drop(ws, 1008, 'too many bad messages'); };

    ws.on('error', () => {});
    ws.on('pong', () => { me.alive = true; });
    ws.on('close', (code) => {
      sockets.delete(ws);
      if (me.seat) rooms.leave(me.seat, link, code === 1000, performance.now());
    });
    ws.on('message', (data, binary) => {
      if (ws.readyState !== 1) return;
      const now = performance.now();
      me.alive = true;
      if (!all.take(now) || binary) return strike();
      const parsed = parseMessage((data as Buffer).toString('utf8'));
      if ('bad' in parsed) {
        if (me.seat) return strike();
        say({ t: 'error', code: parsed.bad, message: parsed.bad === 'bad-room' ? 'That room code is not valid.' : 'The server did not understand that.' });
        return drop(ws, 1008, parsed.bad);
      }
      const m = parsed.ok;
      if (m.t === 'ping') return say({ t: 'pong', ms: m.ms });
      if (m.t !== 'pose' && !loud.take(now)) return strike();
      if (m.t === 'join') {
        if (me.seat && (me.seat.room.code !== m.room || me.seat.key !== m.key)) rooms.leave(me.seat, link, true, now);
        me.seat = rooms.join(link, m, now);
        if (me.seat) return;
        say({ t: 'error', code: 'full', message: 'That room is full.' });
        return drop(ws, 1013, 'full');
      }
      if (!me.seat) return strike();
      if (m.t === 'pose') rooms.pose(me.seat, m.ms, m.p);
      else if (m.t === 'best') rooms.best(me.seat, m.best, m.finished);
      else rooms.rename(me.seat, m.name, m.color);
    });
  }

  const timers = [
    setInterval(() => rooms.flush(), 1000 / o.flushHz),
    setInterval(() => rooms.sweep(performance.now()), Math.min(1000, o.graceMs / 4)),
    setInterval(() => {
      const now = performance.now();
      for (const [ws, s] of sockets) {
        if (!s.alive) ws.terminate();
        else if (!s.seat && now - s.openedAt > o.joinMs) drop(ws, 1008, 'did not join a room');
        else { s.alive = false; ws.ping(); }
      }
    }, o.heartbeatMs),
  ];

  await new Promise<void>((ok, fail) => { http.once('error', fail).listen(o.port, o.host, ok); });

  return {
    port: (http.address() as AddressInfo).port,
    rooms,
    /** Tells players to reconnect, then stops. Resolves once every socket is closed. */
    async close() {
      if (stopping) return;
      stopping = true;
      timers.forEach(clearInterval);
      const closed = new Promise<void>((ok) => { http.close(() => ok()); });
      http.closeIdleConnections();
      for (const ws of sockets.keys()) ws.close(1012, 'restarting');
      const force = setTimeout(() => { for (const ws of sockets.keys()) ws.terminate(); http.closeAllConnections(); }, 1500);
      await closed;
      clearTimeout(force);
    },
  };
}
