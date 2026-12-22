import type { Rand } from './synth.ts';

export type Voice = 'piano' | 'pluck' | 'box' | 'pad' | 'low';
export interface Note { at: number; voice: Voice; midi: number; vel: number; /** Seconds held. Only pads use it. */ hold: number }
/** `length` includes the silence after the last note. */
export interface Phrase { notes: Note[]; length: number }

interface Style {
  /** MIDI number of the home note. */
  home: number;
  /** Seven semitone steps, so harmony can be built in thirds. */
  mode: readonly number[];
  /** Notes the tune may land on, as scale degrees. */
  tune: readonly number[];
  lead: Voice;
  answer: Voice;
  /** Octaves above home for the lead. */
  lift: number;
  /** Seconds per beat. */
  beat: number;
  /** Seconds of silence between phrases. */
  rest: readonly [number, number];
  /** 0..1: how often there is a chord underneath. */
  pad: number;
  /** Beats in a bar; three gives it a sway. */
  bar: number;
}

const IONIAN = [0, 2, 4, 5, 7, 9, 11], LYDIAN = [0, 2, 4, 6, 7, 9, 11], MIXO = [0, 2, 4, 5, 7, 9, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], AEOLIAN = [0, 2, 3, 5, 7, 8, 10];
const FIVE = [0, 1, 2, 4, 5], WIDE = [0, 1, 2, 4, 6];

/** The same small tune climbs the whole hill. The key, the instrument and the pace change around it. */
export const STYLES: Record<string, Style> = {
  allotment: { home: 50, mode: IONIAN, tune: FIVE, lead: 'piano', answer: 'piano', lift: 1, beat: 0.86, rest: [5, 12], pad: 0.15, bar: 4 },
  greenhouse: { home: 55, mode: LYDIAN, tune: WIDE, lead: 'pluck', answer: 'piano', lift: 1, beat: 0.74, rest: [5, 11], pad: 0.25, bar: 3 },
  flue: { home: 50, mode: DORIAN, tune: FIVE, lead: 'low', answer: 'pluck', lift: 0, beat: 1.15, rest: [7, 15], pad: 0.6, bar: 4 },
  rooftops: { home: 57, mode: MIXO, tune: FIVE, lead: 'pluck', answer: 'pluck', lift: 0, beat: 0.52, rest: [4, 11], pad: 0.12, bar: 3 },
  orchestra: { home: 50, mode: IONIAN, tune: FIVE, lead: 'pluck', answer: 'box', lift: 1, beat: 0.8, rest: [9, 18], pad: 0.7, bar: 3 },
  crane: { home: 52, mode: DORIAN, tune: WIDE, lead: 'piano', answer: 'pluck', lift: 1, beat: 0.95, rest: [6, 13], pad: 0.55, bar: 4 },
  clockwork: { home: 59, mode: AEOLIAN, tune: FIVE, lead: 'box', answer: 'pluck', lift: 0, beat: 0.6, rest: [5, 12], pad: 0.4, bar: 4 },
  falls: { home: 52, mode: LYDIAN, tune: WIDE, lead: 'box', answer: 'piano', lift: 1, beat: 1.25, rest: [8, 17], pad: 0.75, bar: 4 },
  belltower: { home: 50, mode: IONIAN, tune: FIVE, lead: 'piano', answer: 'box', lift: 1, beat: 1.05, rest: [5, 10], pad: 0.8, bar: 4 },
  ending: { home: 50, mode: IONIAN, tune: FIVE, lead: 'piano', answer: 'pluck', lift: 1, beat: 1.0, rest: [1.5, 4], pad: 1, bar: 4 },
};

interface Motif { steps: number[]; beats: number[] }
/** Up a third, up a little more, and never quite home. */
const THEME: Motif = { steps: [0, 2, 4, 3, 1], beats: [1, 0.5, 1.5, 1, 2] };
/** Where each chord likes to go next, as scale degrees. */
const MOVES: Record<number, number[]> = { 0: [3, 5, 4, 1, 3], 1: [4, 3, 4], 2: [5, 3], 3: [0, 4, 1, 0], 4: [5, 0, 3], 5: [3, 1, 4, 2] };

