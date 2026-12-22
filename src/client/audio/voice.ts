import type { Clip } from './script.ts';

const GAP = 0.45;
/** Longer than this and the words go ahead without the sound. */
const PATIENCE = 2.5;

/** Plays recorded lines with their subtitles. The subtitles run even when there is nothing to hear. */
export class VoicePlayer {
  /** Set once sound is allowed. Without it only subtitles play. */
  ctx: BaseAudioContext | null = null;
  out: AudioNode | null = null;
  private readonly show: (text: string) => void;
  private readonly files = new Map<string, Promise<AudioBuffer | null>>();
  private job: { clips: Clip[]; length: number; cues: { at: number; text: string }[]; t: number; wait: number; ready: (AudioBuffer | null)[] | null; playing: boolean; clock: number } | null = null;
  private sources: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  private shown = '';

  constructor(show: (text: string) => void) { this.show = show; }

  get speaking() { return this.job !== null; }

  private load(id: string): Promise<AudioBuffer | null> {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    let f = this.files.get(id);
    if (!f) {
      f = fetch(`${import.meta.env.BASE_URL}voice/${id}.mp3`)
        .then((r) => { if (!r.ok) throw new Error(`voice ${id}: ${r.status}`); return r.arrayBuffer(); })
        .then((b) => ctx.decodeAudioData(b))
        .catch(() => { this.files.delete(id); return null; });
      this.files.set(id, f);
      if (this.files.size > 8) this.files.delete(this.files.keys().next().value!);
    }
    return f;
  }

  /** Fetches lines that will probably be needed soon. */
  warm(ids: string[]) {
    for (const id of ids) void this.load(id);
  }

  say(clips: Clip[]) {
    this.stop();
    const cues: { at: number; text: string }[] = [];
    let at = 0;
    for (const c of clips) {
      for (const q of c.cues) cues.push({ at: at + q.at, text: q.text });
      at += c.length + GAP;
    }
    const job: NonNullable<VoicePlayer['job']> = { clips, cues, length: at - GAP, t: 0, wait: 0, ready: null, playing: false, clock: 0 };
    this.job = job;
    void Promise.all(clips.map((c) => this.load(c.id))).then((b) => { job.ready = b; });
  }

  private begin(job: NonNullable<VoicePlayer['job']>) {
    job.playing = true;
    const { ctx, out } = this;
    // A blocked sound card would play the line late, over the next one.
    if (!ctx || !out || !job.ready || ctx.state !== 'running') return;
    job.clock = ctx.currentTime;
    let at = ctx.currentTime + 0.02;
    job.clips.forEach((c, i) => {
      const b = job.ready![i];
      if (b) {
        const src = ctx.createBufferSource(), gain = ctx.createGain();
        src.buffer = b;
        src.connect(gain).connect(out);
        src.start(at);
        src.onended = () => gain.disconnect();
        this.sources.push({ src, gain });
      }
      at += c.length + GAP;
    });
  }

  /** Returns true on the frame a line ends. */
  update(dt: number): boolean {
    const job = this.job;
    if (!job) return false;
    if (!job.playing) {
      job.wait += dt;
      if (job.ready || job.wait > PATIENCE) this.begin(job);
      else return false;
    } else {
      // Follow the sound card while it runs, so words and subtitles stay together on a slow machine.
      const now = this.ctx?.currentTime ?? 0;
      job.t += this.ctx?.state === 'running' && this.sources.length > 0 ? Math.max(0, now - job.clock) : dt;
      job.clock = now;
    }
    if (job.t > job.length + 0.35) {
      this.job = null;
      this.sources = [];
      this.print('');
      return true;
    }
    this.print(job.cues.findLast((c) => c.at <= job.t + 0.05)?.text ?? '');
    return false;
  }

  private print(text: string) {
    if (text === this.shown) return;
    this.shown = text;
    this.show(text);
  }

  stop() {
    const t = this.ctx?.currentTime ?? 0;
    for (const { src, gain } of this.sources) {
      gain.gain.setTargetAtTime(0, t, 0.06);
      try { src.stop(t + 0.4); } catch { /* it had already ended */ }
    }
    this.sources = [];
    this.job = null;
    this.print('');
  }
}
