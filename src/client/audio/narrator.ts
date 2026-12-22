import type { Moment, Story } from './audio.ts';
import { COUNT_MAX, COUNT_MIN, LINES, countClip, lineClip, type Clip, type Group, type Line } from './script.ts';

type Kind = Group;
interface Rule {
  priority: number;
  /** Seconds between the event and the words. */
  delay: number;
  /** Silence needed since the last line. */
  gap: number;
  /** After this many seconds the moment has passed and the line is dropped. */
  wait: number;
}

/** A line is cut short only by something this many priority steps above it. */
const CUT = 4;
const RULES: Record<Kind, Rule> = {
  ending: { priority: 20, delay: 5, gap: 2.6, wait: Infinity },
  start: { priority: 9, delay: 1.8, gap: 1.5, wait: 14 },
  large: { priority: 8, delay: 1.8, gap: 1.5, wait: 12 },
  slide: { priority: 8, delay: 1.4, gap: 1.5, wait: 14 },
  medium: { priority: 4, delay: 1.1, gap: 14, wait: 5 },
  repeat: { priority: 4, delay: 1.1, gap: 14, wait: 5 },
  arrive: { priority: 3, delay: 1.6, gap: 7, wait: 40 },
  returning: { priority: 3, delay: 2.4, gap: 0, wait: 30 },
  again: { priority: 3, delay: 2.4, gap: 0, wait: 30 },
  small: { priority: 2, delay: 0.8, gap: 20, wait: 2.5 },
  opening: { priority: 1, delay: 0, gap: 0, wait: Infinity },
  progress: { priority: 1, delay: 0, gap: 45, wait: 0 },
  idle: { priority: 1, delay: 0, gap: 25, wait: 4 },
};
/** Told in the order they were written. The rest are shuffled. */
const ORDERED = new Set<Kind>(['opening', 'slide', 'ending']);
/** Groups that start again once everything sayable has been said. */
const RECYCLES = new Set<Kind>(['returning', 'again', 'small', 'medium', 'large', 'start', 'repeat', 'idle', 'slide']);

interface Context { metres?: number; from?: number; to?: number; section?: string; best?: number }
interface Request { kind: Kind; at: number; until: number; ctx: Context }
export interface Speech { line: Line; priority: number; clips: Clip[] }

/** The part of localStorage the narrator needs. */
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
export const MEMORY_KEY = 'hammer-climb.narrator';

const byGroup = Map.groupBy(LINES, (l) => l.group);
const byId = new Map(LINES.map((l) => [l.id, l]));

/** Which lines have been heard. Survives reloads. */
class Memory {
  used = new Set<string>();
  last: Partial<Record<Kind, string>> = {};
  /** Groups that have been through every line at least once. */
  worn = new Set<string>();
  slides = 0;
  /** Highest point this climb reached while someone was talking. */
  top = 0;
  private readonly store: Store | null;
  constructor(store: Store | null) {
    this.store = store;
    try {
      const d = JSON.parse(store?.getItem(MEMORY_KEY) ?? 'null') as { used?: unknown; last?: unknown; worn?: unknown; slides?: unknown; top?: unknown } | null;
      if (d && typeof d === 'object') {
        if (Array.isArray(d.used)) this.used = new Set(d.used.filter((i) => byId.has(i as string)) as string[]);
        if (d.last && typeof d.last === 'object') this.last = d.last;
        if (Array.isArray(d.worn)) this.worn = new Set(d.worn as string[]);
        this.slides = Number(d.slides) || 0;
        this.top = Number(d.top) || 0;
      }
    } catch { /* damaged or blocked storage: start with a clean memory */ }
  }
  save() {
    try {
      this.store?.setItem(MEMORY_KEY, JSON.stringify({ used: [...this.used], last: this.last, worn: [...this.worn], slides: this.slides, top: Math.round(this.top) }));
    } catch { /* private window or full disk */ }
  }
  forget(kind: Kind) {
    for (const l of byGroup.get(kind) ?? []) this.used.delete(l.id);
  }
  heard(kind: Kind) {
    const all = byGroup.get(kind) ?? [];
    return all.filter((l) => this.used.has(l.id)).length / Math.max(1, all.length);
  }
  mark(l: Line) {
    this.used.add(l.id);
    this.last[l.group] = l.id;
  }
}

function fits(l: Line, c: Context, mem: Memory): boolean {
  if (l.section && l.section !== c.section) return false;
  if (l.min !== undefined && (c.best ?? 0) < l.min) return false;
  if (l.max !== undefined && (c.best ?? 0) > l.max) return false;
  if (l.passes !== undefined && !((c.from ?? 0) > l.passes + 3 && (c.to ?? 0) < l.passes - 3)) return false;
  if (l.nth !== undefined && mem.slides < l.nth) return false;
  if (l.after && !mem.used.has(l.after)) return false;
  if (l.count) { const m = Math.round(c.metres ?? 0); if (m < COUNT_MIN || m > COUNT_MAX) return false; }
  return true;
}

