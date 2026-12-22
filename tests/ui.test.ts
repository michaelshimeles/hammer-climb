import { describe, expect, it } from 'vitest';
import type { NetStatus } from '../src/client/net/net.ts';
import * as f from '../src/client/ui/format.ts';

describe('numbers in words', () => {
  it('never rounds a height up', () => {
    expect(f.metres(99.9)).toBe('99 m');
    expect(f.metres(100)).toBe('100 m');
    expect(f.metres(-3)).toBe('0 m');
  });
  it('formats time for the timer and for menus', () => {
    expect([0, 45, 725, 4325, 36000].map(f.clock)).toEqual(['0:00', '0:45', '12:05', '1:12:05', '10:00:00']);
    expect([0, 45, 725, 4325, 7200].map(f.spell)).toEqual(['0 s', '45 s', '12 min', '1 h 12 min', '2 h']);
  });
});

describe('sensitivity slider', () => {
  it('covers the range and survives a round trip', () => {
    expect(f.sliderToSens(0)).toBe(0.2);
    expect(f.sliderToSens(100)).toBe(4);
    for (const v of [0.2, 0.5, 1, f.SENS_TRACKPAD, 4]) expect(f.sliderToSens(f.sensToSlider(v))).toBeCloseTo(v, 2);
  });
  it('clamps values from an odd save', () => {
    expect(f.sensToSlider(0)).toBe(0);
    expect(f.sensToSlider(99)).toBe(100);
  });
});

describe('friends strip', () => {
  it('finds the widest gap between neighbours', () => {
    expect(f.widestGap([80, 70, 20, 5])).toEqual({ upper: 1, lower: 2, metres: 50 });
    expect(f.widestGap([12])).toBeNull();
    expect(f.widestGap([12, 12])).toBeNull();
    expect(f.widestGap([])).toBeNull();
  });
  it('leaves labels alone when they already fit', () => {
    expect(f.spread([10, 60, 200], 20, 0, 300)).toEqual([10, 60, 200]);
  });
  it('separates crowded labels in order and inside the strip', () => {
    for (const at of [[290, 291, 292, 293], [0, 0, 0, 0], [140, 141, 150, 299], [5]]) {
      const out = f.spread(at, 20, 0, 300);
      out.forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(300);
        if (i) expect(v - out[i - 1]!).toBeGreaterThanOrEqual(20);
      });
    }
  });
  it('spaces labels evenly when there are too many', () => {
    expect(f.spread([1, 2, 3], 200, 0, 300)).toEqual([0, 150, 300]);
  });
});

describe('rooms', () => {
  it('accepts only plausible codes from a link', () => {
    expect(f.roomCode('abc234')).toBe('abc234');
    for (const bad of [null, '', 'a', '<img src=x>', 'a b c d', 'x'.repeat(40)]) expect(f.roomCode(bad)).toBeNull();
    expect(f.roomLink('https://x.test', '/', 'abc234')).toBe('https://x.test/?room=abc234');
  });
  it('says the climb is safe in every state that looks like trouble', () => {
    const say = (status: NetStatus, onLine = true, waited = 0, friends = 0) => f.roomWords({ status, onLine, waited, friends });
    for (const w of [say('reconnecting'), say('full'), say('reconnecting', false), say('connecting', true, 20)]) expect(w.detail).toContain('Your own climb is saved');
    expect(say('reconnecting', false).title).toBe('You are offline');
    expect(say('connecting').tone).toBe('busy');
    expect(say('online', true, 0, 1).title).toBe('You and one friend');
    expect(say('online', false).tone).toBe('calm');
    expect(f.roomWords({ status: 'solo', onLine: true, friends: 0, waited: 0, ended: 'replaced' }).detail).toContain('another tab');
    expect(f.roomWords({ status: 'solo', onLine: true, friends: 0, waited: 0, ended: 'bad-room' }).title).toContain('does not work');
  });
});

it('share text names the game from its argument and handles a clean climb', () => {
  expect(f.shareText('Some Game', { time: 4325, fallen: 212.4, biggestFall: 61.9 }, 'https://x.test/')).toBe('I rang the bell in Some Game after 1 h 12 min. I fell 212 m on the way, 61 m of it in one go.\nhttps://x.test/');
  expect(f.shareText('Some Game', { time: 60, fallen: 0, biggestFall: 0 }, 'u')).toContain('I never fell.');
});

it('waits out the browser before holding the mouse again', () => {
  expect(f.relockWait(1000, 1000)).toBe(f.RELOCK_MS);
  expect(f.relockWait(1500, 1000)).toBe(f.RELOCK_MS - 500);
  expect(f.relockWait(9000, 1000)).toBe(0);
  expect(f.relockWait(5, -Infinity)).toBe(0);
});

it('counts only time spent moving', () => {
  const m = new f.MoveMeter();
  let done = false;
  for (let t = 0; t <= 2000; t += 50) done = m.move(t, 3);
  expect(done).toBe(false);
  m.move(60_000, 3);
  expect(m.seconds).toBeCloseTo(2, 5);
  for (let t = 60_050; t <= 61_100; t += 50) done = m.move(t, 3);
  expect(done).toBe(true);
});

it('uses no em dashes in anything it says', () => {
  const states: NetStatus[] = ['solo', 'connecting', 'online', 'reconnecting', 'full'];
  const all = states.flatMap((status) => [true, false].flatMap((onLine) => [0, 3].map((n) => JSON.stringify(f.roomWords({ status, onLine, friends: n, waited: n * 9 })))));
  expect(all.join('')).not.toMatch(/\u2014/);
});
