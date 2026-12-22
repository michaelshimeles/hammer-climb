import { afterEach, describe, expect, it, vi } from 'vitest';
import { startServer, type AppOptions } from '../server/app.ts';
import { Track } from '../src/client/net/motion.ts';
import { Net } from '../src/client/net/net.ts';
import { DT, TICK_HZ } from '../src/shared/config.ts';
import { packPose, unpackPose } from '../src/shared/protocol.ts';
import { Sim, wrapAngle } from '../src/shared/sim.ts';
import type { Pose } from '../src/shared/types.ts';

/** Seeded random, so a failure repeats. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Real physics: the climber keeps swinging the hammer in full circles and throwing itself off flat ground. */
const TRUTH: Pose[] = (() => {
  const sim = new Sim({ pieces: [{ id: 'g', pts: [[-200, -1], [200, -1], [200, 0], [-200, 0]], surface: 'stone', look: 'rock' }], spawn: [0, 0.42] });
  const out: Pose[] = [];
  for (let i = 0; i < 20 * TICK_HZ; i++) {
    const [cx, cy] = sim.cursor(), a = -i * DT * 7, reach = 1.3 + 0.5 * Math.sin(i * DT * 3);
    sim.step(Math.cos(a) * reach - cx, Math.sin(a) * reach - cy);
    out.push(sim.pose());
  }
  return out;
})();
/** True pose at `ms` on the sender's clock, between ticks. */
const truthAt = (ms: number): Pose => {
  const f = Math.min(TRUTH.length - 2, Math.max(0, (ms / 1000) * TICK_HZ)), i = Math.floor(f), t = f - i, a = TRUTH[i]!, b = TRUTH[i + 1]!;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: a.a + (b.a - a.a) * t, h: a.h + wrapAngle(b.h - a.h) * t, r: a.r + (b.r - a.r) * t };
};

interface Line { latency: number; jitter: number; loss: number; seed?: number; stall?: [at: number, ms: number] }

/**
 * Sender at 60 fps and 20 poses a second, server flushing at 30 Hz, one ordered
 * stream like TCP, viewer at 60 fps with an unrelated clock.
 */
function simulate({ latency, jitter, loss, seed = 1, stall }: Line) {
  const rnd = random(seed), CLOCK = 987_654.3, FLUSH = 1000 / 30;
  const mail: { at: number; ms: number; p: Pose }[] = [];
  let due = 0, clear = 0;
  for (let f = 0; f * (1000 / 60) < 19_000; f++) {
    const ms = f * (1000 / 60);
    if (ms < due) continue;
    due += 50;
    if (rnd() < loss) continue;
    let up = ms + latency / 2 + (rnd() * jitter) / 2;
    if (stall && up > stall[0] && up < stall[0] + stall[1]) up = stall[0] + stall[1];
    const flushed = Math.ceil(up / FLUSH) * FLUSH;
    clear = Math.max(clear, flushed + latency / 2 + (rnd() * jitter) / 2);
    mail.push({ at: clear + CLOCK, ms: Math.round(ms * 10) / 10, p: unpackPose(packPose(truthAt(ms))) });
  }
  const track = new Track(), err: number[] = [], angle: number[] = [], jerk: number[] = [], naive: number[] = [], pace: number[] = [];
  let k = 0, latest: Pose | null = null, prev: { drawn: Pose; real: Pose; raw: Pose; lag: number } | null = null, delay = 0;
  for (let f = 0; f * (1000 / 60) < 18_500; f++) {
    const now = CLOCK + f * (1000 / 60) + 3;
    for (; k < mail.length && mail[k]!.at <= now; k++) { latest = mail[k]!.p; track.push(mail[k]!.ms, latest, mail[k]!.at); }
    const drawn = track.sample(now);
    if (!drawn || !latest) continue;
    const real = truthAt(now - track.timing.lag);
    if (f > 120) {
      err.push(Math.hypot(drawn.x - real.x, drawn.y - real.y));
      angle.push(Math.abs(wrapAngle(drawn.h - real.h)));
      if (prev) {
        pace.push(Math.abs(track.timing.lag - prev.lag) / (1000 / 60));
        // How far one frame's movement differs from what the friend really did in that frame.
        jerk.push(Math.hypot(drawn.x - prev.drawn.x - real.x + prev.real.x, drawn.y - prev.drawn.y - real.y + prev.real.y));
        naive.push(Math.hypot(latest.x - prev.raw.x - real.x + prev.real.x, latest.y - prev.raw.y - real.y + prev.real.y));
      }
      delay = Math.max(delay, track.timing.delay);
    }
    prev = { drawn, real, raw: latest, lag: track.timing.lag };
  }
  const p99 = (v: number[]) => v.toSorted((a, b) => a - b)[Math.floor(v.length * 0.99)]!, rms = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length);
  return {
    errRms: rms(err) * 100, errP99: p99(err) * 100, errMax: Math.max(...err) * 100, angP99: p99(angle), angMax: Math.max(...angle),
    jerkP99: p99(jerk) * 100, jerkMax: Math.max(...jerk) * 100, naiveP99: p99(naive) * 100, naiveMax: Math.max(...naive) * 100, delay, pace: Math.max(...pace) * 100,
  };
}
const LINES: [string, Line, { err: number; jerk: number }][] = [
  ['clean, 40 ms', { latency: 40, jitter: 0, loss: 0 }, { err: 4, jerk: 4 }],
  ['home wifi, 60 +0..30 ms, 1% lost', { latency: 60, jitter: 30, loss: 0.01 }, { err: 4, jerk: 4 }],
  ['bad, 120 +0..80 ms, 5% lost', { latency: 120, jitter: 80, loss: 0.05 }, { err: 5, jerk: 4 }],
  ['awful, 200 +0..150 ms, 10% lost', { latency: 200, jitter: 150, loss: 0.1 }, { err: 12, jerk: 5 }],
  ['half-second stall', { latency: 60, jitter: 20, loss: 0, stall: [8000, 500] }, { err: 12, jerk: 5 }],
];