type Kind = 'tune' | 'chord' | 'reply' | 'bed' | 'hush' | 'walk';

/** Writes one short phrase at a time, then leaves a gap. Nothing it writes is played twice running. */
export class Composer {
  private readonly rnd: Rand;
  private motif: Motif = THEME;
  private chord = 0;
  private kinds: Kind[] = [];
  private readonly recent: string[] = [];
  private written = 0;
  /** The next phrase states the plain tune on the home chord. */
  private fresh = true;

  constructor(rnd: Rand) { this.rnd = rnd; }

  private pick<T>(xs: readonly T[]): T { return xs[Math.floor(this.rnd() * xs.length)]!; }
  private between(a: number, b: number) { return a + (b - a) * this.rnd(); }

  /** Goes back to the plain tune, for a new stretch or the ending. */
  restate() { this.motif = THEME; this.fresh = true; }

  next(section: string): Phrase {
    const s = STYLES[section] ?? STYLES.allotment!;
    for (let tries = 0; ; tries++) {
      const p = this.write(s, section === 'ending');
      const key = p.notes.filter((n) => n.voice !== 'pad').map((n) => n.midi).join(',');
      if (key && this.recent.includes(key) && tries < 12) { this.motif = this.vary(this.motif); continue; }
      if (key) { this.recent.push(key); if (this.recent.length > 16) this.recent.shift(); }
      return p;
    }
  }

  private kind(ending: boolean): Kind {
    const last = this.kinds.at(-1), before = this.kinds.at(-2);
    const bag: Kind[] = ending ? ['tune', 'tune', 'chord', 'reply'] : ['tune', 'tune', 'tune', 'chord', 'chord', 'reply', 'reply', 'walk', 'bed', 'hush'];
    // A new stretch always opens with the tune, so there is something to answer.
    const k = this.fresh ? 'tune' : this.pick(bag.filter((b) => !(b === last && b === before) && !(b === last && b !== 'tune') && !(b === 'reply' && last === 'hush')));
    this.kinds.push(k);
    if (this.kinds.length > 8) this.kinds.shift();
    return k;
  }

  /** One small change, so each version is a cousin of the last. */
  private vary(m: Motif): Motif {
    const steps = [...m.steps], beats = [...m.beats], i = Math.floor(this.rnd() * steps.length);
    switch (Math.floor(this.rnd() * 7)) {
      case 0: steps[i]! += this.rnd() < 0.5 ? 1 : -1; break;
      case 1: if (steps.length > 3) { steps.splice(i, 1); beats.splice(i, 1); } break;
      case 2: if (steps.length < 7) { steps.splice(i, 0, steps[i]! + this.pick([-1, 1, 2])); beats.splice(i, 0, 0.5); } break;
      case 3: { const j = (i + 1) % beats.length; [beats[i], beats[j]] = [beats[j]!, beats[i]!]; break; }
      case 4: beats[i] = this.pick([0.5, 1, 1.5, 2]); break;
      case 5: { const top = Math.max(...steps); for (let k = 0; k < steps.length; k++) steps[k] = top - steps[k]!; break; }
      default: return THEME;
    }
    const low = Math.min(...steps);
    return { steps: steps.map((x) => Math.min(9, x - Math.max(0, low))), beats };
  }

