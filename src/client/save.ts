import { FEEL } from '../shared/config.ts';
import { Sim } from '../shared/sim.ts';
import type { Level, SimState } from '../shared/types.ts';

/** Bump when the mountain changes so much that old positions would be inside rock. */
export const SAVE_VERSION = 1;

export interface Save {
  v: number;
  state: SimState;
  /** Seconds played in this climb. */
  time: number;
  best: number;
  /** Total metres lost to falls in this climb. */
  fallen: number;
  biggestFall: number;
  finished: boolean;
  seenLines: string[];
  /** Height the current fall is measured from, so a reload halfway down still counts the whole fall. */
  perch: number;
  /** The tab that played this climb last. Only that tab may write it. */
  tab: string;
}

export interface Settings {
  sensitivity: number;
  master: number;
  music: number;
  voice: number;
  sfx: number;
  subtitles: boolean;
  quality: 'auto' | 'high' | 'low';
  name: string;
  color: number;
  /** Private token that lets the server give a rejoining player their seat back. */
  key: string;
  wins: number;
}

const SAVE_KEY = 'hammer-climb.save', SETTINGS_KEY = 'hammer-climb.settings';

const read = (k: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(k) ?? 'null');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch { return {}; }
};
/** False if the browser would not keep it: storage blocked or full. */
const write = (k: string, v: unknown) => {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
};

/** `v` if it is a number from `lo` to `hi`, otherwise `d`. Stored data can be damaged or edited. */
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

/** A physics state that can be played, or null. The limits are far wider than the mountain. */
function cleanState(v: unknown): SimState | null {
  const s = (v ?? {}) as Partial<Record<keyof SimState, unknown>>;
  const x = num(s.x, -200, 200, NaN), y = num(s.y, -50, 300, NaN), a = num(s.a, -100, 100, NaN), h = num(s.h, -4, 4, NaN), r = num(s.r, 0, 3, NaN);
  if (!Number.isFinite(x + y + a + h + r)) return null;
  const speed = (k: 'vx' | 'vy' | 'w' | 'hw' | 'rv') => num(s[k], -500, 500, 0);
  return { x, y, a, h, r, vx: speed('vx'), vy: speed('vy'), w: speed('w'), hw: speed('hw'), rv: speed('rv'), cx: num(s.cx, -3, 3, Math.cos(h) * r), cy: num(s.cy, -3, 3, Math.sin(h) * r), tick: num(s.tick, 0, 1e12, 0) };
}

export function loadSave(): Save | null {
  const s = read(SAVE_KEY), state = cleanState(s.state);
  if (s.v !== SAVE_VERSION || !state) return null;
  const metres = (v: unknown) => num(v, 0, 1e7, 0);
  return {
    v: SAVE_VERSION, state, time: num(s.time, 0, 1e9, 0), best: num(s.best, 0, 300, 0), fallen: metres(s.fallen), biggestFall: num(s.biggestFall, 0, 300, 0),
    finished: s.finished === true, seenLines: Array.isArray(s.seenLines) ? s.seenLines.filter((l) => typeof l === 'string') : [],
    perch: num(s.perch, 0, 300, 0), tab: typeof s.tab === 'string' ? s.tab : '',
  };
}
export const storeSave = (s: Save) => write(SAVE_KEY, s);
export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to clear */ }
}

/**
 * If the mountain has changed since the save and the pot would now sit inside something solid, moves it to the
 * highest resting place that is not above it. Solids are hollow to the physics, so it could never get out.
 */
export function freeSpot(s: SimState, level: Level): SimState {
  const solid = (x: number, y: number) => level.pieces.some(({ pts }) => {
    let odd = false;
    pts.forEach((a, i) => { const b = pts.at(i - 1)!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; });
    return odd;
  });
  // Steel caught in a wall is pulled back to the shoulder. The pot stays where it is.
  const tuck = (c: SimState) => {
    const at = (r: number) => solid(c.x - Math.sin(c.a) * FEEL.shoulderY + Math.cos(c.h) * r, c.y + Math.cos(c.a) * FEEL.shoulderY + Math.sin(c.h) * r);
    return at(c.r) && !at(FEEL.reachMin) ? { ...c, r: FEEL.reachMin, rv: 0, cx: Math.cos(c.h) * FEEL.reachMin, cy: Math.sin(c.h) * FEEL.reachMin } : c;
  };
  if (!solid(s.x, s.y)) return tuck(s);
  const below = level.route.filter((w) => w.rest && w.y <= s.y + 0.5).reduce((a, w) => (w.y > a[1] ? [w.x, w.y] as const : a), level.spawn);
  return tuck(Sim.restState(below[0], below[1]));
}

const newKey = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export function loadSettings(): Settings {
  const s = read(SETTINGS_KEY), level = (v: unknown, d: number) => num(v, 0, 1, d);
  const out: Settings = {
    sensitivity: num(s.sensitivity, 0.05, 10, 1), master: level(s.master, 0.8), music: level(s.music, 0.6), voice: level(s.voice, 1), sfx: level(s.sfx, 0.9),
    subtitles: s.subtitles !== false, quality: s.quality === 'high' || s.quality === 'low' ? s.quality : 'auto',
    name: typeof s.name === 'string' ? s.name.slice(0, 32) : '', color: Math.floor(num(s.color, 0, 31, Math.random() * 8)),
    // The server refuses anything else.
    key: typeof s.key === 'string' && /^[\x21-\x7e]{8,100}$/.test(s.key) ? s.key : newKey(), wins: Math.floor(num(s.wins, 0, 1e6, 0)),
  };
  write(SETTINGS_KEY, out);
  return out;
}
export function storeSettings(s: Settings) {
  // Another tab may have reached the top since this one read the count.
  s.wins = Math.max(s.wins, Math.floor(num(read(SETTINGS_KEY).wins, 0, 1e6, 0)));
  write(SETTINGS_KEY, s);
}