describe('friend motion', () => {
  it('is tested on motion that is fast and wraps', () => {
    const top = Math.max(...TRUTH.slice(1).map((p, i) => Math.hypot(p.x - TRUTH[i]!.x, p.y - TRUTH[i]!.y) * TICK_HZ));
    const wraps = TRUTH.slice(1).filter((p, i) => Math.abs(p.h - TRUTH[i]!.h) > Math.PI).length;
    console.log(`truth: top speed ${top.toFixed(1)} m/s, hammer angle wraps ${wraps} times`);
    expect(top).toBeGreaterThan(3);
    expect(wraps).toBeGreaterThan(5);
  });

  it.each(LINES)('stays smooth: %s', (name, line, limit) => {
    const runs = [1, 2, 3].map((seed) => simulate({ ...line, seed }));
    const r = Object.fromEntries(Object.keys(runs[0]!).map((k) => [k, Math.max(...runs.map((x) => x[k as keyof typeof x]))])) as (typeof runs)[0];
    console.log(name.padEnd(34), `error rms ${r.errRms.toFixed(1)} p99 ${r.errP99.toFixed(1)} cm | frame jump p99 ${r.jerkP99.toFixed(1)} max ${r.jerkMax.toFixed(1)} cm (raw poses: ${r.naiveP99.toFixed(0)} / ${r.naiveMax.toFixed(0)}) | hammer p99 ${r.angP99.toFixed(2)} rad | delay up to ${r.delay.toFixed(0)} ms | playback speed off by up to ${r.pace.toFixed(0)}%`);
    expect(r.errP99).toBeLessThan(limit.err);
    expect(r.jerkP99).toBeLessThan(limit.jerk);
    expect(r.jerkMax).toBeLessThan(10);
    expect(r.jerkP99).toBeLessThan(r.naiveP99 / 5);
    expect(r.delay).toBeGreaterThanOrEqual(99);
    expect(r.delay).toBeLessThan(180);
  });

  const at = (x: number, h = 0, y = 0): Pose => ({ x, y, a: 0, h, r: 1 });
  /** Feeds a track at 20 Hz with 30 ms latency and returns every drawn frame. */
  function play(poses: Pose[], extraMs = 0, clock = 5000) {
    const t = new Track(), out: { ms: number; p: Pose }[] = [];
    let k = 0;
    for (let now = 0; now < poses.length * 50 + extraMs; now += 1000 / 60) {
      for (; k < poses.length && k * 50 + 30 <= now; k++) t.push(clock + k * 50, poses[k]!, k * 50 + 30);
      const p = t.sample(now);
      if (p) out.push({ ms: now, p });
    }
    return out;
  }

  it('turns the hammer the short way across the pi seam', () => {
    const drawn = play(Array.from({ length: 60 }, (_, i) => at(0, wrapAngle(2.5 + i * 0.12)))).slice(12);
    const steps = drawn.slice(1).map((d, i) => wrapAngle(d.p.h - drawn[i]!.p.h));
    expect(Math.max(...steps.map(Math.abs))).toBeLessThan(0.06);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(drawn.every((d) => Math.abs(d.p.h) <= Math.PI)).toBe(true);
  });

  it('snaps on a teleport and never draws a place in between', () => {
    const drawn = play([...Array.from({ length: 20 }, () => at(0, 0, 80)), ...Array.from({ length: 20 }, () => at(0, 0, 0))]);
    expect(Math.max(...drawn.map((d) => Math.min(Math.abs(d.p.y - 80), Math.abs(d.p.y))))).toBeLessThan(1e-6);
    expect(drawn[0]!.p.y).toBeCloseTo(80);
    expect(drawn.at(-1)!.p.y).toBeCloseTo(0);
  });

  it('follows a full-speed fall without calling it a teleport', () => {
    const drawn = play(Array.from({ length: 40 }, (_, i) => at(0, 0, 100 - i * 1.4))).slice(12);
    const steps = drawn.slice(1).map((d, i) => drawn[i]!.p.y - d.p.y).slice(0, -8);
    expect(Math.max(...steps)).toBeLessThan(0.6);
    expect(Math.min(...steps)).toBeGreaterThan(0.35);
  });

  it('lands without sinking into the ground', () => {
    const drawn = play([...Array.from({ length: 20 }, (_, i) => at(0, 0, 20 - i)), ...Array.from({ length: 20 }, () => at(0, 0, 1))]);
    expect(Math.min(...drawn.map((d) => d.p.y))).toBeGreaterThan(0.97);
  });

  it('coasts briefly on a gap, then holds', () => {
    const drawn = play(Array.from({ length: 20 }, (_, i) => at(i * 0.2)), 1000);
    const past = drawn.at(-1)!.p.x - 19 * 0.2;
    expect(past).toBeGreaterThan(0.1);
    expect(past).toBeLessThanOrEqual(0.33);
    expect(drawn.at(-1)!.p.x).toBe(drawn.at(-10)!.p.x);
  });

  it('starts over when a friend reloads and their clock restarts', () => {
    const t = new Track();
    for (let i = 0; i < 20; i++) t.push(900_000 + i * 50, at(i * 0.1), i * 50);
    t.sample(1000);
    for (let i = 0; i < 20; i++) t.push(200 + i * 50, at(5 + i * 0.1), 3000 + i * 50);
    expect(t.sample(3960)!.x).toBeGreaterThan(6);
    expect(t.timing.delay).toBeLessThan(151);
  });

  it('gives the same answer twice in one frame and nothing before the first pose', () => {
    const t = new Track();
    expect(t.sample(10)).toBeNull();
    t.push(1, at(1), 20);
    t.push(51, at(2), 70);
    expect(t.sample(130)).toBe(t.sample(130));
  });
});