export interface NarratorOptions {
  store?: Store | null;
  random?: () => number;
  say(s: Speech): void;
  /** Cut the current line off. */
  hush(): void;
}

/**
 * Decides what to say and when. It never touches audio: `say` hands a speech to
 * whatever plays it, and `finished` reports back when the last word is out.
 */
export class Narrator {
  private readonly mem: Memory;
  private readonly rnd: () => number;
  private readonly o: NarratorOptions;
  private t = 0;
  /** When the last line ended. */
  private quietFrom = -Infinity;
  private now: Speech | null = null;
  private queue: Request[] = [];
  private on = false;
  private ending = false;
  private opening = false;
  private openingAt = 0;
  private lastTime = 0;
  private best = 0;
  private nextProgress = Infinity;
  private falls: { from: number; t: number }[] = [];
  private lastSpoken: Partial<Record<Kind, number>> = {};
  private slideTouched = -Infinity;
  private idleGap = 0;
  private section = '';

  constructor(o: NarratorOptions) {
    this.o = o;
    this.rnd = o.random ?? Math.random;
    this.mem = new Memory(o.store ?? null);
  }

  get speaking() { return this.now; }

  story(s: Story) {
    if (s.type === 'start') return this.begin(!s.returning);
    if (!this.on || this.ending) return;
    if (s.type === 'finish') return this.finish();
    if (s.type === 'section') {
      this.section = s.id;
      // The allotment line is part of the opening.
      if (s.first && !(s.id === 'allotment' && this.opening)) this.ask('arrive', { section: s.id });
    }
    if (s.type === 'fall') this.fell(s.metres, s.height, s.toStart);
    if (s.type === 'idle') this.idled();
  }

  /** The pot is on the slide. */
  slide() { this.slideTouched = this.t; }

  finished() {
    this.now = null;
    this.quietFrom = this.t;
  }

  /** Files worth fetching early because they are probably next. */
  likely(m: Moment): string[] {
    const ids: string[] = [];
    if (this.opening) { const l = this.nextOpening(); if (l) ids.push(l.id); }
    const next = LINES.find((l) => l.group === 'arrive' && !this.mem.used.has(l.id) && l.section !== 'allotment');
    if (next && m.height > 4) ids.push(next.id);
    if (m.height > 108) ids.push('end-1', 'end-2');
    return ids;
  }

  update(dt: number, m: Moment) {
    if (!this.on) return;
    this.t += dt;
    // The run clock only goes backwards when the player starts a new climb.
    if (m.time < this.lastTime - 0.5) { this.hush(); this.best = 0; this.begin(true); }
    this.lastTime = m.time;
    this.best = Math.max(this.best, m.best);

    const falling = m.airborne && m.dropped > 3;
    if (this.now) {
      // She stops mid-sentence when the ground is a long way off.
      if (falling && m.dropped > 25 && this.now.priority <= RULES.arrive.priority) this.hush();
      const top = this.queue[0];
      if (top && this.now && RULES[top.kind].priority >= this.now.priority + CUT) this.hush();
    }
    this.queue = this.queue.filter((r) => this.t <= r.until);
    if (this.now || (falling && !this.ending)) return;

    const quiet = this.t - this.quietFrom;
    for (const r of this.queue) {
      if (this.t < r.at || quiet < RULES[r.kind].gap) continue;
      this.queue.splice(this.queue.indexOf(r), 1);
      if (this.speak(r.kind, r.ctx)) {
        if (r.kind === 'ending') this.ask('ending', {}, 0);
        return;
      }
      return;
    }
    if (this.ending || this.queue.length > 0) return;
    if (this.maybeProgress(m, quiet)) return;
    if (this.opening && this.t >= this.openingAt && quiet > 5) this.openNext();
  }

  private begin(fresh: boolean) {
    const mem = this.mem;
    this.on = true;
    this.ending = false;
    this.queue = [];
    this.falls = [];
    this.lastTime = 0;
    this.section = '';
    this.idleGap = 0;
    this.nextProgress = -1;
    this.opening = byGroup.get('opening')!.some((l) => !mem.used.has(l.id));
    this.openingAt = this.t + 2.5;
    if (!fresh) {
      this.ask('returning', {});
      this.openingAt = this.t + 50;
      return;
    }
    const before = mem.top > 5;
    mem.top = 0;
    mem.slides = 0;
    for (const k of ['arrive', 'ending', 'slide'] as const) mem.forget(k);
    if (mem.heard('progress') > 0.5) mem.forget('progress');
    mem.save();
    if (before) {
      this.ask('again', {});
      this.openingAt = this.t + 50;
    }
  }

  private finish() {
    this.ending = true;
    this.opening = false;
    this.queue = [];
    this.hush();
    this.ask('ending', {});
  }

