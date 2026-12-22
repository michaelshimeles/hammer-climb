import { describe, expect, it } from 'vitest';
import { LEVEL } from '../src/shared/level/index.ts';
import { HEAD_CIRCLE, POT_OUTLINE, Sim } from '../src/shared/sim.ts';
import type { SimState, Vec2 } from '../src/shared/types.ts';
import { rng } from '../tools/bot/pilot.ts';

/** Abuses the physics all over the mountain. Same seeds every run, so a failure repeats. */

const solids = LEVEL.pieces.map((p) => {
  const xs = p.pts.map((q) => q[0]), ys = p.pts.map((q) => q[1]);
  return { id: p.id, pts: p.pts, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
});
const side = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cuts = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

/** The solid a point is inside, or ''. */
function solidAt([x, y]: Vec2): string {
  for (const s of solids) {
    if (x < s.x0 || x > s.x1 || y < s.y0 || y > s.y1) continue;
    let within = false;
    for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) {
      const a = s.pts[i]!, b = s.pts[j]!;
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) within = !within;
    }
    if (within) return s.id;
  }
  return '';
}
/** The solid whose outline a straight move crosses, or ''. */
function crossed(a: Vec2, b: Vec2): string {
  for (const s of solids) {
    if (Math.max(a[0], b[0]) < s.x0 || Math.min(a[0], b[0]) > s.x1 || Math.max(a[1], b[1]) < s.y0 || Math.min(a[1], b[1]) > s.y1) continue;
    for (let i = 0; i < s.pts.length; i++) if (cuts(a, b, s.pts[i]!, s.pts[(i + 1) % s.pts.length]!)) return s.id;
  }
  return '';
}
const onPot = (s: SimState, x: number, y: number): Vec2 => [s.x + x * Math.cos(s.a) - y * Math.sin(s.a), s.y + x * Math.sin(s.a) + y * Math.cos(s.a)];
const headOf = (s: SimState): Vec2 => { const [x, y] = onPot(s, 0, 0.6); return [x + Math.cos(s.h) * s.r, y + Math.sin(s.h) * s.r]; };

/** True when a climber dropped in at `s` would start inside something. */
function blocked(s: SimState): boolean {
  const ring = [...POT_OUTLINE.map(([x, y]) => onPot(s, x * 1.08, y * 1.08)), onPot(s, 0.27, 0.75), onPot(s, HEAD_CIRCLE[0] + 0.2, HEAD_CIRCLE[1]), onPot(s, 0, HEAD_CIRCLE[1] + 0.2), onPot(s, HEAD_CIRCLE[0] - 0.2, HEAD_CIRCLE[1]), onPot(s, -0.27, 0.75)];
  if ([...ring, onPot(s, 0, 0), headOf(s)].some((p) => solidAt(p))) return true;
  return ring.some((p, i) => crossed(p, ring[(i + 1) % ring.length]!)) || crossed(onPot(s, 0, 0.6), headOf(s)) !== '';
}

type Hand = (t: number, cursor: Vec2) => Vec2;
const HANDS: Record<string, (r: () => number) => Hand> = {
  // The whole reach and more in one tick, faster than any mouse.
  flicks: (r) => { const every = 1 + Math.floor(r() * 25); return (t) => { const a = r() * 6.28, d = t % every ? 0 : r() * 4; return [Math.cos(a) * d, Math.sin(a) * d]; }; },
  whirls: (r) => { const speed = (r() - 0.5) * 1.2; return (t, [cx, cy]) => [Math.cos(speed * t) * 1.8 - cx, Math.sin(speed * t) * 1.8 - cy]; },
  saws: (r) => { const every = 4 + Math.floor(r() * 20); return (t, [cx, cy]) => { const a = Math.atan2(cy, cx) + Math.PI + (r() - 0.5) * 0.6; return t % every ? [0, 0] : [Math.cos(a) * 3.6, Math.sin(a) * 3.6]; }; },
  nothing: () => () => [0, 0],
};