const until = async (what: string, ok: () => boolean, ms = 8000) => {
  for (const end = performance.now() + ms; !ok();) {
    if (performance.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 5));
  }
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Net against a real server', () => {
  const nets: Net[] = [], servers: Awaited<ReturnType<typeof startServer>>[] = [];
  const serve = async (o: Partial<AppOptions> = {}) => { const s = await startServer({ port: 0, ...o }); servers.push(s); return s; };
  const client = (port: number) => { const n = new Net(`ws://127.0.0.1:${port}/ws`); nets.push(n); return n; };
  const who = (n: number, best = 0) => ({ key: `private-key-number-${n}`, name: `P${n}`, color: n, best });
  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    for (const n of nets.splice(0)) n.leave();
    await Promise.all(servers.splice(0).map((s) => s.close()));
  });

  it('shows a friend moving, then offline, then back in the same seat', async () => {
    const { port } = await serve(), a = client(port), b = client(port);
    a.join('ABCDEF ', who(1, 3));
    b.join('abcdef', who(2, 7.5));
    expect([a.status, a.room]).toEqual(['connecting', 'abcdef']);
    await until('both see both', () => a.players.size === 2 && b.players.size === 2);
    const id = b.myId;
    expect(a.players.get(id)).toMatchObject({ name: 'P2', color: 2, best: 7.5, online: true });
    const start = performance.now(), xs: number[] = [];
    let now = start;
    while (now - start < 1500) {
      now = performance.now();
      b.sendPose({ x: (now - start) / 200, y: 1, a: 0, h: 0, r: 1 }, now);
      const p = a.poseOf(id, now);
      if (p) xs.push(p.x);
      await wait(8);
    }
    const back = xs.slice(1).filter((x, i) => x < xs[i]! - 0.02).length;
    // One process, one clock, so the lag is the true delay from friend to screen.
    const { lag } = a.timingOf(id)!;
    console.log(`live loopback: ${xs.length} frames, ${back} backward steps, drawn ${lag.toFixed(0)} ms behind`);
    expect(back).toBe(0);
    expect(xs.at(-1)!).toBeCloseTo((now - lag - start) / 200, 0);
    expect(lag).toBeLessThan(300);

    b.sendBest(9, true);
    await until('best arrives', () => a.players.get(id)!.best === 9 && a.players.get(id)!.finished);
    (b as unknown as { socket: WebSocket }).socket.close(3000);
    await until('offline', () => a.players.get(id)?.online === false);
    await until('back', () => a.players.get(id)?.online === true && b.status === 'online');
    expect(b.myId).toBe(id);
    b.leave();
    expect([b.status, b.room, b.players.size]).toEqual(['solo', '', 0]);
    await until('gone at once', () => !a.players.has(id));
  });

  it('comes back after a server restart with its best, and never throws meanwhile', async () => {
    const first = await serve(), { port } = first, a = client(port), seen: string[] = [];
    a.onChange = () => { if (seen.at(-1) !== a.status) seen.push(a.status); };
    a.join('restart', who(1));
    await until('online', () => a.status === 'online');
    a.sendBest(42.5, true);
    await first.close();
    await until('reconnecting', () => a.status === 'reconnecting');
    for (let i = 0; i < 200; i++) a.sendPose({ x: i, y: 0, a: 0, h: 0, r: 1 }, performance.now());
    a.sendBest(43.25, true);
    a.rename('New', 5);
    await serve({ port });
    const t = performance.now();
    await until('online again', () => a.status === 'online' && a.players.get(a.myId)?.finished === true);
    console.log(`back ${(performance.now() - t).toFixed(0)} ms after the server returned`);
    expect(a.players.get(a.myId)).toMatchObject({ name: 'New', color: 5, best: 43.25 });
    expect(seen).toEqual(['connecting', 'online', 'reconnecting', 'online']);
  }, 15_000);

  it('a second tab takes the seat and the first stays out', async () => {
    const { port, rooms } = await serve(), a = client(port), b = client(port), c = client(port);
    c.join('twotabs', who(9));
    a.join('twotabs', who(1));
    await until('first tab in', () => a.status === 'online' && c.players.size === 2);
    const id = a.myId;
    let changes = 0;
    c.onChange = () => { changes++; };
    b.join('twotabs', who(1));
    await until('first tab replaced', () => a.status === 'solo');
    await wait(1500);
    expect([a.status, a.notice, b.status, b.myId]).toEqual(['solo', 'replaced', 'online', id]);
    expect(rooms.counts().players).toBe(2);
    expect(c.players.get(id)?.online).toBe(true);
    expect(changes).toBeLessThanOrEqual(2);
  });

  it('reports a full room and a bad code', async () => {
    const { port } = await serve(), all = Array.from({ length: 12 }, (_, i) => client(port));
    all.forEach((n, i) => n.join('crowded', who(i)));
    await until('twelve in', () => all.every((n) => n.players.size === 12));
    const late = client(port), odd = client(port);
    late.join('crowded', who(50));
    odd.join('no/room!', who(51));
    await until('full', () => late.status === 'full');
    await until('bad room', () => odd.notice === 'bad-room');
    expect(odd.status).toBe('solo');
  });

  it('sends one rename for a burst of typing', async () => {
    const { port } = await serve(), a = client(port);
    a.join('typing', who(1));
    await until('online', () => a.status === 'online');
    const sent = vi.spyOn((a as unknown as { socket: WebSocket }).socket, 'send');
    for (const n of ['B', 'Be', 'Bea', 'Beatrix']) a.rename(n, 1);
    await until('renamed', () => a.players.get(a.myId)?.name === 'Beatrix');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  /** A WebSocket the test controls. */
  function fakeSockets(opens: boolean, refusals = 0) {
    const made: { at: number; sent: string[]; closed: boolean }[] = [];
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', class {
      readyState = 0; bufferedAmount = 0;
      onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: (e: { code: number }) => void;
      log = { at: performance.now(), sent: [] as string[], closed: false };
      constructor() {
        made.push(this.log);
        setTimeout(() => {
          if (!opens) return this.onclose?.({ code: 1006 });
          this.readyState = 1;
          this.onopen?.();
          if (refusals-- > 0) return this.onmessage?.({ data: JSON.stringify({ t: 'error', code: 'full', message: '' }) });
          this.onmessage?.({ data: JSON.stringify({ t: 'joined', id: 'me', room: 'abcdef', players: [] }) });
        }, 5);
      }
      send(m: string) { this.log.sent.push(m); }
      close() { this.log.closed = true; }
    });
    return made;
  }

  it('backs off with jitter when the server is away', () => {
    const made = fakeSockets(false), a = new Net('ws://x/ws');
    a.join('abcdef', who(1));
    vi.advanceTimersByTime(120_000);
    const gaps = made.slice(1).map((m, i) => m.at - made[i]!.at);
    console.log(`retry gaps: ${gaps.map((g) => (g / 1000).toFixed(1)).join(', ')} s`);
    expect(gaps[0]).toBeLessThan(520);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(15_010);
    expect(made.length).toBeLessThan(22);
    expect(new Set(gaps.slice(-4)).size).toBe(4);
    a.leave();
    const n = made.length;
    vi.advanceTimersByTime(60_000);
    expect(made.length).toBe(n);
  });

  it('keeps asking a full room and gets in when a seat opens', () => {
    const made = fakeSockets(true, 2), a = new Net('ws://x/ws');
    a.join('abcdef', who(1));
    vi.advanceTimersByTime(19_000);
    expect([a.status, made.length]).toEqual(['full', 2]);
    for (let i = 0; i < 100 && a.status === 'full'; i++) vi.advanceTimersByTime(100);
    expect([a.status, made.length]).toEqual(['online', 3]);
    a.leave();
  });

  it('notices a connection that died without a word', () => {
    const made = fakeSockets(true), a = new Net('ws://x/ws');
    a.join('abcdef', who(1));
    vi.advanceTimersByTime(100);
    expect(a.status).toBe('online');
    vi.advanceTimersByTime(10_000);
    expect(a.status).toBe('reconnecting');
    expect(made[0]!.closed).toBe(true);
    a.leave();
  });

  it('sends 20 poses a second whatever the frame rate, and none into a full queue', () => {
    const made = fakeSockets(true), rates: number[] = [];
    for (const fps of [30, 60, 144]) {
      const a = new Net('ws://x/ws');
      a.join('abcdef', who(1));
      vi.advanceTimersByTime(20);
      for (let f = 0; f < fps * 10; f++) a.sendPose({ x: 0, y: 0, a: 0, h: 0, r: 1 }, 1000 + (f * 1000) / fps);
      rates.push(made.at(-1)!.sent.filter((m) => m.includes('"pose"')).length / 10);
      const socket = (a as unknown as { socket: { bufferedAmount: number } }).socket, before = made.at(-1)!.sent.length;
      socket.bufferedAmount = 1e6;
      for (let f = 0; f < 100; f++) a.sendPose({ x: 0, y: 0, a: 0, h: 0, r: 1 }, 20_000 + f * 16);
      expect(made.at(-1)!.sent.length).toBe(before);
      a.leave();
    }
    console.log(`poses per second at 30, 60, 144 fps: ${rates.join(', ')}`);
    for (const r of rates) expect(Math.abs(r - 20)).toBeLessThan(1.5);
  });

  it('survives a browser that refuses to open sockets', () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', class { constructor() { throw new Error('blocked'); } });
    const a = new Net('ws://x/ws');
    a.onChange = () => { throw new Error('broken menu'); };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => {
      a.join('abcdef', who(1));
      vi.advanceTimersByTime(30_000);
      a.sendPose({ x: 0, y: 0, a: 0, h: 0, r: 1 }, 1);
      a.sendBest(1, false);
      a.rename('x', 1);
      a.poseOf('nobody', 1);
      a.leave();
    }).not.toThrow();
    quiet.mockRestore();
  });
});
