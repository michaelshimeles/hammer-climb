import type { Moment } from './audio.ts';
import type { SoundBank } from './bank.ts';
import { Composer, type Note, type Voice } from './composer.ts';
import { hertz } from './synth.ts';

const LEVEL: Record<Voice, number> = { piano: 0.62, low: 0.66, pluck: 0.7, box: 0.4, pad: 0.095 };

/** Plays what the composer writes, gets out of the narrator's way, and goes quiet on a long fall. */
export class Music {
  private readonly ctx: BaseAudioContext;
  private readonly bank: SoundBank;
  private readonly composer: Composer;
  /** Fades with the player's luck. */
  private readonly swell: GainNode;
  private readonly duck: GainNode;
  private readonly live = new Set<{ stop(t: number): void }>();
  private waiting: { t: number; n: Note }[] = [];
  private nextAt = 0;
  private section = '';
  private mode: 'play' | 'dropped' | 'ending' = 'play';
  /** Context time when music may creep back after a fall. */
  private backAt = 0;
  private ducked = false;
  private depth = 0;

  constructor(ctx: BaseAudioContext, bank: SoundBank, out: AudioNode, reverb: AudioNode, random: () => number = Math.random) {
    this.ctx = ctx;
    this.bank = bank;
    this.composer = new Composer(random);
    this.swell = ctx.createGain();
    this.swell.gain.value = 0;
    this.duck = ctx.createGain();
    this.swell.connect(this.duck).connect(out);
    const send = ctx.createGain();
    send.gain.value = 0.42;
    this.duck.connect(send).connect(reverb);
    this.nextAt = ctx.currentTime + 7;
    this.rise(9, 1);
  }

  private rise(seconds: number, to: number) {
    const g = this.swell.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, seconds / 3);
  }

  private note(n: Note, t: number) {
    if (n.voice === 'pad') return this.pad(n, t);
    const tone = this.bank.get(`${n.voice}-${n.midi}`);
    if (!tone) return;
    const { ctx } = this, src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    src.buffer = tone;
    // Quiet notes are duller as well as softer.
    f.type = 'lowpass';
    f.frequency.value = Math.min(9000, hertz(n.midi) * (2.2 + n.vel * 9));
    f.Q.value = 0.2;
    g.gain.value = LEVEL[n.voice] * n.vel;
    pan.pan.value = Math.max(-0.4, Math.min(0.4, (n.midi - 66) / 45));
    src.connect(f).connect(g).connect(pan).connect(this.swell);
    this.live.add(src);
    src.onended = () => { this.live.delete(src); pan.disconnect(); };
    src.start(t);
  }

  private pad(n: Note, t: number) {
    const { ctx } = this, g = ctx.createGain(), f = ctx.createBiquadFilter(), end = t + n.hold + 5, hz = hertz(n.midi);
    f.type = 'lowpass';
    f.Q.value = 0.4;
    f.frequency.setValueAtTime(hz * 1.6, t);
    f.frequency.linearRampToValueAtTime(hz * 3.4, t + n.hold * 0.6);
    f.frequency.linearRampToValueAtTime(hz * 1.5, end);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(LEVEL.pad * n.vel, t + Math.min(4.5, n.hold * 0.45));
    g.gain.setTargetAtTime(0, t + n.hold * 0.8, 1.5);
    f.connect(g).connect(this.swell);
    [-5, 4].forEach((cents, i) => {
      const o = ctx.createOscillator();
      o.type = i ? 'triangle' : 'sawtooth';
      o.frequency.value = hz;
      o.detune.value = cents + (Math.random() - 0.5) * 3;
      o.connect(f);
      this.live.add(o);
      o.onended = () => { this.live.delete(o); o.disconnect(); if (i) g.disconnect(); };
      o.start(t);
      o.stop(end);
    });
  }

  /** Silences everything already scheduled. */
  private clear(t: number) {
    this.waiting = [];
    for (const s of this.live) { try { s.stop(t); } catch { /* it had already ended */ } }
  }

  duckFor(talking: boolean) {
    if (talking === this.ducked) return;
    this.ducked = talking;
    this.duck.gain.setTargetAtTime(talking ? 0.3 : 1, this.ctx.currentTime, talking ? 0.22 : 0.9);
  }

  /** The bell has rung: let it ring, then play the tune through properly. */
  finale() {
    const t = this.ctx.currentTime;
    this.mode = 'ending';
    this.clear(t + 0.3);
    this.rise(0.4, 0);
    this.swell.gain.setTargetAtTime(1.15, t + 6, 2);
    this.composer.restate();
    this.nextAt = t + 8;
  }

  /** A new climb has begun. */
  restart() {
    this.mode = 'play';
    this.composer.restate();
    this.clear(this.ctx.currentTime + 0.5);
    this.nextAt = this.ctx.currentTime + 12;
    this.rise(12, 1);
  }

  /** `metres` lost in a fall that has just ended. */
  landed(metres: number) {
    if (this.mode === 'ending' || metres < 6) return;
    this.drop();
    // The further the fall, the longer it leaves you alone.
    this.backAt = this.ctx.currentTime + Math.min(28, 6 + metres * 0.45);
  }

  private drop() {
    const t = this.ctx.currentTime;
    if (this.mode === 'play') {
      this.mode = 'dropped';
      this.rise(0.9, 0);
      this.clear(t + 1.6);
    }
    this.backAt = Math.max(this.backAt, t + 6);
  }

  update(m: Moment) {
    const t = this.ctx.currentTime;
    if (this.mode === 'play' && m.airborne && m.dropped > 7) { this.depth = m.dropped; this.drop(); }
    if (this.mode === 'dropped') {
      if (m.airborne && m.dropped > this.depth) { this.depth = m.dropped; this.backAt = Math.max(this.backAt, t + 6); }
      if (t < this.backAt) return;
      this.mode = 'play';
      this.depth = 0;
      this.nextAt = t + 1;
      this.rise(14, 1);
    }
    if (m.sectionId && m.sectionId !== this.section) {
      // Let the old stretch finish its thought, then start from the plain tune in the new key.
      if (this.section && this.mode === 'play') { this.composer.restate(); this.nextAt = Math.max(this.nextAt, t + 4); }
      this.section = m.sectionId;
    }
    if (t > this.nextAt - 1.2) {
      const p = this.composer.next(this.mode === 'ending' ? 'ending' : this.section || 'allotment'), from = Math.max(this.nextAt, t + 0.4);
      for (const n of p.notes) {
        if (n.voice !== 'pad') this.bank.want(`${n.voice}-${n.midi}`);
        this.waiting.push({ t: from + n.at, n });
      }
      this.nextAt = from + p.length;
    }
    while (this.waiting.length > 0 && this.waiting[0]!.t < t + 0.25) {
      const { t: at, n } = this.waiting.shift()!;
      this.note(n, Math.max(at, t + 0.01));
    }
  }
}
