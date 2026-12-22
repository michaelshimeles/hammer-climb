import type { SurfaceId } from '../../shared/types.ts';
import * as s from './synth.ts';

/** Tones are dark and soft, so half the usual sample rate is plenty and costs half as much to work out. */
const TONE_RATE = 24_000;

/**
 * Works out a sound from its name: "stone2", "pot0", "land1", "grunt0", "bell", "air",
 * "drag-wood", "play-cymbal-54", and the music notes "piano-62", "low-50", "pluck-62", "box-74".
 */
export function make(name: string, deviceRate: number): { data: Float32Array; rate: number } {
  const [kind, a, b] = name.split('-') as [string, string?, string?], tone = Number(a);
  const soft = (data: Float32Array) => ({ data, rate: TONE_RATE }), full = (data: Float32Array) => ({ data, rate: deviceRate });
  switch (kind) {
    case 'piano': return soft(s.piano(tone, TONE_RATE));
    case 'low': return soft(s.piano(tone, TONE_RATE, 0, 5.5));
    case 'pluck': return soft(s.pluck(tone, TONE_RATE));
    case 'box': return soft(s.box(tone, TONE_RATE));
    case 'play': return a === 'cymbal' ? full(s.instrument(a, Number(b), deviceRate)) : soft(s.instrument(a as s.Instrument, Number(b), TONE_RATE));
    case 'drag': return full(s.scrapeLoop(a as SurfaceId, deviceRate));
    case 'air': return full(s.air(1, deviceRate));
    case 'bell': return full(s.bell(deviceRate));
  }
  const n = Number(name.at(-1)), what = name.slice(0, -1);
  if (what === 'pot') return full(s.pot(n, deviceRate));
  if (what === 'land') return full(s.landing(n, deviceRate));
  if (what === 'grunt') return full(s.grunt(n, deviceRate));
  return full(s.hit(what as SurfaceId, n, deviceRate));
}
