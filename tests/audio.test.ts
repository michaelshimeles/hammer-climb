import { describe, expect, it } from 'vitest';
import type { Moment } from '../src/client/audio/audio.ts';
import { GameAudio } from '../src/client/audio/audio.ts';
import { Composer, STYLES } from '../src/client/audio/composer.ts';
import { HitGate, force } from '../src/client/audio/gate.ts';
import { MEMORY_KEY, Narrator, type Speech, type Store } from '../src/client/audio/narrator.ts';
import { COUNT_MAX, COUNT_MIN, LINES, chunk, countClip, lineClip, numberWords } from '../src/client/audio/script.ts';
import * as synth from '../src/client/audio/synth.ts';
import { LEVEL } from '../src/shared/level/index.ts';
import type { SurfaceId } from '../src/shared/types.ts';

const shelf = (): Store & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
const still: Moment = { height: 0, best: 0, dropped: 0, airborne: false, speed: 0, sectionId: 'allotment', time: 0, resting: true };

/** A narrator on a fake clock. Each line takes as long as its recording. */
function booth(o: { store?: Store; seed?: number; random?: () => number } = {}) {
  const said: { id: string; group: string; at: number; end: number; cut: boolean; clips: string[] }[] = [];
  let t = 0, m = { ...still }, left = 0;
  const n = new Narrator({
    store: o.store ?? shelf(), random: o.random ?? synth.seeded(o.seed ?? 1),
    say(s: Speech) {
      left = s.clips.reduce((a, c) => a + c.length, 0);
      said.push({ id: s.line.id, group: s.line.group, at: t, end: t + left, cut: false, clips: s.clips.map((c) => c.id) });
    },
    hush() { const l = said.at(-1)!; l.cut = true; l.end = t; left = 0; },
  });
  return {
    n, said,
    ids: (g?: string) => said.filter((s) => !g || s.group === g).map((s) => s.id),
    set(p: Partial<Moment>) { m = { ...m, ...p }; m.best = Math.max(m.best, m.height); },
    run(seconds: number) {
      for (let i = 0; i < seconds * 20; i++) {
        t += 0.05;
        m.time += 0.05;
        if (left > 0 && (left -= 0.05) <= 0) n.finished();
        n.update(0.05, m);
      }
      return this;
    },
    fall(metres: number, height = 5, toStart = false) { n.story({ type: 'fall', metres, height, toStart }); return this; },
    get now() { return t; },
  };
}
/** Storage from a player who has already heard the opening and the thoughts on the way up. */
const heardOpening = () => {
  const s = shelf();
  s.setItem(MEMORY_KEY, JSON.stringify({ used: LINES.filter((l) => l.group === 'opening' || l.group === 'progress').map((l) => l.id), top: 0 }));
  return s;
};

