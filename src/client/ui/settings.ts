import { FEEL, METRES_PER_PIXEL } from '../../shared/config.ts';
import { GLAZES } from '../character/climber.ts';
import { pointerTravel } from '../input.ts';
import type { Settings } from '../save.ts';
import { gardener, hammer, pot } from './art.ts';
import { h, prefs, s, say, setPref } from './dom.ts';
import { SENS_TRACKPAD, sensToSlider, sliderToSens } from './format.ts';

export const NAME_MAX = 16;
const GLAZE_NAMES = ['Teal', 'Brick', 'Mustard', 'Cobalt', 'Moss', 'Plum', 'Cream', 'Ink'];
export type Change = (patch: Partial<Settings>) => void;

let ids = 0;

/** Name box used on the settings, friends and invite screens. */
export function nameField(value: string, change: Change, label = 'Your name') {
  const id = `name${ids++}`;
  let timer = 0;
  const input = h('input', { id, class: 'write', type: 'text', maxlength: NAME_MAX, autocomplete: 'nickname', spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Write it here' });
  input.value = value;
  const send = () => { clearTimeout(timer); change({ name: input.value.trim() }); };
  input.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(send, 500); });
  input.addEventListener('change', send);
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), input), input, send };
}

function slider(label: string, value: number, text: (v: number) => string, change: (v: number) => void) {
  const id = `range${ids++}`, out = h('output', { for: id });
  const input = h('input', { id, type: 'range', min: 0, max: 100, step: 1 });
  let timer = 0;
  const show = () => {
    say(out, text(input.valueAsNumber));
    input.setAttribute('aria-valuetext', out.textContent);
    input.style.setProperty('--at', `${input.value}%`);
  };
  const set = (v: number) => { input.value = String(Math.round(v)); show(); };
  // Applying settings writes to disk and touches the renderer, so a drag sends a few updates, not hundreds.
  input.addEventListener('input', () => { show(); timer ||= window.setTimeout(() => { timer = 0; change(input.valueAsNumber); }, 80); });
  input.addEventListener('change', () => { clearTimeout(timer); timer = 0; change(input.valueAsNumber); });
  set(value);
  return { el: h('div', { class: 'field range' }, h('label', { for: id }, label), out, input), set };
}

function tick(label: string, on: boolean, change: (on: boolean) => void) {
  const box = h('input', { type: 'checkbox', checked: on });
  box.addEventListener('change', () => change(box.checked));
  return h('label', { class: 'tick' }, box, h('span', {}, label));
}

function choice<T extends string>(legend: string, options: [T, string][], value: T, change: (v: T) => void) {
  const name = `choice${ids++}`;
  return h('fieldset', { class: 'choice' }, h('legend', {}, legend), h('div', { class: 'choices' }, ...options.map(([v, label]) => {
    const r = h('input', { type: 'radio', name, value: v, checked: v === value });
    r.addEventListener('change', () => change(v));
    return h('label', {}, r, h('span', {}, label));
  })));
}

/** A tiny copy of the hammer that answers the mouse exactly as the real one does. */
class Pad {
  readonly el: SVGSVGElement;
  sensitivity = 1;
  private readonly tool = hammer(40, 0.62);
  private readonly body = s('g', {});
  private cx = 1.1;
  private cy = 0.6;
  private a = 0.5;
  private r = 1.2;
  private live = false;
  private last: { id: number; x: number; y: number } | null = null;

