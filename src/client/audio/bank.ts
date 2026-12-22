import { make } from './recipes.ts';

/** Music notes come and go. Everything else is kept for good. */
const PASSING = /^(piano|low|pluck|box)-/;
const KEEP = 48;

/**
 * Every synthesised sound, by name. A worker does the sums, because one piano
 * note takes long enough to drop a frame. Without a worker they are done here.
 */
export class SoundBank {
  private readonly ctx: BaseAudioContext;
  private readonly made = new Map<string, AudioBuffer>();
  private readonly asked = new Set<string>();
  private worker: Worker | null = null;

  constructor(ctx: BaseAudioContext, background: boolean) {
    this.ctx = ctx;
    if (!background) return;
    try {
      this.worker = new Worker(new URL('./bank.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ name: string; data: Float32Array<ArrayBuffer>; rate: number }>) => this.keep(e.data.name, e.data.data, e.data.rate);
      this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; this.asked.clear(); };
    } catch { this.worker = null; }
  }

  private keep(name: string, data: Float32Array, rate: number): AudioBuffer {
    const b = this.ctx.createBuffer(1, data.length, rate);
    b.getChannelData(0).set(data);
    this.asked.delete(name);
    this.made.set(name, b);
    const passing = [...this.made.keys()].filter((k) => PASSING.test(k));
    if (passing.length > KEEP) this.made.delete(passing[0]!);
    return b;
  }

  /** Asks for a sound that will be needed soon. */
  want(name: string) {
    if (!this.worker || this.made.has(name) || this.asked.has(name)) return;
    this.asked.add(name);
    this.worker.postMessage({ name, rate: this.ctx.sampleRate });
  }

  /** The sound, or null if it is still being worked out. `now` waits for it. */
  get(name: string, now = false): AudioBuffer | null {
    const have = this.made.get(name);
    if (have) {
      if (PASSING.test(name)) { this.made.delete(name); this.made.set(name, have); }
      return have;
    }
    if (this.worker && !now) { this.want(name); return null; }
    const { data, rate } = make(name, this.ctx.sampleRate);
    return this.keep(name, data, rate);
  }
}
