import { describe, expect, it, vi } from 'vitest';
import { World, type Helping } from '../src/client/art/world.ts';
import { LEVEL } from '../src/shared/level/index.ts';

/** Adds up every vertex, so any change in shape, colour or material shows whatever the order. */
function sum(helpings: Helping[]) {
  let triangles = 0, vertices = 0, places = 0, looks = 0;
  for (const h of helpings) for (const b of h.batches) {
    const p = b.arrays.position!.data;
    triangles += (b.index?.length ?? p.length / 3) / 3;
    vertices += p.length / 3;
    for (let i = 0; i < p.length; i++) places += Math.round(p[i]! * 1000);
    for (const name of ['aTint', 'aSurf']) for (const v of b.arrays[name]?.data ?? []) looks += v;
  }
  return { triangles, vertices, places, looks };
}

describe('building the mountain', () => {
  it('makes the same mountain wherever the climber starts, nearest stretch first', { timeout: 60_000 }, () => {
    const complaints = vi.spyOn(console, 'error');
    const low = [...new World(LEVEL, 'still').build(LEVEL.spawn[1])], high = [...new World(LEVEL, 'still').build(80)];
    expect(complaints).not.toHaveBeenCalled();
    expect(sum(high)).toEqual(sum(low));
    for (const [list, y] of [[low, LEVEL.spawn[1]], [high, 80]] as const) {
      const view = list.findIndex((h) => h.view);
      expect(list.filter((h) => h.view)).toHaveLength(1);
      expect(view).toBeLessThan(list.length / 2);
      const seen = list.slice(0, view + 1).flatMap((h) => h.batches), late = list.slice(view + 1).flatMap((h) => h.batches);
      expect(seen.length).toBeGreaterThan(20);
      // Nothing that arrives after the first picture reaches into it.
      for (const b of late) expect(Math.abs(b.center[1] - y)).toBeGreaterThan(5);
    }
  });
});