  private ask(kind: Kind, ctx: Context, delay = RULES[kind].delay) {
    const r: Request = { kind, ctx, at: this.t + delay, until: this.t + delay + RULES[kind].wait };
    // Only the newest fall is worth talking about.
    const isFall = (k: Kind) => k === 'small' || k === 'medium' || k === 'large' || k === 'start' || k === 'repeat' || k === 'slide';
    if (isFall(kind)) {
      if (this.queue.some((q) => isFall(q.kind) && RULES[q.kind].priority > RULES[kind].priority)) return;
      this.queue = this.queue.filter((q) => !isFall(q.kind));
    } else this.queue = this.queue.filter((q) => q.kind !== kind);
    this.queue.push(r);
    this.queue.sort((a, b) => RULES[b.kind].priority - RULES[a.kind].priority);
  }

  private since(kind: Kind) { return this.t - (this.lastSpoken[kind] ?? -Infinity); }

  private fell(metres: number, height: number, toStart: boolean) {
    const from = height + metres, ctx: Context = { metres, from, to: height };
    this.falls = this.falls.filter((f) => this.t - f.t < 480);
    this.falls.push({ from, t: this.t });
    this.idleGap = 0;
    if (metres >= 8 && from > 25 && this.t - this.slideTouched < 15) {
      this.slideTouched = -Infinity;
      this.mem.slides++;
      return this.ask('slide', ctx);
    }
    if (toStart && metres >= 10) return this.ask('start', ctx);
    if (metres >= 25) return this.ask('large', ctx);

    const same = this.falls.filter((f) => Math.abs(f.from - from) < 2).length;
    if (metres >= 2.5 && same >= 3 && this.since('repeat') > 100) return this.ask('repeat', ctx);
    // Once a group has been round once, she says less.
    const kind = metres >= 8 ? 'medium' : 'small', worn = this.mem.worn.has(kind) ? 0.5 : 1;
    if (kind === 'medium') {
      if (this.rnd() < (this.since('medium') < 45 ? 0.4 : 0.95) * worn) this.ask('medium', ctx);
    } else if (metres >= 2 && this.section !== 'belltower' && this.since('small') > 50 && this.rnd() < 0.4 * worn) this.ask('small', ctx);
  }

  private idled() {
    if (this.section === 'belltower' || this.since('idle') < this.idleGap) return;
    this.idleGap = Math.max(120, this.idleGap * 2);
    this.ask('idle', {});
  }

  private maybeProgress(m: Moment, quiet: number): boolean {
    if (this.nextProgress < 0) this.nextProgress = m.best + 4 + this.rnd() * 3;
    if (!m.resting || m.best < this.nextProgress || m.best - m.height > 1 || quiet < RULES.progress.gap) return false;
    this.nextProgress = m.best + 6 + this.rnd() * 5;
    // She promised to talk less in the tower, so only the last thought is left.
    return this.speak('progress', { best: m.best }, (l) => m.sectionId !== 'belltower' || (l.min ?? 0) > 100);
  }

  private nextOpening(): Line | undefined {
    const left = byGroup.get('opening')!.find((l) => !this.mem.used.has(l.id));
    const plot = byId.get('at-allotment')!;
    return left && left.id > 'open-2' && !this.mem.used.has(plot.id) && this.best < 9 ? plot : left;
  }

  private openNext() {
    const l = this.nextOpening();
    if (!l) { this.opening = false; return; }
    this.utter(l, RULES.opening.priority, {});
    // Quick at first, then further and further apart.
    const n = this.mem.heard('opening') * byGroup.get('opening')!.length;
    this.openingAt = this.t + lineClip(l).length + (n < 2 ? 6 : 16 + n * 2.5 + this.rnd() * 10);
  }

  private speak(kind: Kind, ctx: Context, also: (l: Line) => boolean = () => true): boolean {
    const l = this.pick(kind, ctx, also);
    if (l) this.utter(l, RULES[kind].priority, ctx);
    return !!l;
  }

  private pick(kind: Kind, ctx: Context, also: (l: Line) => boolean): Line | null {
    const mem = this.mem, can = (byGroup.get(kind) ?? []).filter((l) => fits(l, ctx, mem) && also(l));
    let left = can.filter((l) => !mem.used.has(l.id));
    if (left.length === 0 && RECYCLES.has(kind) && can.length > 0) {
      mem.worn.add(kind);
      for (const l of can) mem.used.delete(l.id);
      left = can.length > 1 ? can.filter((l) => l.id !== mem.last[kind]) : can;
    }
    if (left.length === 0) return null;
    return ORDERED.has(kind) ? left[0]! : left[Math.floor(this.rnd() * left.length)]!;
  }

  private utter(line: Line, priority: number, ctx: Context) {
    this.mem.mark(line);
    this.mem.top = Math.max(this.mem.top, this.best);
    this.mem.save();
    this.lastSpoken[line.group] = this.t;
    const clips = [lineClip(line)];
    if (line.count) clips.unshift(countClip(Math.round(ctx.metres!)));
    this.now = { line, priority, clips };
    this.o.say(this.now);
  }

  private hush() {
    if (!this.now) return;
    this.now = null;
    this.quietFrom = this.t;
    this.o.hush();
  }
}
