import type { SimEvent, SurfaceId } from '../../shared/types.ts';
import type { Settings } from '../save.ts';
import { SoundBank } from './bank.ts';
import { Effects } from './fx.ts';
import { Music } from './music.ts';
import { Narrator } from './narrator.ts';
import { hall } from './synth.ts';
import { VoicePlayer } from './voice.ts';

/** What the narrator and music need to know each frame. */
export interface Moment {
  height: number;
  best: number;
  /** Metres below the last resting height; positive while falling and after a fall. */
  dropped: number;
  airborne: boolean;
  speed: number;
  sectionId: string;
  time: number;
  /** True while the pot is still and safe. */
  resting: boolean;
}

export type Story =
  | { type: 'start'; returning: boolean }
  | { type: 'section'; id: string; first: boolean }
  /** Fired once the body settles after losing `metres`. */
  | { type: 'fall'; metres: number; height: number; toStart: boolean }
  | { type: 'idle'; seconds: number }
  | { type: 'finish'; time: number };

type Levels = Pick<Settings, 'master' | 'music' | 'voice' | 'sfx'>;

/** The mixing desk: four faders into one limiter. Also built offline by the sound check. */
export function desk(ctx: BaseAudioContext) {
  const bus = () => ctx.createGain();
  const master = bus(), music = bus(), voice = bus(), sfx = bus(), musicEcho = bus(), sfxEcho = bus();
  const reverb = ctx.createConvolver(), ir = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 2.8), ctx.sampleRate);
  for (const ear of [0, 1]) ir.getChannelData(ear).set(hall(ear, ctx.sampleRate));
  reverb.buffer = ir;
  reverb.connect(master);
  // Echoes have faders of their own, or a muted bus would still be heard in the room.
  for (const b of [musicEcho, sfxEcho]) b.connect(reverb);
  for (const b of [music, voice, sfx]) b.connect(master);

  const limit = ctx.createDynamicsCompressor(), trim = ctx.createGain(), clip = ctx.createWaveShaper();
  limit.threshold.value = -7;
  limit.knee.value = 3;
  limit.ratio.value = 20;
  limit.attack.value = 0.002;
  limit.release.value = 0.16;
  // The node adds make-up gain by itself; take it back off.
  trim.gain.value = 0.68;
  // Last resort for the first millisecond of a hit, before the limiter has moved.
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) { const x = (i / 512 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
  clip.curve = curve;
  const half = ctx.createGain();
  half.gain.value = 0.5;
  master.connect(limit).connect(trim).connect(half).connect(clip).connect(ctx.destination);
  return { master, music, voice, sfx, musicEcho, sfxEcho };
}

/** All sound: effects, music, wind, and the narrator with subtitles. */
export class GameAudio {
  /** Shows a subtitle. An empty string clears it. */
  onSubtitle: (text: string) => void = () => {};

  private ctx: AudioContext | null = null;
  private mix: ReturnType<typeof desk> | null = null;
  private fx: Effects | null = null;
  private music: Music | null = null;
  private readonly voice = new VoicePlayer((t) => this.onSubtitle(t));
  private readonly narrator: Narrator;
  private levels: Levels = { master: 0.8, music: 0.6, voice: 1, sfx: 0.9 };
  private started = false;
  private paused = false;
  private hidden = false;
  private lastTime = 0;
  private warmIn = 0;
  private nudgeIn = 0;
  private complaints = 0;

  constructor() {
    let store: Storage | null = null;
    try { store = localStorage; } catch { /* storage is blocked */ }
    this.narrator = new Narrator({ store, say: (s) => this.voice.say(s.clips), hush: () => this.voice.stop() });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => { this.hidden = document.hidden; this.settle(); });
    }
  }

  /** Sound must never take the game down with it. */
  private safely(what: string, f: () => void) {
    try { f(); } catch (e) { if (this.complaints++ < 5) console.warn(`audio: ${what} failed`, e); }
  }

  /** Call from a click; browsers block sound before one. */
  async unlock(): Promise<void> {
    this.safely('unlock', () => {
      if (this.ctx || typeof AudioContext === 'undefined') return;
      const ctx = new AudioContext({ latencyHint: 'interactive' }), mix = desk(ctx), bank = new SoundBank(ctx, true);
      this.fx = new Effects(ctx, bank, mix.sfx, mix.sfxEcho);
      this.music = new Music(ctx, bank, mix.music, mix.musicEcho);
      this.voice.ctx = ctx;
      this.voice.out = mix.voice;
      this.ctx = ctx;
      this.mix = mix;
      this.fade(0);
    });
    try { await this.ctx?.resume(); } catch { /* update() asks again */ }
  }

  apply(s: Settings) {
    this.levels = { master: s.master, music: s.music, voice: s.voice, sfx: s.sfx };
    this.safely('settings', () => this.fade(0.05));
  }

  private fade(seconds: number) {
    const { mix, ctx, levels } = this;
    if (!mix || !ctx) return;
    const t = ctx.currentTime;
    const set = (g: GainNode, v: number) => {
      const to = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) ** 1.5 : 1;
      g.gain.cancelScheduledValues(t);
      if (seconds > 0) g.gain.setTargetAtTime(to, t, seconds); else g.gain.value = to;
    };
    set(mix.master, this.paused || this.hidden ? 0 : levels.master);
    set(mix.voice, levels.voice);
    for (const g of [mix.music, mix.musicEcho]) set(g, levels.music);
    for (const g of [mix.sfx, mix.sfxEcho]) set(g, levels.sfx);
  }

  /** Stops or restarts the sound card's clock, which holds every line and note in place. */
  private settle() {
    this.safely('pause', () => {
      const ctx = this.ctx;
      if (!ctx) return;
      this.fade(0.03);
      const quiet = this.paused || this.hidden;
      if (quiet) setTimeout(() => { if (this.paused || this.hidden) ctx.suspend().catch(() => {}); }, 140);
      else ctx.resume().catch(() => {});
    });
  }

  sim(e: SimEvent) {
    this.safely('effect', () => {
      if (e.type === 'hit' && e.part !== 'head' && /slide/i.test(e.pieceId)) this.narrator.slide();
      if (this.ctx?.state === 'running') this.fx?.sim(e);
    });
  }

  update(dt: number, m: Moment, _surface?: SurfaceId) {
    if (!this.started || this.paused) return;
    this.safely('update', () => {
      // The run clock only goes backwards when the player starts a new climb.
      if (m.time < this.lastTime - 0.5) { this.music?.restart(); this.fx?.reset(); }
      this.lastTime = m.time;
      if (this.voice.update(dt)) this.narrator.finished();
      this.narrator.update(dt, m);
      if ((this.warmIn -= dt) < 0) { this.warmIn = 3; this.voice.warm(this.narrator.likely(m)); }
    });
    if (!this.ctx) return;
    this.safely('sound', () => {
      if (this.ctx!.state !== 'running') {
        if ((this.nudgeIn -= dt) < 0) { this.nudgeIn = 2; this.ctx!.resume().catch(() => {}); }
        return;
      }
      this.fx?.duckFor(this.voice.speaking);
      this.fx?.update(dt, m);
      this.music?.duckFor(this.voice.speaking);
      this.music?.update(m);
    });
  }

  story(s: Story) {
    if (s.type === 'start') this.started = true;
    this.safely('story', () => {
      this.narrator.story(s);
      if (s.type === 'fall') this.music?.landed(s.metres);
      if (s.type === 'finish') this.music?.finale();
    });
  }

  pause(paused: boolean) {
    this.paused = paused;
    this.settle();
  }
}
