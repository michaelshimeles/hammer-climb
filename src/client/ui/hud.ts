import { LEVEL } from '../../shared/level/index.ts';
import { GLAZES } from '../character/climber.ts';
import { bell, finger, hammer, mouse, pot } from './art.ts';
import { h, prefs, s, say, setPref } from './dom.ts';
import { MoveMeter, clock, metres, spread, wholeMetres, widestGap } from './format.ts';
import type { HudData } from './ui.ts';

type Friend = HudData['climbers'][number];
interface Row { el: HTMLElement; name: HTMLElement; m: HTMLElement; mark: HTMLElement; dot: SVGElement; at: number; label: number; now: Friend }

const TOP = LEVEL.summitY - LEVEL.baseY;
export const glaze = (i: number) => GLAZES[((i % GLAZES.length) + GLAZES.length) % GLAZES.length]!;
export const shownName = (n: string) => n.trim() || 'No name';

/** Everything on screen while climbing. Runs every frame, so it only writes what changed. */
export class Hud {
  readonly el: HTMLElement;
  private readonly height = h('div', { class: 'hud-height' });
  private readonly best = h('div', { class: 'hud-best' });
  private readonly timer = h('div', { class: 'hud-timer' });
  private readonly strip = h('div', { class: 'strip', role: 'img' });
  private readonly line = s('svg', { class: 'strip-line', 'aria-hidden': 'true' });
  private readonly seam = s('path', { class: 'strip-seam' });
  private readonly gap = h('div', { class: 'strip-gap' });
  private readonly trouble = h('div', { class: 'strip-net', role: 'status' });
  private readonly place = h('div', { class: 'announce', role: 'status' });
  /** Placed by the UI just above the subtitles, so the two never cover each other. */
  readonly prompt = h('div', { class: 'prompt' });
  private readonly rows = new Map<string, Row>();
  private readonly meter = new MoveMeter();
  private h = -1;
  private b = -1;
  private t = -2;
  private tall = 0;
  private placeTimer = 0;
  private asking: 'none' | 'hint' | 'hold' = 'none';
  private touch = matchMedia('(pointer: coarse)').matches;
  private playing = false;

