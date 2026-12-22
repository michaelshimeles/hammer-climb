import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_VERSION, freeSpot, loadSave, loadSettings, storeSave, storeSettings, type Save } from '../src/client/save.ts';
import { LEVEL } from '../src/shared/level/index.ts';
import { box } from '../src/shared/level/shapes.ts';
import { Sim } from '../src/shared/sim.ts';

const SAVE = 'hammer-climb.save', SETTINGS = 'hammer-climb.settings';
let disk: Map<string, string>;
beforeEach(() => {
  disk = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } });
});
afterEach(() => vi.unstubAllGlobals());

/** A climber in mid-air, moving, with every number untidy. */
function midFall(): Save {
  const sim = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
  sim.setState({ ...Sim.restState(-6, 60), vx: 1.1 });
  for (let i = 0; i < 90; i++) sim.step(0.013, -0.007);
  return { v: SAVE_VERSION, state: sim.getState(), time: 12.3, best: 61.234567, fallen: 3.21, biggestFall: 3.21, finished: false, seenLines: ['section:flue'], perch: 59.58, tab: 'abc' };
}

describe('saved climb', () => {
  it('comes back exactly, speed included', () => {
    const s = midFall();
    expect(s.state.vy).toBeLessThan(-5);
    expect(storeSave(s)).toBe(true);
    expect(loadSave()).toEqual(s);
  });

  it('is ignored when it cannot be played', () => {
    const s = midFall();
    for (const bad of ['', '{"v":1,"sta', 'null', '5', '[]', '{}', JSON.stringify({ ...s, v: 0 }), JSON.stringify({ ...s, state: null }), JSON.stringify({ ...s, state: { ...s.state, y: null } }), JSON.stringify({ ...s, state: { ...s.state, x: 1e9 } })]) {
      disk.set(SAVE, bad);
      expect([bad.slice(0, 20), loadSave()]).toEqual([bad.slice(0, 20), null]);
    }
  });

  it('keeps the height when only the small print is damaged', () => {
    const s = midFall();
    disk.set(SAVE, JSON.stringify({ ...s, state: { ...s.state, vx: 1e200, hw: 'fast' }, time: 'long', best: null, seenLines: 5, perch: undefined, tab: 7, finished: 'no' }));
    const back = loadSave()!;
    expect([back.state.x, back.state.y, back.state.vx, back.state.hw]).toEqual([s.state.x, s.state.y, 0, 0]);
    expect(back).toMatchObject({ time: 0, best: 0, seenLines: [], perch: 0, tab: '', finished: false });
  });

  it('says so when the browser will not store it', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
    expect(storeSave(midFall())).toBe(false);
    vi.stubGlobal('localStorage', undefined);
    expect([storeSave(midFall()), loadSave(), loadSettings().sensitivity]).toEqual([false, null, 1]);
  });
});

describe('a save from an older mountain', () => {
  it('moves out of solid rock to a resting place that is not higher', () => {
    const wall = LEVEL.pieces.find((p) => p.id === 'quarry-5')!, xs = wall.pts.map((p) => p[0]), low = Math.min(...wall.pts.map((p) => p[1]));
    const stuck = Sim.restState((Math.min(...xs) + Math.max(...xs)) / 2, low + 2), out = freeSpot(stuck, LEVEL);
    expect(out.y).toBeLessThanOrEqual(stuck.y + 0.5);
    expect(LEVEL.route.some((w) => w.rest && w.x === out.x && w.y === out.y)).toBe(true);
  });
  it('never puts the steel into a wall at the resting place it picks', () => {
    // A pot buried far above, one rest to go to, and a new wall where the steel would land.
    const [x, y] = LEVEL.spawn, rest = Sim.restState(x, y), hx = x + Math.cos(rest.h) * rest.r, hy = y + 0.6 + Math.sin(rest.h) * rest.r;
    const wall = box('wall', hx + 0.2, hy, 0.6, 2), rock = box('rock', 0, 500, 9, 9);
    const s = freeSpot(Sim.restState(0, 500), { ...LEVEL, route: [], pieces: [...LEVEL.pieces, wall, rock] });
    expect([s.x, s.y]).toEqual([x, y]);
    expect(x + Math.cos(s.h) * s.r).toBeLessThan(hx - 0.1);
  });
  it('never touches a state the physics made', () => {
    const sim = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
    for (const w of LEVEL.route.filter((r) => r.rest)) {
      sim.setState(Sim.restState(w.x, w.y));
      // Settle first, because a climber placed by hand can start with the steel in a wall.
      for (let i = 0; i < 60; i++) sim.step(0, 0);
      if (freeSpot(sim.getState(), LEVEL).r !== sim.getState().r) continue;
      for (let i = 0; i < 240; i++) {
        const [cx, cy] = sim.cursor(), a = 0.6 - i * 0.06;
        sim.step(Math.cos(a) * 1.5 - cx, Math.sin(a) * 1.5 - cy);
        const s = sim.getState();
        if (i % 6 === 0) expect(freeSpot(s, LEVEL), `near ${w.x}, ${w.y}`).toBe(s);
      }
    }
  });
});

describe('settings', () => {
  it('replaces anything the game or the server could not use', () => {
    disk.set(SETTINGS, JSON.stringify({ sensitivity: null, master: 'loud', music: 0.25, quality: 7, name: 5, color: 'red', key: 'x', wins: -3 }));
    const s = loadSettings();
    expect(s).toMatchObject({ sensitivity: 1, master: 0.8, music: 0.25, quality: 'auto', name: '', wins: 0, subtitles: true });
    expect(s.key).toMatch(/^[\x21-\x7e]{8,100}$/);
    expect(Number.isInteger(s.color)).toBe(true);
    expect(loadSettings()).toEqual(s);
  });
  it('never loses a win counted in another tab', () => {
    const old = loadSettings(), other = loadSettings();
    other.wins++;
    storeSettings(other);
    old.master = 0.1;
    storeSettings(old);
    expect(loadSettings()).toMatchObject({ wins: 1, master: 0.1 });
  });
});