describe('script', () => {
  it('has a unique id, a recording and readable subtitles for every line', () => {
    expect(new Set(LINES.map((l) => l.id)).size).toBe(LINES.length);
    expect(LINES.length).toBeGreaterThanOrEqual(90);
    for (const l of LINES) {
      expect(l.text, l.id).not.toMatch(/[\u2013\u2014]/);
      const c = lineClip(l);
      expect(c.length, l.id).toBeGreaterThan(2);
      expect(c.length, l.id).toBeLessThan(18);
      expect(c.cues[0]!.at, l.id).toBe(0);
      c.cues.forEach((q, i) => {
        expect(q.text.length, l.id).toBeLessThanOrEqual(84);
        expect(q.text, l.id).not.toMatch(/\//);
        const until = c.cues[i + 1]?.at ?? c.length;
        expect((until - q.at) * 26, `${l.id}: "${q.text}" goes by too fast`).toBeGreaterThan(q.text.length * 0.7);
      });
    }
  });
  it('greets every stretch of the real level', () => {
    for (const s of LEVEL.sections) expect(LINES.some((l) => l.group === 'arrive' && l.section === s.id), s.id).toBe(true);
  });
  it('counts metres in words', () => {
    expect([8, 21, 40, 100, 114].map(numberWords)).toEqual(['eight', 'twenty-one', 'forty', 'one hundred', 'one hundred and fourteen']);
    for (let m = COUNT_MIN; m <= COUNT_MAX; m++) expect(countClip(m).length).toBeLessThan(3.5);
  });
  it('splits at punctuation', () => {
    const parts = chunk('One two three four five six seven eight nine ten eleven, twelve thirteen fourteen fifteen sixteen seventeen eighteen.');
    expect(parts).toEqual(['One two three four five six seven eight nine ten eleven,', 'twelve thirteen fourteen fifteen sixteen seventeen eighteen.']);
  });
});

describe('narrator', () => {
  it('tells the opening once, in order, spread over the first minutes', () => {
    const b = booth();
    b.n.story({ type: 'start', returning: false });
    b.n.story({ type: 'section', id: 'allotment', first: true });
    b.run(720);
    expect(b.ids()).toEqual(['open-1', 'open-2', 'at-allotment', 'open-3', 'open-4', 'open-5', 'open-6', 'open-7', 'open-8']);
    expect(b.said.at(-1)!.at).toBeGreaterThan(200);
    for (let i = 1; i < b.said.length; i++) expect(b.said[i]!.at - b.said[i - 1]!.end).toBeGreaterThan(5);
  });
  it('says nothing before the player starts', () => {
    const b = booth();
    b.fall(30).run(30);
    expect(b.said).toEqual([]);
  });
  it('never repeats a line until its group is used up', () => {
    const b = booth({ store: heardOpening() });
    b.n.story({ type: 'start', returning: true });
    b.run(20);
    const size = LINES.filter((l) => l.group === 'medium').length;
    for (let i = 0; i < 80 && b.ids('medium').length < size * 2 + 3; i++) b.fall(10 + (i % 7), 5 + (i % 9) * 5).run(120);
    const ids = b.ids('medium');
    expect(ids.length).toBeGreaterThan(size * 2);
    expect(new Set(ids.slice(0, size)).size).toBe(size);
    expect(new Set(ids.slice(size, size * 2 - 1)).size).toBe(size - 1);
    for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
  });
  it('remembers used lines across reloads, and survives broken storage', () => {
    const store = heardOpening(), heard: string[] = [];
    for (let i = 0; i < 6; i++) {
      const b = booth({ store, seed: i + 5 });
      b.n.story({ type: 'start', returning: true });
      b.run(30);
      heard.push(...b.ids('returning'));
    }
    expect(new Set(heard).size).toBe(6);
    for (const bad of ['{', '7', '{"used":5,"last":3,"slides":"x"}', 'null']) {
      const s = shelf();
      s.setItem(MEMORY_KEY, bad);
      expect(() => booth({ store: s }).n.story({ type: 'start', returning: true })).not.toThrow();
    }
    const blocked: Store = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
    const b = booth({ store: blocked });
    b.n.story({ type: 'start', returning: false });
    b.run(20);
    expect(b.ids()[0]).toBe('open-1');
  });
  it('sorts falls by size', () => {
    const kinds = (metres: number, height: number, toStart = false) => {
      const b = booth({ store: heardOpening(), random: () => 0.1 });
      b.n.story({ type: 'start', returning: true });
      b.run(90).fall(metres, height, toStart).run(20);
      return b.said.at(-1)!;
    };
    expect(kinds(4, 20).group).toBe('small');
    expect(kinds(7.9, 20).group).toBe('small');
    expect(kinds(8, 20).group).toBe('medium');
    expect(kinds(24.9, 20).group).toBe('medium');
    expect(kinds(25, 20).group).toBe('large');
    expect(kinds(31, 0.2, true).group).toBe('start');
    expect(kinds(4, 0.2, true).group).toBe('small');
  });
  it('only sometimes comments on a small fall', () => {
    const b = booth({ store: heardOpening(), seed: 3 });
    b.n.story({ type: 'start', returning: true });
    b.run(60);
    for (let i = 0; i < 60; i++) b.fall(3, 10 + (i % 12) * 5).run(20);
    expect(b.ids('small').length).toBeGreaterThan(3);
    expect(b.ids('small').length).toBeLessThan(20);
  });
  it('says the exact distance before a line that needs it', () => {
    for (let seed = 1; seed < 40; seed++) {
      const b = booth({ store: heardOpening(), seed });
      b.n.story({ type: 'start', returning: true });
      b.run(90).fall(31.4, 20).run(20);
      const s = b.said.at(-1)!;
      expect(s.clips).toEqual(LINES.find((l) => l.id === s.id)!.count ? ['m31', s.id] : [s.id]);
    }
  });
  it('mentions the chimney only after a fall past the chimney', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 120; seed++) {
      const b = booth({ store: heardOpening(), seed });
      b.n.story({ type: 'start', returning: true });
      b.run(90).fall(30, 65).run(20);
      seen.add(b.said.at(-1)!.id);
    }
    expect(seen.has('big-4')).toBe(false);
    expect(seen.has('big-5')).toBe(false);
    expect(seen.size).toBe(7);
  });
  it('does not talk over itself for a middling fall, but stops for a huge one', () => {
    const b = booth();
    b.n.story({ type: 'start', returning: false });
    b.run(4);
    expect(b.ids()).toEqual(['open-1']);
    b.fall(10, 3).run(2);
    expect(b.said[0]!.cut).toBe(false);
    b.fall(40, 3).run(6);
    expect(b.said[0]!.cut).toBe(true);
    expect(b.said[1]!.group).toBe('large');
  });
  it('trails off when the player is already a long way down', () => {
    const b = booth();
    b.n.story({ type: 'start', returning: false });
    b.run(4);
    b.set({ airborne: true, dropped: 30, speed: 25, resting: false });
    b.run(0.2);
    expect(b.said[0]!.cut).toBe(true);
    b.run(5);
    expect(b.said.length).toBe(1);
  });
  it('drops a remark whose moment has passed', () => {
    const b = booth({ store: heardOpening(), random: () => 0.1 });
    b.n.story({ type: 'start', returning: true });
    b.run(3).fall(9, 20).run(60);
    expect(b.ids()).toHaveLength(1);
    expect(b.said[0]!.group).toBe('returning');
  });
  it('leaves silence between lines', () => {
    const b = booth({ seed: 9 }), rnd = synth.seeded(77);
    b.n.story({ type: 'start', returning: false });
    for (let i = 0; i < 300; i++) {
      const h = rnd() * 80;
      b.set({ height: h, best: h });
      b.fall(1 + rnd() * 23, h).run(4);
    }
    for (let i = 1; i < b.said.length; i++) expect(b.said[i]!.at - b.said[i - 1]!.end).toBeGreaterThan(4.9);
    const talking = b.said.reduce((a, s) => a + s.end - s.at, 0);
    expect(talking / b.now).toBeLessThan(0.4);
  });
  it('notices the same fall three times', () => {
    const b = booth({ store: heardOpening(), seed: 2 });
    b.n.story({ type: 'start', returning: true });
    b.run(60).fall(9, 20).run(40).fall(5, 24.5).run(40);
    expect(b.ids('repeat')).toEqual([]);
    b.fall(9, 20.5).run(20);
    expect(b.ids('repeat')).toHaveLength(1);
    b.fall(9, 20).run(40);
    expect(b.ids('repeat')).toHaveLength(1);
  });
  it('knows the slide from an ordinary fall', () => {
    const b = booth({ store: heardOpening() });
    b.n.story({ type: 'start', returning: true });
    b.run(30);
    const down = () => { b.n.slide(); b.run(3).fall(38, 0.3, true).run(60); };
    down();
    // "I did say we'd talk about the slide" needs her to have said it.
    expect(b.ids('slide')).toEqual(['slide-2']);
    b.n.story({ type: 'section', id: 'rooftops', first: true });
    b.run(30);
    for (let i = 0; i < 3; i++) down();
    expect(b.ids('slide')).toEqual(['slide-2', 'slide-1', 'slide-3', 'slide-4']);
    b.n.slide();
    b.run(60).fall(38, 0.3, true).run(20);
    expect(b.said.at(-1)!.group).toBe('start');
  });
  it('greets each stretch once and speaks up at new heights', () => {
    const b = booth({ store: heardOpening(), seed: 4 });
    b.n.story({ type: 'start', returning: false });
    for (let h = 0; h < 114; h += 0.5) {
      const s = LEVEL.sections.findLast((q) => q.fromY <= h + 0.5) ?? LEVEL.sections[0]!;
      b.set({ height: h, sectionId: s.id });
      if (h > 9 && !b.ids().includes(`at-${s.id}`)) b.n.story({ type: 'section', id: s.id, first: true });
      b.run(8);
    }
    expect(b.ids('arrive')).toEqual(LEVEL.sections.slice(1).map((s) => `at-${s.id}`));
    b.n.story({ type: 'section', id: 'flue', first: false });
    b.run(60);
    expect(b.ids('arrive')).toHaveLength(8);
  });
  it('shares thoughts at new best heights, not old ones, and hardly talks in the tower', () => {
    const b = booth({ seed: 4, store: heardOpening() });
    // This store marks progress as heard, so a fresh climb clears it.
    b.n.story({ type: 'start', returning: false });
    for (let h = 0; h < 60; h += 0.5) { b.set({ height: h, sectionId: 'crane' }); b.run(6); }
    const n = b.ids('progress').length;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(new Set(b.ids('progress')).size).toBe(n);
    for (let h = 0; h < 55; h++) { b.set({ height: h }); b.run(6); }
    expect(b.ids('progress')).toHaveLength(n);
    for (let h = 101; h < 114; h += 0.25) { b.set({ height: h, sectionId: 'belltower' }); b.run(6); }
    expect(b.ids('progress').slice(n)).toEqual(['up-11']);
  });
  it('spaces out idle chatter further each time', () => {
    const b = booth({ store: heardOpening() });
    b.n.story({ type: 'start', returning: true });
    for (let i = 0; i < 40; i++) { b.run(45); b.n.story({ type: 'idle', seconds: 45 }); }
    const at = b.said.filter((s) => s.group === 'idle').map((s) => s.at);
    expect(at.length).toBeGreaterThanOrEqual(3);
    expect(at.length).toBeLessThanOrEqual(6);
    expect(at[2]! - at[1]!).toBeGreaterThan(at[1]! - at[0]!);
  });
  it('lets the bell ring, tells the whole ending and then stops', () => {
    const b = booth();
    b.n.story({ type: 'start', returning: false });
    b.run(4);
    b.n.story({ type: 'finish', time: 4000 });
    expect(b.said[0]!.cut).toBe(true);
    const bell = b.now;
    b.fall(60, 3).run(120);
    expect(b.ids('ending')).toEqual(['end-1', 'end-2', 'end-3', 'end-4', 'end-5', 'end-6']);
    expect(b.said[1]!.at - bell).toBeGreaterThan(4);
    expect(b.ids()).toHaveLength(7);
  });
  it('starts afresh when the run clock goes back to zero', () => {
    const b = booth();
    b.n.story({ type: 'start', returning: false });
    b.set({ height: 30 });
    b.run(300);
    b.n.story({ type: 'finish', time: 300 });
    b.run(120);
    const before = b.said.length;
    b.set({ height: 0, time: 0 });
    b.run(20);
    expect(b.said[before]!.group).toBe('again');
    b.n.story({ type: 'section', id: 'greenhouse', first: true });
    b.run(20);
    expect(b.said.at(-1)!.id).toBe('at-greenhouse');
  });
});

