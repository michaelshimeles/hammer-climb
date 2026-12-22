import type { NetStatus } from '../net/net.ts';

/** The parts of the interface that are plain arithmetic and wording. No DOM in here. */

/** Whole metres reached, so 99.9 never reads as 100. */
export const wholeMetres = (h: number) => Math.max(0, Math.floor(h + 0.02));
export const metres = (h: number) => `${wholeMetres(h)} m`;

/** 4325 becomes "1:12:05". For the running timer. */
export function clock(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`;
}

/** 4325 becomes "1 h 12 min". For menus. */
export function spell(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  return m ? `${m} min` : `${t} s`;
}

export const SENS_MIN = 0.2, SENS_MAX = 4, SENS_TRACKPAD = 1.8;
/** The slider runs 0 to 100 on a log scale, so each step feels like the same change. */
export const sensToSlider = (s: number) => (100 * Math.log(Math.min(SENS_MAX, Math.max(SENS_MIN, s)) / SENS_MIN)) / Math.log(SENS_MAX / SENS_MIN);
export const sliderToSens = (v: number) => Math.round(SENS_MIN * (SENS_MAX / SENS_MIN) ** (Math.min(100, Math.max(0, v)) / 100) * 20) / 20;

/** Largest gap between neighbours in a list sorted tallest first. */
export function widestGap(heights: readonly number[]): { upper: number; lower: number; metres: number } | null {
  let at = -1, most = 0;
  for (let i = 1; i < heights.length; i++) {
    const d = heights[i - 1]! - heights[i]!;
    if (d > most) { most = d; at = i; }
  }
  return at < 0 ? null : { upper: at - 1, lower: at, metres: most };
}

/**
 * Nudges labels apart so none overlap, keeping their order and staying between
 * `lo` and `hi`. `at` is sorted small to large. If they cannot all fit they are spaced evenly.
 */
export function spread(at: readonly number[], gap: number, lo: number, hi: number): number[] {
  const n = at.length;
  if (n > 1 && gap * (n - 1) > hi - lo) return at.map((_, i) => lo + ((hi - lo) * i) / (n - 1));
  const out = at.map((v) => Math.min(hi, Math.max(lo, v)));
  for (let i = 1; i < n; i++) out[i] = Math.max(out[i]!, out[i - 1]! + gap);
  if (n && out[n - 1]! > hi) out[n - 1] = hi;
  for (let i = n - 2; i >= 0; i--) out[i] = Math.min(out[i]!, out[i + 1]! - gap);
  return out;
}

/** Accepts a room code from a link, or null if it cannot be one. */
export const roomCode = (raw: string | null) => (raw && /^[a-z0-9-]{3,32}$/i.test(raw) ? raw : null);
export const roomLink = (origin: string, path: string, code: string) => `${origin}${path}?room=${encodeURIComponent(code)}`;

export interface RoomWords { title: string; detail: string; tone: 'calm' | 'busy' | 'bad' }

/** What the friends panel says about the connection. `waited` is seconds since it last worked. */
export function roomWords(s: { status: NetStatus; onLine: boolean; friends: number; waited: number; ended?: string }): RoomWords {
  const safe = 'Your own climb is saved here and keeps going.';
  if (s.status === 'solo' && s.ended === 'replaced') return { title: 'Climbing alone', detail: `You opened this room in another tab, so this one let go of it. ${safe}`, tone: 'bad' };
  if (s.status === 'solo' && s.ended === 'bad-room') return { title: 'That link does not work', detail: `Ask your friend to send it again, or make a room of your own. ${safe}`, tone: 'bad' };
  if (s.status === 'solo') return { title: 'Climbing alone', detail: 'Make a room and send the link to anyone you like.', tone: 'calm' };
  if (s.status === 'full') return { title: 'That room is full', detail: `There is no space left on this mountain. Make a new room instead. ${safe}`, tone: 'bad' };
  if (s.status !== 'online' && !s.onLine) return { title: 'You are offline', detail: `Your friends come back when your internet does. ${safe}`, tone: 'bad' };
  if (s.status !== 'online' && s.waited > 8) return { title: 'The room is not answering', detail: `Still trying. ${safe}`, tone: 'bad' };
  if (s.status === 'connecting') return { title: 'Opening the room', detail: 'This takes a second.', tone: 'busy' };
  if (s.status === 'reconnecting') return { title: 'Lost the room, trying again', detail: safe, tone: 'busy' };
  if (!s.friends) return { title: 'The room is open', detail: 'Nobody else is here yet. Start climbing, they will turn up beside you.', tone: 'calm' };
  return { title: s.friends === 1 ? 'You and one friend' : `You and ${s.friends} friends`, detail: 'Everyone climbs the same mountain and nobody can knock you off it.', tone: 'calm' };
}

export function shareText(title: string, r: { time: number; fallen: number; biggestFall: number }, url: string): string {
  const falls = r.fallen < 1 ? 'I never fell.' : `I fell ${metres(r.fallen)} on the way, ${metres(r.biggestFall)} of it in one go.`;
  return `I rang the bell in ${title} after ${spell(r.time)}. ${falls}\n${url}`;
}

/** Browsers refuse to hold the mouse again for a moment after Escape lets it go. */
export const RELOCK_MS = 1300;
export const relockWait = (now: number, releasedAt: number) => Math.max(0, Math.min(RELOCK_MS, releasedAt + RELOCK_MS - now));

/** Adds up time spent really moving. Pauses between movements do not count. */
export class MoveMeter {
  seconds = 0;
  private last = -Infinity;
  /** Call on every movement. Returns true once `enough` seconds have been spent moving. */
  move(now: number, enough: number): boolean {
    const gap = (now - this.last) / 1000;
    this.last = now;
    if (gap < 0.2) this.seconds += gap;
    return this.seconds >= enough;
  }
}