  constructor(pause: () => void) {
    const stop = h('button', { class: 'pause-button', type: 'button', 'aria-label': 'Pause', onclick: pause },
      s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M8 5.5v13M16 5.5v13', stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round' })));
    this.line.append(this.seam);
    this.strip.append(this.line, this.gap);
    this.el = h('div', { class: 'hud', hidden: true },
      h('div', { class: 'hud-corner' }, this.height, this.best, this.timer), stop, this.strip, this.trouble, this.place);
    this.el.classList.toggle('touch', this.touch);
    window.addEventListener('resize', () => { this.tall = 0; });
    window.addEventListener('pointerdown', (e) => {
      if ((e.pointerType === 'touch') === this.touch) return;
      this.touch = !this.touch;
      this.el.classList.toggle('touch', this.touch);
      if (this.asking === 'hint') this.ask('hint');
    }, true);
    window.addEventListener('pointermove', (e) => {
      // iPads have no movementX at all, so a missing one still counts as moving.
      if (!this.playing || prefs.hinted || (e.movementX === 0 && e.movementY === 0 && e.pointerType !== 'touch')) return;
      if (this.meter.move(e.timeStamp, 3)) { setPref('hinted', true); if (this.asking === 'hint') this.ask('none'); }
    }, true);
    document.addEventListener('pointerlockchange', () => this.checkHold());
    document.addEventListener('pointerlockerror', () => this.checkHold());
  }

  setPlaying(on: boolean) {
    this.playing = on;
    this.el.hidden = !on;
    if (!on) return;
    this.tall = 0;
    this.ask(prefs.hinted ? 'none' : 'hint');
    // Give the browser a moment to take the mouse before asking for a click.
    setTimeout(() => this.checkHold(), 700);
  }

  /** The browser can refuse to hold the mouse. Play still works, but a click makes it better. */
  private checkHold() {
    if (!this.playing) return;
    const loose = !this.touch && 'requestPointerLock' in Element.prototype && !document.pointerLockElement;
    if (loose) this.ask('hold');
    else if (this.asking === 'hold') this.ask(prefs.hinted ? 'none' : 'hint');
  }

  private ask(what: 'none' | 'hint' | 'hold') {
    this.asking = what;
    this.prompt.classList.toggle('on', what !== 'none');
    if (what === 'none') return;
    const hand = s('g', { class: 'hint-hand' }, this.touch ? finger() : mouse());
    const tool = s('g', { class: 'hint-tool' }, hammer(48));
    this.prompt.replaceChildren(
      what === 'hint' && s('svg', { viewBox: '-46 -34 172 68', 'aria-hidden': 'true' }, hand, s('g', { transform: 'translate(62 14)' }, tool)) || '',
      h('span', {}, what === 'hold' ? 'Click to hold the mouse' : this.touch ? 'Drag anywhere to swing' : 'Only the mouse matters'));
  }

  announce(title: string) {
    clearTimeout(this.placeTimer);
    this.place.classList.remove('on');
    this.place.replaceChildren(h('span', {}, title), s('svg', { viewBox: '0 0 300 14', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('path', { d: 'M4 8L38 5 61 10 96 4 131 9 158 5 190 10 226 4 251 8 296 5', pathLength: 1 })));
    // Restart the animation even when two names arrive close together.
    void this.place.offsetWidth;
    this.place.classList.add('on');
    this.placeTimer = window.setTimeout(() => { this.place.classList.remove('on'); this.place.replaceChildren(); }, 5600);
  }

  update(d: HudData) {
    if (!this.playing) return;
    const m = wholeMetres(d.height), b = wholeMetres(d.best), t = prefs.timer ? Math.floor(d.time) : -1;
    if (m !== this.h) { this.h = m; say(this.height, `${m} m`); }
    if (b !== this.b) { this.b = b; say(this.best, `best ${b} m`); }
    if (t !== this.t) { this.t = t; say(this.timer, t < 0 ? '' : clock(t)); }
    this.friends(d);
  }

  private friends(d: HudData) {
    say(this.trouble, d.net === 'reconnecting' || d.net === 'connecting' ? 'Looking for your friends' : d.net === 'full' ? 'That room is full. You are climbing alone.' : '');
    this.trouble.classList.toggle('brief', d.net === 'full');
    // Friends who dropped out have no true height, so only the friends panel lists them.
    let count = 0, dirty = !this.tall;
    for (const c of d.climbers) {
      if (!c.online && !c.me) continue;
      count++;
      const r = this.rows.get(c.id);
      if (!r || r.now.name !== c.name || r.now.color !== c.color || r.now.finished !== c.finished || r.at !== wholeMetres(c.height)) dirty = true;
    }
    const show = count > 1;
    if (this.strip.hidden === show) { this.strip.hidden = !show; dirty = true; }
    if (show ? dirty || count !== this.rows.size : this.rows.size) this.drawStrip(show ? d.climbers.filter((c) => c.online || c.me) : []);
  }

  private drawStrip(list: Friend[]) {
    const tall = (this.tall = this.strip.clientHeight || 1), y = (m: number) => (1 - Math.min(1, Math.max(0, m / TOP))) * tall;
    for (const [id, r] of this.rows) if (!list.some((c) => c.id === id)) { r.el.remove(); r.dot.remove(); this.rows.delete(id); }
    if (!list.length) return;
    this.line.setAttribute('viewBox', `0 0 14 ${tall}`);
    if (this.line.childElementCount < 3) this.line.prepend(s('path', { class: 'strip-rock' }), s('path', { class: 'strip-notch' }));
    // A slightly crooked line, so it reads as a mountainside and not a progress bar.
    const bend = (v: number) => 7 + Math.sin(v * 0.045) * 2.2;
    let rock = `M${bend(0)} 0`, notch = '';
    for (let v = 6; v <= tall; v += 6) rock += `L${bend(v).toFixed(1)} ${v}`;
    for (const sec of LEVEL.sections.slice(1)) { const v = y(sec.fromY - LEVEL.baseY); notch += `M${bend(v) - 4} ${v.toFixed(1)}h8`; }
    this.line.children[0]!.setAttribute('d', rock);
    this.line.children[1]!.setAttribute('d', notch);

    const spots = list.map((c) => y(c.height)), room = tall < 300 ? 19 : 25;
    const labels = spread(spots, room, 0, tall);
    list.forEach((c, i) => {
      let r = this.rows.get(c.id);
      if (!r) {
        const name = h('span', { class: 'who' }), m = h('b', {}), mark = h('i', {});
        r = { el: h('div', { class: 'strip-row' }, name, m, mark), name, m, mark, dot: s('circle', { r: 4.5, cx: 7 }), at: -1, label: NaN, now: { ...c, name: '\0', color: -1 } };
        this.rows.set(c.id, r);
        this.strip.append(r.el);
        this.line.append(r.dot);
      }
      if (r.now.name !== c.name) say(r.name, c.me ? 'You' : shownName(c.name));
      if (r.now.color !== c.color || r.now.finished !== c.finished || !r.mark.firstChild) {
        r.mark.replaceChildren(c.finished ? bell() : pot(glaze(c.color)));
        r.dot.setAttribute('fill', glaze(c.color));
      }
      r.el.classList.toggle('me', c.me);
      const at = wholeMetres(c.height);
      if (r.at !== at) say(r.m, String(at));
      r.at = at;
      r.now = { ...c };
      if (r.label !== labels[i]) { r.label = labels[i]!; r.el.style.transform = `translateY(${labels[i]!.toFixed(1)}px)`; }
      r.dot.style.transform = `translate(${(bend(spots[i]!) - 7).toFixed(1)}px,${spots[i]!.toFixed(1)}px)`;
    });

    const g = widestGap(list.map((c) => c.height));
    const wide = !!g && g.metres >= 2;
    this.gap.hidden = this.seam.toggleAttribute('hidden', !wide);
    if (wide) {
      const a = spots[g.upper]!, z = spots[g.lower]!;
      let d = `M${bend(a).toFixed(1)} ${a.toFixed(1)}`;
      for (let v = a + 9, k = 1; v < z - 4; v += 9 + (k % 3) * 4, k++) d += `L${(bend(v) + ((k * 7) % 5) * 1.3 - 2.6).toFixed(1)} ${v.toFixed(1)}`;
      this.seam.setAttribute('d', `${d}L${bend(z).toFixed(1)} ${z.toFixed(1)}`);
      say(this.gap, metres(g.metres));
      this.gap.style.transform = `translateY(${((a + z) / 2).toFixed(1)}px)`;
    }
    this.strip.setAttribute('aria-label', list.map((c) => `${c.me ? 'You' : shownName(c.name)} ${metres(c.height)}${c.finished ? ', finished' : ''}`).join('. '));
  }
}
