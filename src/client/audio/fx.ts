import type { SimEvent, SurfaceId } from '../../shared/types.ts';
import type { Moment } from './audio.ts';
import type { SoundBank } from './bank.ts';
import { HitGate, force } from './gate.ts';
import { instrumentOf, type Instrument } from './synth.ts';

const SURFACES: SurfaceId[] = ['stone', 'wood', 'brick', 'metal', 'glass', 'fabric', 'ice'];
const VARIANTS = 4;
const MAX_VOICES = 18;
/** How loud each surface is when struck as hard as the arms allow. */
const LOUD: Record<SurfaceId, number> = { stone: 0.5, brick: 0.48, wood: 0.52, metal: 0.36, glass: 0.34, ice: 0.44, fabric: 0.5 };
const DRAG: Record<SurfaceId, number> = { stone: 0.3, brick: 0.3, wood: 0.24, metal: 0.16, glass: 0.12, ice: 0.18, fabric: 0.26 };
/** How much of each stretch's sound comes back off the walls. */
const ECHO: Record<string, number> = { allotment: 0.05, greenhouse: 0.16, flue: 0.42, rooftops: 0.07, orchestra: 0.2, crane: 0.12, clockwork: 0.28, falls: 0.34, belltower: 0.26 };
/** Pentatonic, so any two instruments struck together still agree. */
const TUNES = [0, 2, 4, 7, 9, 12, 14, 16];
/** Each instrument is worked out at two pitches and bent to the others. */
const BASES = [53, 62];
const INSTRUMENTS: Instrument[] = ['piano', 'strings', 'drum', 'brass', 'bars', 'pipe', 'cymbal'];

interface Play {
  gain: number;
  rate?: number;
  cutoff?: number;
  pan?: number;
  /** Reverb level of its own, instead of the stretch's. */
  echo?: number;
  /** Seconds from now. */
  at?: number;
}

/** Hits, scrapes, landings, wind and the bell. */
export class Effects {
  private readonly ctx: BaseAudioContext;
  private readonly out: AudioNode;
  private readonly reverb: AudioNode;
  /** Send to the reverb, set by the stretch. */
  private readonly room: GainNode;
  private readonly bank: SoundBank;
  private readonly voices = new Set<AudioScheduledSourceNode>();
  private readonly lastVariant = new Map<string, number>();
  private readonly gates = { head: new HitGate(), pot: new HitGate(3, 5, 0.18), piece: new Map<string, number>() };
  private drag: { surface: SurfaceId; src: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode } | null = null;
  private dragLevel = 0;
  private dragSeen = -Infinity;
  private wind: { low: BiquadFilterNode; lowGain: GainNode; high: BiquadFilterNode; highGain: GainNode; rush: BiquadFilterNode; rushGain: GainNode; hoot: GainNode } | null = null;
  private gust = 0.5;
  private gustTo = 0.5;
  private gustLeft = 0;
  private centre = 0;
  private lastHeight = 0;
  private sink = 0;
  private lastGrunt = -Infinity;
  private lastBell = -Infinity;
  private section = '';
  private calm = 1;
  /** The wind drops once the bell has rung. */
  private rung = false;

  constructor(ctx: BaseAudioContext, bank: SoundBank, out: AudioNode, reverb: AudioNode) {
    this.ctx = ctx;
    this.bank = bank;
    this.out = out;
    this.reverb = reverb;
    this.room = ctx.createGain();
    this.room.gain.value = 0.08;
    this.room.connect(reverb);
    bank.want('air');
    for (let v = 0; v < VARIANTS; v++) {
      for (const s of SURFACES) bank.want(`${s}${v}`);
      bank.want(`pot${v}`);
    }
    for (let v = 0; v < 3; v++) { bank.want(`land${v}`); bank.want(`grunt${v}`); }
    for (const s of SURFACES) bank.want(`drag-${s}`);
    for (const i of INSTRUMENTS) for (const b of BASES) bank.want(`play-${i}-${b}`);
    bank.want('bell');
  }

  /** Picks a variant that was not the last one heard. */
  private variant(kind: string, count: number): string {
    const last = this.lastVariant.get(kind) ?? -1;
    let v = Math.floor(Math.random() * (last < 0 ? count : count - 1));
    if (last >= 0 && v >= last) v++;
    this.lastVariant.set(kind, v);
    return `${kind}${v}`;
  }

