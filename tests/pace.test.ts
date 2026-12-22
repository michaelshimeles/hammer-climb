import { describe, expect, it } from 'vitest';
import { Pace } from '../src/client/art/pace.ts';

/** Work per level at 1920x1080, where the first two levels draw the same. */
const COST = [2.4, 2.4, 2.2, 1.6, 1.3, 0.7];
const screen = (ms: number) => Math.max(1, Math.ceil(ms / 16.667 - 0.02)) * 16.667;

/** Plays for a while on a machine that needs `ms` for a frame. Returns every level and when it began. */
function play(ms: (level: number, t: number, frame: number) => number, seconds = 1800, start = 1) {
  const p = new Pace(COST.length, start, (l) => COST[l]!), log: [number, number][] = [[start, 0]];
  for (let t = 0, i = 0; t < seconds; i++) {
    // The game never reports more than a tenth of a second.
    const dt = Math.min(0.1, ms(p.level, t, i) / 1000);
    t += dt;
    if (p.frame(dt)) log.push([p.level, t]);
  }
  return { log, end: log.at(-1)![0], last: log.at(-1)![1] };
}

describe('automatic quality', () => {
  it('leaves a fast machine alone', () => {
    expect(play(() => 16.667).log).toHaveLength(1);
    expect(play(() => 6.9).log).toHaveLength(1);
  });

  it.each([6, 6.5, 7, 8, 10, 14])('settles where it runs smoothly when a million pixels take %d ms', (fill) => {
    const need = (l: number) => 3 + fill * COST[l]!, r = play((l) => screen(need(l)));
    expect(need(r.end)).toBeLessThan(17);
    expect(r.last).toBeLessThan(200);
    expect(r.log.length).toBeLessThan(9);
  });

  it('puts the picture back when drawing less does not help', () => {
    const r = play(() => 33.3);
    expect(r.end).toBe(1);
    expect(r.log[3]![0]).toBe(1);
    expect(r.log[3]![1]).toBeLessThan(10);
    expect(r.last).toBeLessThan(300);
  });

  it('ignores single long frames', () => {
    expect(play((_l, _t, i) => (i % 240 === 0 ? 400 : 16.7)).log).toHaveLength(1);
    expect(play((_l, _t, i) => (i % 30 === 0 ? 60 : 16.7)).log).toHaveLength(1);
  });

  it('forgets what it saw before a pause', () => {
    const p = new Pace(COST.length, 1, (l) => COST[l]!);
    for (let round = 0; round < 50; round++) {
      for (let i = 0; i < 60; i++) expect(p.frame(0.033)).toBe(false);
      for (let i = 0; i < 200; i++) expect(p.frame(0.0167)).toBe(false);
      p.pause();
    }
  });

  it('comes back up after a busy spell', () => {
    const r = play((l, t) => (t > 10 && t < 40 ? screen(4 + 9 * COST[l]!) : 16.7), 600);
    expect(r.log.length).toBeGreaterThan(1);
    expect(r.end).toBe(1);
  });
});