describe('contact gate', () => {
  it('never machine-guns', () => {
    const g = new HitGate(), rnd = synth.seeded(5);
    let n = 0;
    for (let i = 0; i < 1200; i++) if (g.allow(i / 120, 0.3 + rnd() * 0.1)) n++;
    expect(n).toBeGreaterThan(10);
    expect(n).toBeLessThan(75);
  });
  it('lets a much harder hit through at once', () => {
    const g = new HitGate();
    expect(g.allow(1, 0.2)).toBe(true);
    expect(g.allow(1.01, 0.2)).toBe(false);
    expect(g.allow(1.02, 0.8)).toBe(true);
    expect(g.allow(2, 0.1)).toBe(true);
  });
  it('scales force by speed', () => {
    expect([0, 0.35, 6.175, 12, 40].map((v) => force(v, 0.35, 12))).toEqual([0, 0, 0.5, 1, 1]);
  });
});

describe('synthesis', () => {
  const RATE = 48_000;
  const stats = (x: Float32Array) => {
    let peak = 0, sum = 0, cross = 0;
    for (let i = 0; i < x.length; i++) { peak = Math.max(peak, Math.abs(x[i]!)); sum += x[i]! ** 2; if (i && x[i]! * x[i - 1]! < 0) cross++; }
    return { peak, rms: Math.sqrt(sum / x.length), tail: Math.max(Math.abs(x[0]!), Math.abs(x.at(-1)!)), hz: (cross / 2 / x.length) * RATE };
  };
  const surfaces: SurfaceId[] = ['stone', 'brick', 'wood', 'metal', 'glass', 'ice', 'fabric'];
  it('makes finite, unclipped, audible sounds that start and end at rest', () => {
    const all: [string, Float32Array][] = [
      ...surfaces.flatMap((s) => [0, 1].map((v) => [`${s}${v}`, synth.hit(s, v, RATE)] as [string, Float32Array])),
      ['pot', synth.pot(0, RATE)], ['landing', synth.landing(0, RATE)], ['grunt', synth.grunt(0, RATE)], ['bell', synth.bell(RATE)],
      ['piano', synth.piano(62, 24_000)], ['pluck', synth.pluck(62, 24_000)], ['box', synth.box(74, 24_000)],
      ...(['piano', 'strings', 'drum', 'brass', 'cymbal', 'bars', 'pipe'] as const).map((k) => [k, synth.instrument(k, 57, RATE)] as [string, Float32Array]),
    ];
    for (const [name, x] of all) {
      const s = stats(x);
      expect(Number.isFinite(s.rms), name).toBe(true);
      expect(s.peak, name).toBeCloseTo(1, 3);
      expect(s.rms, name).toBeGreaterThan(0.01);
      expect(s.tail, name).toBeLessThan(0.05);
    }
  });
  it('varies each strike and keeps surfaces apart', () => {
    expect(synth.hit('stone', 0, RATE)).not.toEqual(synth.hit('stone', 1, RATE));
    const hz = Object.fromEntries(surfaces.map((s) => [s, stats(synth.hit(s, 0, RATE)).hz]));
    expect(hz.fabric).toBeLessThan(hz.stone!);
    expect(hz.wood).toBeLessThan(hz.metal!);
    expect(hz.stone).toBeLessThan(hz.glass!);
  });
  it('loops scrapes and air without a click', () => {
    for (const x of [...surfaces.map((s) => synth.scrapeLoop(s, RATE)), synth.air(1, RATE)]) {
      const s = stats(x);
      expect(s.rms).toBeGreaterThan(0.08);
      let step = 0;
      for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i]! - x[i - 1]!));
      expect(Math.abs(x[0]! - x.at(-1)!)).toBeLessThanOrEqual(step);
    }
  });
  it('tunes plucked strings', () => {
    for (const midi of [50, 62, 74, 81]) {
      // Eight periods at once, because one is only a few dozen samples long.
      const x = synth.pluck(midi, 24_000), want = (8 * 24_000) / synth.hertz(midi), from = 4000;
      let best = 0, at = 0;
      for (let lag = want * 0.96; lag < want * 1.04; lag += 0.05) {
        let s = 0;
        const i0 = Math.floor(lag), f = lag - i0;
        for (let i = from; i < from + 3000; i++) s += x[i]! * (x[i + i0]! * (1 - f) + x[i + i0 + 1]! * f);
        if (s > best) { best = s; at = lag; }
      }
      expect(Math.abs(1200 * Math.log2(at / want)), `midi ${midi}`).toBeLessThan(6);
    }
  });
  it('reads instruments out of piece ids', () => {
    expect(['orchestra-grand-piano-lid', 'orchestra-bass-drum', 'orchestra-tuba-2', 'orchestra-double-bass', 'orchestra-bassoon', 'orchestra-step3', 'orchestra-floor-bottom'].map(synth.instrumentOf))
      .toEqual(['piano', 'drum', 'brass', 'strings', 'pipe', null, null]);
  });
});