  private play(name: string, p: Play) {
    const buffer = this.bank.get(name, name === 'bell');
    if (!buffer || (this.voices.size >= MAX_VOICES && name !== 'bell')) return;
    const { ctx } = this, src = ctx.createBufferSource(), g = ctx.createGain(), at = ctx.currentTime + (p.at ?? 0);
    src.buffer = buffer;
    src.playbackRate.value = p.rate ?? 1;
    g.gain.value = p.gain;
    let node: AudioNode = src;
    if (p.cutoff && p.cutoff < 16_000) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.3;
      f.frequency.value = p.cutoff;
      node = node.connect(f);
    }
    node.connect(g);
    let end: AudioNode = g;
    if (p.pan) {
      const s = ctx.createStereoPanner();
      s.pan.value = p.pan;
      end = g.connect(s);
    }
    end.connect(this.out);
    if (p.echo) { const e = ctx.createGain(); e.gain.value = p.echo; end.connect(e).connect(this.reverb); }
    else end.connect(this.room);
    this.voices.add(src);
    src.onended = () => { this.voices.delete(src); end.disconnect(); };
    src.start(at);
  }

  private pan(x: number) {
    this.centre += (x - this.centre) * 0.25;
    return Math.max(-0.45, Math.min(0.45, (x - this.centre) / 4));
  }

  sim(e: SimEvent) {
    if (e.type === 'bell') return this.bell(e.speed);
    if (e.type === 'scrape') return this.scrape(e.speed, e.surface);
    const t = this.ctx.currentTime, wobble = () => 0.93 + Math.random() * 0.14, pan = this.pan(e.x);
    // The bell speaks for itself.
    if (e.pieceId === 'bell' && e.part === 'head' && e.speed > 1) return;
    // The playground slide is slippery like ice but it is made of tin.
    const surface = /slide/.test(e.pieceId) ? 'metal' : e.surface;
    if (e.part === 'head') {
      const s = force(e.speed, 0.35, 12);
      if (s <= 0 || !this.gates.head.allow(t, s)) return;
      const played = this.section === 'orchestra' && this.strike(e.pieceId, s, pan);
      this.play(this.variant(surface, VARIANTS), {
        gain: LOUD[surface] * (0.07 + 0.93 * s ** 1.15) * (0.85 + Math.random() * 0.3) * (played ? 0.35 : 1),
        rate: wobble() * (1.03 - s * 0.06), cutoff: 750 * 2 ** (0.4 + s * 4.6), pan,
      });
      return;
    }
    const s = force(e.speed, 0.75, 9);
    if (s <= 0 || !this.gates.pot.allow(t, s)) return;
    if (this.section === 'orchestra') this.strike(e.pieceId, s * 0.8, pan);
    if (e.part === 'body') return this.play(this.variant('fabric', VARIANTS), { gain: 0.45 * s, rate: wobble() * 0.85, pan });
    const soft = surface === 'fabric' ? 0.4 : 1;
    this.play(this.variant('pot', VARIANTS), { gain: (0.05 + 0.33 * s) * soft, rate: wobble(), cutoff: 900 * 2 ** (s * 4), pan });
    if (e.speed > 1.6) this.play(this.variant(surface, VARIANTS), { gain: LOUD[surface] * 0.4 * s, rate: wobble() * 0.72, cutoff: 1400 + 3000 * s, pan });
    if (e.speed > 5) {
      const h = force(e.speed, 4, 20);
      this.play(this.variant('land', 3), { gain: 0.3 + 0.55 * h, rate: wobble() * (1.06 - h * 0.16) });
      if (e.speed > 8 && t - this.lastGrunt > 14 && Math.random() < 0.55) {
        this.lastGrunt = t;
        this.play(this.variant('grunt', 3), { gain: 0.1 + 0.08 * h, rate: wobble(), at: 0.03 });
      }
    }
  }

  /** Stretch 5: the hill plays back. Returns false if the piece is not an instrument. */
  private strike(pieceId: string, s: number, pan: number): boolean {
    const kind = instrumentOf(pieceId);
    if (!kind || s < 0.03) return false;
    const t = this.ctx.currentTime, last = this.gates.piece.get(pieceId) ?? -Infinity;
    if (t - last < 0.22) return true;
    this.gates.piece.set(pieceId, t);
    let h = 7;
    for (const c of pieceId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    // Each object has its own note, and sometimes a neighbour answers.
    const step = (h + (Math.random() < 0.3 ? 1 : 0)) % TUNES.length, midi = 50 + TUNES[step]!, base = midi > 57 ? BASES[1]! : BASES[0]!;
    this.play(`play-${kind}-${base}`, { gain: 0.1 + 0.42 * s ** 0.8, cutoff: 1200 * 2 ** (0.6 + s * 3.6), pan, echo: 0.6, rate: 2 ** ((midi - base) / 12) * (0.997 + Math.random() * 0.006) });
    return true;
  }

  private scrape(speed: number, surface: SurfaceId) {
    const { ctx } = this;
    this.dragSeen = ctx.currentTime;
    this.dragLevel = Math.max(this.dragLevel, force(speed, 0.4, 9));
    if (this.drag?.surface === surface) return;
    const buffer = this.bank.get(`drag-${surface}`);
    if (!buffer) return;
    this.dropDrag();
    const src = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    tone.type = 'lowpass';
    tone.frequency.value = 1500;
    gain.gain.value = 0;
    src.connect(tone).connect(gain).connect(this.out);
    gain.connect(this.room);
    src.start(0, Math.random() * 1.8);
    this.drag = { surface, src, tone, gain };
  }

  private dropDrag() {
    const d = this.drag, t = this.ctx.currentTime;
    if (!d) return;
    this.drag = null;
    d.gain.gain.setTargetAtTime(0, t, 0.025);
    d.src.stop(t + 0.2);
    d.src.onended = () => d.gain.disconnect();
  }

  private bell(speed: number) {
    const t = this.ctx.currentTime, first = this.lastBell === -Infinity;
    if (t - this.lastBell < 1.4) return;
    this.lastBell = t;
    this.rung = true;
    this.play('bell', { gain: first ? 0.85 : 0.22 + 0.3 * force(speed, 1, 12), echo: 0.8 });
  }

  /** Holds the wind down a little while someone is talking. */
  duckFor(talking: boolean) { this.calm = talking ? 0.45 : 1; }

  /** Lets a finished climb ring the bell at full size again. */
  reset() { this.lastBell = -Infinity; this.rung = false; }

  private blow(): Effects['wind'] {
    const { ctx } = this, noise = this.bank.get('air');
    if (!noise) return null;
    const strand = (type: BiquadFilterType, f: number, q: number, rate: number) => {
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = rate;
      filter.type = type;
      filter.frequency.value = f;
      filter.Q.value = q;
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.out);
      src.start(0, Math.random() * 5);
      return [filter, gain] as const;
    };
    const [low, lowGain] = strand('lowpass', 300, 0.4, 0.8), [high, highGain] = strand('bandpass', 700, 5, 1), [rush, rushGain] = strand('bandpass', 700, 0.7, 1.1);
    // Air across the mouth of an empty pot.
    const [, hoot] = strand('bandpass', 196, 26, 0.93);
    return (this.wind = { low, lowGain, high, highGain, rush, rushGain, hoot });
  }

  update(dt: number, m: Moment) {
    this.section = m.sectionId;
    if (dt <= 0) return;
    const { ctx } = this, t = ctx.currentTime, w = this.wind ?? this.blow();
    if (w) this.air(dt, m, w);
    if (t - this.dragSeen > 0.05) this.dragLevel = 0;
    const d = this.drag;
    if (d) {
      const s = this.dragLevel;
      d.gain.gain.setTargetAtTime(DRAG[d.surface] * s ** 0.8, t, s > 0 ? 0.03 : 0.045);
      d.tone.frequency.setTargetAtTime(900 * 2 ** (s * 3.6), t, 0.04);
      d.src.playbackRate.setTargetAtTime(0.72 + s * 0.6, t, 0.05);
      if (t - this.dragSeen > 1.5) this.dropDrag();
    }
    this.dragLevel *= Math.exp(-dt * 14);
    this.room.gain.setTargetAtTime(ECHO[m.sectionId] ?? 0.08, t, 0.6);
  }

  private air(dt: number, m: Moment, w: NonNullable<Effects['wind']>) {
    const t = this.ctx.currentTime;
    const vy = (m.height - this.lastHeight) / dt;
    this.lastHeight = m.height;
    // A teleport or a restart is not a fall.
    if (Math.abs(vy) < 60) this.sink += (Math.max(0, -vy) - this.sink) * Math.min(1, dt * 9);
    // Hauling the pot up fast is hard work, and once in a while it shows.
    if (vy > 4.5 && vy < 20 && !m.airborne && t - this.lastGrunt > 25 && Math.random() < dt * 1.5) {
      this.lastGrunt = t;
      this.play(this.variant('grunt', 3), { gain: 0.09, rate: 1.04 + Math.random() * 0.1 });
    }
    const fast = m.airborne ? force(this.sink, 7, 27) : force(this.sink, 12, 30) * 0.5;

    if ((this.gustLeft -= dt) < 0) { this.gustTo = Math.random(); this.gustLeft = 1.5 + Math.random() * 5; }
    this.gust += (this.gustTo - this.gust) * Math.min(1, dt * 0.7);
    const inside = m.sectionId === 'flue' || m.sectionId === 'greenhouse' ? 0.45 : 1, still = inside * this.calm * (this.rung ? 0.3 : 1), high = Math.min(1, m.height / 110);
    const base = (0.035 + 0.24 * high ** 1.4) * still, ease = this.rung ? 1.5 : 0.3;
    w.lowGain.gain.setTargetAtTime(base * (0.45 + this.gust * 0.9), t, ease);
    w.low.frequency.setTargetAtTime(220 + 380 * high + 260 * this.gust, t, ease);
    w.highGain.gain.setTargetAtTime(0.5 * high ** 2 * still * this.gust ** 2, t, ease);
    w.high.frequency.setTargetAtTime(480 + 420 * this.gust + 260 * high, t, ease);
    w.rushGain.gain.setTargetAtTime(1.1 * fast ** 1.4, t, 0.09);
    w.rush.frequency.setTargetAtTime(380 + 1700 * fast, t, 0.09);
    w.hoot.gain.setTargetAtTime(m.airborne ? 2.4 * force(this.sink, 13, 27) : 0, t, 0.22);
  }
}
