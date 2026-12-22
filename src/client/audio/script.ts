import LINE_DATA from './lines.json';
import VOICE_DATA from './voice.json';

export type Group =
  | 'opening' | 'returning' | 'again' | 'arrive' | 'progress' | 'small' | 'medium' | 'large'
  | 'start' | 'repeat' | 'idle' | 'slide' | 'ending';

export interface Line {
  id: string;
  group: Group;
  /** Spoken text. "/" is a short pause and "//" a long one; neither is shown. */
  text: string;
  section?: string;
  /** Best height this thought makes sense at. */
  min?: number;
  max?: number;
  /** Only for a fall that went past this height. */
  passes?: number;
  /** Speaks the exact distance first: "Fourteen metres." */
  count?: boolean;
  /** Refers back to this line, so it has to have been heard. */
  after?: string;
  /** Only from the nth time onwards. */
  nth?: number;
}

export interface Cue { at: number; text: string }
/** One audio file with its subtitles. */
export interface Clip { id: string; length: number; cues: Cue[] }

export const LINES = LINE_DATA as Line[];
/** Written by tools/voice/render.py: length `d` and the start of each sentence group `c`, in seconds. */
const VOICE = VOICE_DATA as Record<string, { d: number; c: number[]; v: string }>;

/** Spoken distances exist for this range of whole metres. */
export const COUNT_MIN = 8;
export const COUNT_MAX = 115;

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function numberWords(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]}` : '');
  return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${numberWords(n % 100)}` : ''}`;
}

const MAX_CHARS = 84;
/** Splits text into pieces short enough to read at a glance, at punctuation where it can. */
export function chunk(text: string, max = MAX_CHARS): string[] {
  if (text.length <= max) return [text];
  let best = -1, score = -Infinity;
  for (let i = 12; i < text.length - 12; i++) {
    if (text[i] !== ' ') continue;
    const end = /[.?!]/.test(text[i - 1]!) ? 60 : /[,;]/.test(text[i - 1]!) ? 34 : 0;
    const s = end - Math.abs(i - text.length / 2);
    if (s > score) { score = s; best = i; }
  }
  if (best < 0) return [text];
  return [...chunk(text.slice(0, best), max), ...chunk(text.slice(best + 1), max)];
}

/** Rough speaking time, for a line that has no recording yet. */
const guess = (text: string) => text.split(' ').length / 2.5;

function clip(id: string, text: string): Clip {
  const parts = text.split(/\s*\/\/?\s*/), v = VOICE[id];
  const starts = v && v.c.length === parts.length ? v.c : parts.map((_, i) => parts.slice(0, i).reduce((a, p) => a + guess(p) + 0.5, 0));
  const length = v?.d ?? starts.at(-1)! + guess(parts.at(-1)!);
  const cues = parts.flatMap((p, i) => {
    const from = starts[i]!, span = (starts[i + 1] ?? length) - from;
    let done = 0;
    return chunk(p).map((c) => {
      const at = from + (span * done) / p.length;
      done += c.length + 1;
      return { at, text: c };
    });
  });
  return { id, length, cues };
}

export const lineClip = (l: Line): Clip => clip(l.id, l.text);
export function countClip(metres: number): Clip {
  const w = numberWords(metres);
  return clip(`m${metres}`, `${w[0]!.toUpperCase()}${w.slice(1)} metres.`);
}