/** Plays `ticks` of a hand and reports the first thing that went wrong, or ''. */
function abuse(start: SimState, hand: Hand, ticks: number): { wrong: string; end: SimState } {
  const sim = new Sim({ pieces: LEVEL.pieces, spawn: [start.x, start.y], bellId: LEVEL.bellId });
  sim.setState(start);
  let was = sim.getState();
  for (let t = 0; t < ticks; t++) {
    sim.step(...hand(t, sim.cursor()));
    const s = sim.getState(), at = `at tick ${t}, ${s.x.toFixed(2)},${s.y.toFixed(2)}`;
    if (!Object.values(s).every(Number.isFinite)) return { wrong: `not a number ${at}`, end: s };
    if (s.y < -0.5 || s.y > LEVEL.summitY + 30 || Math.abs(s.x) > 60) return { wrong: `left the world ${at}`, end: s };
    const wall = crossed([was.x, was.y], [s.x, s.y]);
    if (wall) return { wrong: `pot went through ${wall} ${at}`, end: s };
    was = s;
  }
  // A hard hit may bury the head for a tick or two. It must not stay buried.
  for (let t = 0; t < 60; t++) sim.step(0, 0);
  const stuck = solidAt(headOf(sim.getState()));
  return { wrong: stuck ? `hammer left inside ${stuck}` : '', end: sim.getState() };
}

describe('the mountain survives', () => {
  it('wild mouse movement at every rest', () => {
    const wrong: string[] = [];
    LEVEL.route.filter((w) => w.rest).forEach((w, i) => {
      const names = Object.keys(HANDS), name = names[i % 3]!, r = rng(500 + i);
      const { wrong: what } = abuse({ ...Sim.restState(w.x, w.y + 0.05), h: 1.4, r: 0.4, cx: 0.07, cy: 0.39 }, HANDS[name]!(r), 300);
      if (what) wrong.push(`${name} from ${w.x},${w.y}: ${what}`);
    });
    expect(wrong).toEqual([]);
  });

  it('long falls at full speed from everywhere', () => {
    const wrong: string[] = [], r = rng(77), names = Object.keys(HANDS);
    let done = 0;
    for (let i = 0; done < 45; i++) {
      const s: SimState = { ...Sim.restState(-20 + r() * 50, 8 + r() * 108), h: r() * 6.28 - 3.14, r: 0.4, vx: (r() - 0.5) * 20, vy: -8 - r() * 20 };
      if (blocked(s)) continue;
      const name = names[done++ % names.length]!, { wrong: what } = abuse(s, HANDS[name]!(r), 360);
      if (what) wrong.push(`${name} from ${s.x.toFixed(1)},${s.y.toFixed(1)}: ${what}`);
    }
    expect(wrong).toEqual([]);
  });

  it('nowhere a pot comes to rest holds it for good', () => {
    const r = rng(9), held: string[] = [];
    for (let i = 0, done = 0; done < 14; i++) {
      const s: SimState = { ...Sim.restState(-12 + r() * 40, 4 + r() * 110), h: r() * 6.28 - 3.14, r: 0.4, vx: (r() - 0.5) * 8 };
      if (blocked(s)) continue;
      done++;
      const { end } = abuse(s, HANDS.flicks!(r), 420), sim = new Sim({ pieces: LEVEL.pieces, spawn: [end.x, end.y] });
      let far = 0;
      for (let k = 0; k < 5 && far < 0.6; k++) {
        sim.setState(end);
        let aim: Vec2 = [0, 0];
        for (let t = 0; t < 960 && far < 0.6; t++) {
          if (t % 30 === 0) { const a = r() * 6.28, d = Math.sqrt(r()) * 1.87; aim = [Math.cos(a) * d, Math.sin(a) * d]; }
          const [cx, cy] = sim.cursor();
          sim.step((aim[0] - cx) / 6, (aim[1] - cy) / 6);
          const p = sim.pose();
          far = Math.max(far, Math.hypot(p.x - end.x, p.y - end.y));
        }
      }
      if (far < 0.6) held.push(`${end.x.toFixed(2)},${end.y.toFixed(2)} moved only ${far.toFixed(2)} m`);
    }
    expect(held).toEqual([]);
  });
});
