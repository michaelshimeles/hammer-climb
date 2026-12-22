import { describe, expect, it } from 'vitest';
import { box } from '../src/shared/level/shapes.ts';
import { Sim } from '../src/shared/sim.ts';
import type { Piece, SimState, SurfaceId, Vec2 } from '../src/shared/types.ts';
import { rng } from '../tools/bot/pilot.ts';

const GROUND = box('ground', 0, -5, 400, 10);
const headOf = (s: SimState): Vec2 => [s.x - Math.sin(s.a) * 0.6 + Math.cos(s.h) * s.r, s.y + Math.cos(s.a) * 0.6 + Math.sin(s.h) * s.r];

describe('hanging with a still mouse', () => {
  // A shelf whose left edge is at x = 1, four metres up. The body hangs clear of it, to the left.
  const spots: [SurfaceId, number, number, number][] = [];
  for (const surface of ['stone', 'metal'] as const) for (const below of [0.05, 0.1, 0.3]) for (const hx of [1.3, 1.6]) for (const drop of [0.6, 1.1]) spots.push([surface, below, hx, drop]);

  it.each(spots)('%s, cursor %f m under the hook, head at x %f, body %f m down', (surface, below, hx, drop) => {
    const sim = new Sim({ pieces: [GROUND, box('shelf', 2, 4, 2, 0.4, { surface })], spawn: [0.35, 3.3] });
    const x = 0.35, hy = 4.43, y = hy - 0.58 - drop;
    const h = Math.atan2(hy - y - 0.6, hx - x), r = Math.hypot(hx - x, hy - y - 0.6);
    sim.setState({ ...Sim.restState(x, y), h, r, cx: Math.cos(h) * r, cy: Math.sin(h) * r - below });
    for (let t = 0; t < 120 * 5; t++) sim.step(0, 0);
    const was = headOf(sim.getState());
    let hops = 0, on = true;
    for (let t = 0; t < 120 * 40; t++) {
      sim.step(0, 0);
      if (on && !sim.headTouching()) hops++;
      on = sim.headTouching();
    }
    const now = headOf(sim.getState());
    expect(sim.pose().y, 'fell off').toBeGreaterThan(1);
    expect(Math.hypot(now[0] - was[0], now[1] - was[1]), 'crept along the shelf').toBeLessThan(0.05);
    expect(hops, 'let go of the shelf').toBeLessThan(3);
  });
});

it('never leaves the head inside a solid, however hard it is swung', () => {
  // A thin board, a thin shelf and a block, all within reach.
  const solids: Piece[] = [box('board', 1, 1.6, 0.16, 2.6), box('shelf', -1.1, 1.5, 1.2, 0.14), box('block', 0, 3.4, 1, 0.8)];
  const inside = ([x, y]: Vec2) => solids.find(({ pts }) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys); });
  let buried = 0, ticks = 0;
  const first: string[] = [];
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed), sim = new Sim({ pieces: [GROUND, ...solids], spawn: [0, 0.42] }), every = 3 + Math.floor(r() * 20);
    sim.setState({ ...Sim.restState(0, 0.42), h: 1.4, r: 0.4, cx: 0.07, cy: 0.39 });
    for (let t = 0; t < 1200; t++) {
      const a = r() * 6.28, d = t % every ? 0 : r() * 4;
      sim.step(Math.cos(a) * d, Math.sin(a) * d);
      ticks++;
      const hit = inside(headOf(sim.getState()));
      if (hit) { buried++; if (first.length < 3) first.push(`seed ${seed} tick ${t} in ${hit.id}`); }
    }
  }
  expect(buried, `ticks of ${ticks}: ${first.join(', ')}`).toBe(0);
});