  private write(s: Style, ending: boolean): Phrase {
    const kind = this.kind(ending), fresh = this.fresh, notes: Note[] = [];
    this.fresh = false;
    this.written++;
    const pitch = (degree: number, octave = 0) => s.home + s.mode[((degree % 7) + 7) % 7]! + 12 * (Math.floor(degree / 7) + octave);
    /** Moves a tune step onto a note that suits the style. */
    const tune = (step: number) => { const n = s.tune.length, k = ((step % n) + n) % n; return s.tune[k]! + 7 * Math.floor(step / n); };
    const human = () => (this.rnd() - 0.5) * 0.035;
    let t = 0.05;

    if (kind !== 'reply') this.chord = fresh ? 0 : this.pick(MOVES[this.chord] ?? [0]);
    const root = this.chord, chordNotes = [root, root + 2, root + 4];

    if (kind === 'hush') return { notes, length: this.between(9, 22) };

    const bed = (level: number, hold: number, at = 0) => {
      // An open voicing: root low, third and ninth spread out above it.
      for (const [d, oct, v] of [[root, -1, 1], [root + 4, -1, 0.7], [root + 2, 0, 0.6], [root + 8, 0, 0.35]] as const) {
        notes.push({ at: at + this.rnd() * 0.5, voice: 'pad', midi: pitch(d, oct), vel: level * v * this.between(0.8, 1), hold });
      }
    };

    if (kind === 'tune') {
      if (!fresh && !(ending && this.written % 3 === 0)) this.motif = this.vary(this.motif);
      // Rubato: the line leans in, then slows as it ends.
      const m = this.motif, slow = this.between(0.94, 1.1), up = this.rnd() < 0.2 ? 1 : 0;
      m.steps.forEach((step, i) => {
        const last = i === m.steps.length - 1;
        notes.push({ at: t + human(), voice: s.lead, midi: pitch(tune(step), s.lift + (last ? 0 : up * (i > 1 ? 1 : 0))), vel: this.between(0.42, 0.66) * (last ? 0.8 : 1), hold: 0 });
        t += m.beats[i]! * s.beat * slow * (1 + (0.35 * i) / m.steps.length);
      });
      if (this.rnd() < 0.7) notes.push({ at: 0.05 + human(), voice: s.lead === 'box' ? 'pluck' : s.lead, midi: pitch(root, s.lift - 1), vel: 0.36, hold: 0 });
      if (this.rnd() < 0.4) notes.push({ at: Math.max(0.1, t - s.beat * 1.6) + human(), voice: s.lead === 'box' ? 'pluck' : s.lead, midi: pitch(root + 4, s.lift - 1), vel: 0.28, hold: 0 });
      if (this.rnd() < s.pad) bed(0.6, t + 3);
    } else if (kind === 'chord') {
      const order = this.rnd() < 0.7 ? chordNotes : [...chordNotes].reverse(), gap = this.between(0.09, 0.55) * s.beat;
      for (const [i, d] of [...order, root + (this.rnd() < 0.5 ? 8 : 7)].entries()) {
        notes.push({ at: t + human(), voice: s.lead, midi: pitch(d, s.lift - (i === 0 ? 1 : 0)), vel: this.between(0.3, 0.5), hold: 0 });
        t += gap * (1 + i * 0.25);
      }
      if (this.rnd() < s.pad) bed(0.6, t + 4);
    } else if (kind === 'reply') {
      const tail = this.motif.steps.slice(-this.pick([2, 3])), turn = this.pick([-1, 0, 1, 2]);
      for (const step of tail) {
        notes.push({ at: t + human(), voice: s.answer, midi: pitch(tune(step + turn), s.lift + (s.answer === 'box' ? 1 : 0)), vel: this.between(0.26, 0.44), hold: 0 });
        t += s.beat * this.pick([0.5, 1, 1.5]);
      }
    } else if (kind === 'walk') {
      // Uneven steps in the bar's own metre, thinning out as they go.
      const bars = this.pick([2, 3]);
      for (let b = 0; b < bars * s.bar; b++) {
        if (this.rnd() < 0.3 + (0.4 * b) / (bars * s.bar)) continue;
        notes.push({ at: t + b * s.beat + human(), voice: b % s.bar === 0 ? s.lead : s.answer, midi: pitch(b % s.bar === 0 ? root : this.pick(chordNotes) + (this.rnd() < 0.25 ? 7 : 0), s.lift - (b % s.bar === 0 ? 1 : 0)), vel: b % s.bar === 0 ? 0.42 : this.between(0.2, 0.36), hold: 0 });
      }
      t += bars * s.bar * s.beat;
    } else bed(0.9, this.between(9, 14));

    const end = Math.max(t, ...notes.map((n) => n.at + (n.voice === 'pad' ? n.hold * 0.8 : 0)));
    return { notes: notes.sort((a, b) => a.at - b.at), length: end + this.between(...s.rest) };
  }
}