describe('composer', () => {
  it('is sparse, stays in range and does not loop', () => {
    for (const section of Object.keys(STYLES)) {
      const c = new Composer(synth.seeded(section.length * 7)), phrases = Array.from({ length: 60 }, () => c.next(section));
      const notes = phrases.flatMap((p) => p.notes), seconds = phrases.reduce((a, p) => a + p.length, 0);
      for (const n of notes) {
        expect(n.midi, section).toBeGreaterThanOrEqual(33);
        expect(n.midi, section).toBeLessThanOrEqual(98);
        expect(n.vel).toBeLessThanOrEqual(1);
        expect(n.at).toBeGreaterThanOrEqual(0);
      }
      expect(notes.filter((n) => n.voice !== 'pad').length / seconds, section).toBeLessThan(1.1);
      const keys = phrases.map((p) => p.notes.filter((n) => n.voice !== 'pad').map((n) => n.midi).join(',')).filter(Boolean);
      for (let i = 1; i < keys.length; i++) expect(keys.slice(Math.max(0, i - 10), i), section).not.toContain(keys[i]);
    }
  });
  it('has a style for every stretch', () => {
    for (const s of LEVEL.sections) expect(STYLES[s.id], s.id).toBeDefined();
  });
});

describe('GameAudio without a sound card', () => {
  it('still shows subtitles and never throws', async () => {
    const a = new GameAudio(), shown: string[] = [];
    a.onSubtitle = (t) => shown.push(t);
    await a.unlock();
    a.apply({ master: 0, music: 0, voice: 0, sfx: 0 } as never);
    a.pause(false);
    a.story({ type: 'start', returning: false });
    for (let i = 0; i < 2400; i++) {
      a.sim({ type: 'hit', part: 'head', speed: 5, x: 0, y: 0, surface: 'stone', pieceId: 'x' });
      a.update(1 / 60, { ...still, time: i / 60 });
      if (i % 10 === 0) await Promise.resolve();
    }
    expect(shown[0]).toMatch(/^Good morning/);
    expect(shown).toContain('');
  });
});
