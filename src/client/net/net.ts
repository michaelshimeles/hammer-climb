import { SEND_HZ, packPose, unpackPose, type ClientMessage, type PlayerInfo, type ServerMessage } from '../../shared/protocol.ts';
import type { Pose } from '../../shared/types.ts';
import { Track } from './motion.ts';

export type NetStatus = 'solo' | 'connecting' | 'online' | 'reconnecting' | 'full';
/** Why the game went back to solo without being asked to. */
export type NetNotice = '' | 'replaced' | 'bad-room';

interface Me { key: string; name: string; color: number; best: number }

const SEND_MS = 1000 / SEND_HZ;
const RETRY_FIRST = 500, RETRY_MAX = 15_000, FULL_RETRY = 12_000;
/** Connecting and joining must finish within this time. */
const JOIN_TIMEOUT = 8000;
const PING_EVERY = 5000;
/** Online for this long means the connection is good, so the next loss retries quickly again. */
const STEADY = 5000;
const RENAME_WAIT = 300;
/** Skip poses while this many bytes are stuck in the browser's send queue. */
const MAX_UNSENT = 8 * 1024;
/** Matches CLOSE_REPLACED on the server. */
const CLOSE_REPLACED = 4001;

const defaultUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

/** Room connection. Losing it never affects the local climb. */
export class Net {
  status: NetStatus = 'solo';
  room = '';
  myId = '';
  notice: NetNotice = '';
  readonly players = new Map<string, PlayerInfo>();
  onChange: () => void = () => {};

