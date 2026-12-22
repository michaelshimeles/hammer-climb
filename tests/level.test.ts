import { describe, expect, it } from 'vitest';
import { JOINTS } from '../src/shared/level/joints.ts';
import { LEVEL } from '../src/shared/level/index.ts';
import type { Vec2 } from '../src/shared/types.ts';

const cross = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;

describe.each(LEVEL.sections.map((s, i) => [s.id, s, i] as const))('stretch %s', (_id, s, i) => {
  it('starts and ends on its joints', () => {
    const a = s.route[0]!, b = s.route.at(-1)!;
    expect([a.x, a.y]).toEqual(JOINTS[i]);
    expect([b.x, b.y]).toEqual(JOINTS[i + 1]);
    expect(b.rest).toBe(true);
  });
  it('has clean outlines', () => {
    for (const p of s.pieces) {
      let area = 0;
      const n = p.pts.length;
      expect(n, p.id).toBeGreaterThanOrEqual(3);
      for (let k = 0; k < n; k++) {
        const a = p.pts[k]!, b = p.pts[(k + 1) % n]!;
        area += a[0] * b[1] - b[0] * a[1];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${p.id} edge ${k}`).toBeGreaterThan(0.02);
        for (let m = k + 2; m < n; m++) if ((m + 1) % n !== k) expect(crosses(a, b, p.pts[m]!, p.pts[(m + 1) % n]!), `${p.id} self-crosses`).toBe(false);
      }
      expect(area, `${p.id} winding`).toBeGreaterThan(0);
    }
  });
  it('stays in its own height band', () => {
    for (const p of s.pieces) expect(Math.max(...p.pts.map((q) => q[1])), p.id).toBeLessThan(JOINTS[i + 1]![1] + 6);
  });
});

it('piece ids are unique', () => {
  const ids = LEVEL.pieces.map((p) => p.id);
  expect(new Set(ids).size).toBe(ids.length);
});
