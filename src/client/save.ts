import type { SimState } from '../shared/types.ts';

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

const read = <T>(k: string): T | null => {
  try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; }
};
const write = (k: string, v: unknown) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window or full disk */ }
};

const finite = (s: SimState) => [s.x, s.y, s.a, s.h, s.r, s.vx, s.vy, s.w, s.hw, s.rv, s.cx, s.cy].every(Number.isFinite);

export function loadSave(): Save | null {
  const s = read<Save>('hammer-climb.save');
  return s && s.v === SAVE_VERSION && s.state && finite(s.state) ? s : null;
}
export const storeSave = (s: Save) => write('hammer-climb.save', s);
export function clearSave() {
  try { localStorage.removeItem('hammer-climb.save'); } catch { /* nothing to clear */ }
}

export function loadSettings(): Settings {
  const d: Settings = {
    sensitivity: 1, master: 0.8, music: 0.6, voice: 1, sfx: 0.9, subtitles: true, quality: 'auto',
    name: '', color: Math.floor(Math.random() * 8), key: crypto.randomUUID?.() ?? String(Math.random()).slice(2), wins: 0,
  };
  const s = { ...d, ...read<Partial<Settings>>('hammer-climb.settings') };
  storeSettings(s);
  return s;
}
export const storeSettings = (s: Settings) => write('hammer-climb.settings', s);