  private readonly url: string | undefined;
  private me: Me = { key: '', name: '', color: 0, best: 0 };
  private finished = false;
  private socket: WebSocket | null = null;
  private readonly tracks = new Map<string, Track>();
  private tries = 0;
  private onlineAt = 0;
  private nextPose = 0;
  private pingAt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private joinTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private renameTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(url?: string) {
    this.url = url;
    if (typeof window === 'undefined') return;
    const hurry = () => { if (this.retryTimer !== undefined && this.status !== 'full') this.connect(); };
    window.addEventListener('online', hurry);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) hurry(); });
  }

  static newRoomCode(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  }

  join(room: string, me: Me) {
    const code = room.trim().toLowerCase();
    if (code === this.room && this.status === 'online') {
      this.rename(me.name, me.color);
      return this.sendBest(me.best, this.finished);
    }
    this.me = { ...me };
    this.notice = '';
    this.disconnect(1000);
    this.forget();
    this.room = code;
    this.finished = false;
    this.tries = 0;
    this.status = 'connecting';
    this.connect();
    this.changed();
  }

  leave() {
    this.goSolo('');
  }

  /** Call every frame; it throttles itself. */
  sendPose(p: Pose, now: number) {
    if (this.status !== 'online' || now < this.nextPose) return;
    // Step from the last due time so the average rate holds, but never build up a backlog.
    this.nextPose = Math.max(this.nextPose + SEND_MS, now + SEND_MS / 2);
    if ((this.socket?.bufferedAmount ?? 0) > MAX_UNSENT) return;
    this.send({ t: 'pose', ms: Math.round(now * 10) / 10, p: packPose(p) });
  }

  /** Only goes up while in a room, as on the server, so starting a new climb does not erase it if the server restarts. */
  sendBest(best: number, finished: boolean) {
    best = Math.max(best, this.me.best);
    finished ||= this.finished;
    const same = Math.round(best * 100) === Math.round(this.me.best * 100) && finished === this.finished;
    this.me.best = best;
    this.finished = finished;
    if (!same && this.status === 'online') this.send({ t: 'best', best, finished });
  }

  rename(name: string, color: number) {
    if (name === this.me.name && color === this.me.color) return;
    this.me.name = name;
    this.me.color = color;
    // Names arrive one keystroke at a time.
    clearTimeout(this.renameTimer);
    this.renameTimer = setTimeout(() => {
      if (this.status === 'online') this.send({ t: 'rename', name: this.me.name.slice(0, 64), color: this.me.color });
    }, RENAME_WAIT);
  }

  /** Smoothed pose of a friend for drawing at time `now`, or null if there is nothing yet. */
  poseOf(id: string, now: number): Pose | null {
    return this.tracks.get(id)?.sample(now) ?? null;
  }

  /** Playback delay and delivery unevenness for a friend, in ms. For tests and debugging. */
  timingOf(id: string) {
    return this.tracks.get(id)?.timing ?? null;
  }

  private connect() {
    this.disconnect();
    let ws: WebSocket;
    try { ws = new WebSocket(this.url ?? defaultUrl()); } catch { return this.retry(); }
    this.socket = ws;
    // Every handler checks that it belongs to the current socket, so an old one can never interfere.
    ws.onopen = () => {
      if (ws === this.socket) this.send({ t: 'join', room: this.room, ...this.me, name: this.me.name.slice(0, 64), best: this.me.best || 0 });
    };
    ws.onmessage = (e) => {
      if (ws !== this.socket) return;
      this.pingAt = 0;
      try { this.receive(JSON.parse(String(e.data)) as ServerMessage); } catch (err) { console.warn('Ignored a bad room message', err); }
    };
    ws.onclose = (e) => {
      if (ws !== this.socket) return;
      if (e.code === CLOSE_REPLACED) this.goSolo('replaced');
      else this.lost();
    };
    this.joinTimer = setTimeout(() => this.lost(), JOIN_TIMEOUT);
  }

  private receive(m: ServerMessage) {
    const now = performance.now();
    switch (m.t) {
      case 'joined':
        clearTimeout(this.joinTimer);
        this.pingTimer = setInterval(() => this.ping(), PING_EVERY);
        this.forget();
        this.myId = m.id;
        for (const p of m.players) this.players.set(p.id, p);
        this.status = 'online';
        this.onlineAt = now;
        this.nextPose = 0;
        // The best may have changed while the join was on its way.
        this.send({ t: 'best', best: this.me.best, finished: this.finished });
        return this.changed();
      case 'player':
        this.players.set(m.player.id, m.player);
        return this.changed();
      case 'left':
        this.players.delete(m.id);
        this.tracks.delete(m.id);
        return this.changed();
      case 'poses':
        for (const [id, ms, p] of m.list) {
          if (id === this.myId || !this.players.has(id)) continue;
          let t = this.tracks.get(id);
          if (!t) this.tracks.set(id, (t = new Track()));
          t.push(ms, unpackPose(p), now);
        }
        return;
      case 'error':
        if (m.code === 'bad-room') return this.goSolo('bad-room');
        if (m.code === 'full') {
          // Keep asking now and then. A seat opens when someone leaves.
          this.disconnect();
          this.forget();
          this.status = 'full';
          this.retryTimer = setTimeout(() => this.connect(), FULL_RETRY * (0.8 + Math.random() * 0.4));
          this.changed();
        }
    }
  }

  /** The browser does not say when a connection dies quietly, so ask. */
  private ping() {
    const now = performance.now();
    if (this.pingAt) return this.lost();
    this.pingAt = now;
    this.send({ t: 'ping', ms: Math.round(now) });
  }

  private lost() {
    this.disconnect();
    if (this.status === 'online') {
      this.status = 'reconnecting';
      if (performance.now() - this.onlineAt > STEADY) this.tries = 0;
    } else if (this.tries === 2) {
      // A short drop should not flicker, but a longer one shows friends as offline.
      for (const [id, p] of this.players) if (id !== this.myId) this.players.set(id, { ...p, online: false });
    }
    this.retry();
    this.changed();
  }

  private retry() {
    const wait = Math.min(RETRY_MAX, RETRY_FIRST * 2 ** this.tries++);
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), wait * (0.5 + Math.random() * 0.5));
  }

  private goSolo(notice: NetNotice) {
    this.disconnect(1000);
    this.forget();
    this.room = '';
    this.status = 'solo';
    this.notice = notice;
    this.changed();
  }

  /** Lets go of the socket and every timer. Code 1000 tells the server we left on purpose. */
  private disconnect(code?: number) {
    clearTimeout(this.retryTimer);
    clearTimeout(this.joinTimer);
    clearInterval(this.pingTimer);
    this.retryTimer = undefined;
    this.pingAt = 0;
    const ws = this.socket;
    this.socket = null;
    try { ws?.close(code); } catch { /* already closed */ }
  }

  private forget() {
    this.players.clear();
    this.tracks.clear();
    this.myId = '';
  }

  private send(m: ClientMessage) {
    if (this.socket?.readyState !== 1) return;
    try { this.socket.send(JSON.stringify(m)); } catch { /* the close handler deals with it */ }
  }

  private changed() {
    try { this.onChange(); } catch (e) { console.error(e); }
  }
}