  constructor() {
    this.el = s('svg', { class: 'pad', viewBox: '-130 -74 260 124', role: 'img', 'aria-label': 'Practice hammer. Move the mouse to try the speed.' },
      s('path', { d: 'M-600 38H-130Q-90 34-40 37T60 36 130 38H600V80H-600Z', class: 'pad-soil' }), this.body, s('g', { class: 'pad-tool' }, this.tool));
    const travel = pointerTravel();
    window.addEventListener('pointermove', (e) => {
      if (!this.live) return;
      if (e.pointerType !== 'touch') this.move(...travel(e));
      else if (this.last?.id === e.pointerId) {
        this.move(e.clientX - this.last.x, e.clientY - this.last.y);
        this.last = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    });
    this.el.addEventListener('pointerdown', (e) => { this.last = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.el.setPointerCapture(e.pointerId); });
    this.draw();
  }

  color(c: string) { this.body.replaceChildren(gardener(c)); }

  start() {
    if (this.live) return;
    this.live = true;
    const loop = () => {
      if (!this.live) return;
      const want = Math.atan2(this.cy, this.cx), len = Math.min(FEEL.reachMax, Math.max(FEEL.reachMin, Math.hypot(this.cx, this.cy)));
      const turn = Math.atan2(Math.sin(want - this.a), Math.cos(want - this.a));
      if (Math.abs(turn) > 0.002 || Math.abs(len - this.r) > 0.002) { this.a += turn * 0.3; this.r += (len - this.r) * 0.3; this.draw(); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() { this.live = false; }

  private move(dx: number, dy: number) {
    const k = METRES_PER_PIXEL * this.sensitivity;
    this.cx += dx * k;
    this.cy -= dy * k;
    const far = Math.hypot(this.cx, this.cy) / FEEL.reachMax;
    if (far > 1) { this.cx /= far; this.cy /= far; }
  }

  private draw() {
    this.tool.setAttribute('transform', `rotate(${((-this.a * 180) / Math.PI).toFixed(2)}) translate(${(this.r * 36 - 40).toFixed(2)} 0)`);
  }
}

export class SettingsPanel {
  readonly el: HTMLElement;
  private readonly pad = new Pad();
  private readonly name: ReturnType<typeof nameField>;

  constructor(settings: Settings, change: Change) {
    const pad = this.pad;
    const speed = slider('Mouse speed', sensToSlider(settings.sensitivity), (v) => `${sliderToSens(v).toFixed(2)}x`, (v) => { pad.sensitivity = sliderToSens(v); change({ sensitivity: pad.sensitivity }); });
    const preset = (v: number) => () => { speed.set(sensToSlider(v)); pad.sensitivity = v; change({ sensitivity: v }); };
    pad.sensitivity = settings.sensitivity;
    pad.color(GLAZES[settings.color % GLAZES.length]!);
    const percent = (v: number) => `${Math.round(v)}%`;
    const volume = (label: string, k: 'master' | 'music' | 'voice' | 'sfx') => slider(label, settings[k] * 100, percent, (v) => change({ [k]: v / 100 })).el;
    this.name = nameField(settings.name, change);

    const pots = h('fieldset', { class: 'pots' }, h('legend', {}, 'Your pot'), h('div', {}, ...GLAZES.map((c, i) => {
      const r = h('input', { type: 'radio', name: 'glaze', value: i, checked: i === settings.color % GLAZES.length, 'aria-label': GLAZE_NAMES[i] ?? `Glaze ${i + 1}` });
      r.addEventListener('change', () => { change({ color: i }); pad.color(c); });
      return h('label', {}, r, pot(c));
    })));

    this.el = h('div', { class: 'settings' },
      h('div', { class: 'half' },
        h('div', { class: 'pad-box' }, pad.el, h('p', {}, h('span', { class: 'for-mouse' }, 'Move the mouse to try it'), h('span', { class: 'for-touch' }, 'Drag here to try it'))),
        speed.el,
        h('div', { class: 'pair' },
          h('button', { class: 'chip', type: 'button', onclick: preset(1) }, 'Mouse'),
          h('button', { class: 'chip', type: 'button', onclick: preset(SENS_TRACKPAD) }, 'Trackpad')),
        this.name.el, pots),
      h('div', { class: 'half' },
        volume('All sound', 'master'), volume('Music', 'music'), volume('Voice', 'voice'), volume('Effects', 'sfx'),
        tick('Subtitles', settings.subtitles, (on) => change({ subtitles: on })),
        tick('Show a timer', prefs.timer, (on) => setPref('timer', on)),
        choice('Picture', [['auto', 'Auto'], ['high', 'High'], ['low', 'Low']], settings.quality, (quality) => change({ quality }))));
  }

  open(settings: Settings) { this.name.input.value = settings.name; this.pad.start(); }
  close() { this.pad.stop(); }
}
