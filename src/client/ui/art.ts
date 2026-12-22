import { h, s } from './dom.ts';

let uid = 0;
const POT = 'M9 4H31Q33 4 33 6.5 33 9 30.5 10C34.5 13 37.5 20 37.5 26 37.5 34 33 39 28 41H12C7 39 2.5 34 2.5 26 2.5 20 5.5 13 9.5 10 7 9 7 6.5 7 4 9 4Z';
const POT_CRACK = 'M25 10l-4 6 5 5-5 6 4 5-2 9M26 21l5 1.5 3-2M21 27l-6 1.5';

/** A glazed pot with a gold repair, in any glaze colour. Decorative, so hidden from screen readers. */
export function pot(color: string, cls = 'pot') {
  const id = `pot${uid++}`;
  return s('svg', { class: cls, viewBox: '0 0 40 45', 'aria-hidden': 'true' },
    s('clipPath', { id }, s('path', { d: POT })),
    s('path', { d: POT, fill: color, stroke: '#fff3d6', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }),
    s('g', { 'clip-path': `url(#${id})` },
      s('path', { d: 'M40 6V45H14C28 42 33 30 29 10L33 4Z', fill: '#1a1024', opacity: 0.28 }),
      s('path', { d: POT_CRACK, fill: 'none', stroke: '#f3c04e', 'stroke-width': 1.7, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M8.5 17C6.5 21 6.3 26 7.5 30', fill: 'none', stroke: '#fff', 'stroke-width': 2.6, 'stroke-linecap': 'round', opacity: 0.65 }),
      s('path', { d: 'M9 6.3H22', stroke: '#fff', 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: 0.5 })));
}

export const bell = (cls = 'bell') => s('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
  s('path', { d: 'M12 2.5a2 2 0 0 1 2 2c3 1 4.5 3.6 4.5 7 0 4 1.2 5.2 2.5 6.5H3c1.3-1.3 2.5-2.5 2.5-6.5 0-3.4 1.5-6 4.5-7a2 2 0 0 1 2-2Z', fill: '#f3c04e', stroke: '#6b4310', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }),
  s('path', { d: 'M9.5 19.5a2.5 2.5 0 0 0 5 0Z', fill: '#6b4310' }));

/** The hammer lying along +x from the hands at 0,0. `len` is where the middle of the head sits. */
export const hammer = (len: number, k = 1) => s('g', {},
  s('path', { d: `M${-14 * k} 0H${len}`, stroke: '#3a2415', 'stroke-width': 6.5 * k, 'stroke-linecap': 'round' }),
  s('path', { d: `M${-14 * k} 0H${len}`, stroke: '#d8923f', 'stroke-width': 4 * k, 'stroke-linecap': 'round' }),
  s('path', { d: `M${len - 5 * k} ${-11 * k}h${10 * k}l${1.5 * k} ${4 * k}v${14 * k}l${-1.5 * k} ${4 * k}h${-10 * k}l${-1.5 * k} ${-4 * k}v${-14 * k}Z`, fill: '#8d949c', stroke: '#2b2130', 'stroke-width': 1.6 * k, 'stroke-linejoin': 'round' }),
  s('path', { d: `M${len - 3 * k} ${-8 * k}v${16 * k}`, stroke: '#d5dade', 'stroke-width': 2 * k, 'stroke-linecap': 'round' }));

/** The gardener from the waist up, sitting in a pot. Shoulder at 0,0. One unit is 1/36 m. */
export const gardener = (color: string) => s('g', {},
  s('path', { d: 'M-9 12V-1Q-9-9 0-9 9-9 9-1V12Z', fill: '#cdb591', stroke: '#2b2130', 'stroke-width': 1.5 }),
  s('circle', { cx: 0, cy: -15, r: 6.5, fill: '#d99a74', stroke: '#2b2130', 'stroke-width': 1.5 }),
  s('path', { d: 'M-11-17Q0-20 11-17L7-19Q6-25 0-25-6-25-7-19Z', fill: '#c99a45', stroke: '#2b2130', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }),
  s('g', { transform: 'translate(-15.5 6) scale(.78)' }, s('path', { d: POT, fill: color, stroke: '#2b2130', 'stroke-width': 2, class: 'pad-pot' }), s('path', { d: POT_CRACK, fill: 'none', stroke: '#f3c04e', 'stroke-width': 2, 'stroke-linejoin': 'round' })));

export const mouse = () => s('g', {},
  s('rect', { x: -13, y: -20, width: 26, height: 40, rx: 13, fill: '#fff6e0', stroke: '#2b2130', 'stroke-width': 2.5 }),
  s('path', { d: 'M0-20V-4M-13-4H13', stroke: '#2b2130', 'stroke-width': 2 }),
  s('path', { d: 'M-22-7l-6 7 6 7M22-7l6 7-6 7', fill: 'none', stroke: '#fff6e0', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

export const finger = () => s('g', {},
  s('circle', { cx: 0, cy: -13, r: 11, fill: 'none', stroke: '#fff6e0', 'stroke-width': 2.5, opacity: 0.8 }),
  s('path', { d: 'M-5 19V-12a5 5 0 0 1 10 0V2l9 3q4 1.5 3 6l-3 11H-3l-9-11q-2-4 2-5Z', fill: '#fff6e0', stroke: '#2b2130', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));

/** Small repeatable random numbers, so the lettering breaks the same way every time. */
function dice(seed: number) {
  let a = seed;
  return () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
}

const FACE = '"Rammetto One", "Arial Black", sans-serif';

/**
 * The game's name as dipped pottery: raw clay letters, teal glaze that ran a
 * little before it set, and gold where the letters broke and were mended.
 */
export function lettering(title: string): HTMLElement {
  const box = h('h1', { class: 'lettering', 'aria-label': title });
  const draw = () => box.replaceChildren(glazed(title));
  draw();
  void document.fonts?.load(`100px ${FACE}`, title).then(draw, () => {});
  return box;
}

function glazed(title: string) {
  const n = uid++, rnd = dice(47 + title.length * 7);
  const pen = document.createElement('canvas').getContext('2d');
  if (pen) pen.font = `100px ${FACE}`;
  const lines = title.split(/\s+/).filter(Boolean), step = 103, top = 94;
  const H = top + (lines.length - 1) * step + 32;
  let W = 0;
  const rows = lines.map((line, row) => {
    const from = 14 + row * 30, base = top + row * step, xs: number[] = [], ys: number[] = [], turn: number[] = [];
    let x = from;
    for (const c of line) {
      xs.push(Math.round(x));
      ys.push(Math.round(base + (rnd() - 0.5) * 7));
      turn.push(Math.round((rnd() - 0.5) * 7));
      x += (pen?.measureText(c).width ?? 70) + 4;
    }
    W = Math.max(W, Math.ceil(x + 14));
    return { line, xs, ys, turn, base, from, to: x };
  });

  const defs = s('defs', {}, s('linearGradient', { id: `k${n}`, x1: 0, y1: 0, x2: W, y2: H, gradientUnits: 'userSpaceOnUse' },
    ...['#ffe9a3', '#e0a02c', '#fff0b8', '#d8952a', '#ffe9a3'].map((c, i) => s('stop', { offset: i / 4, 'stop-color': c }))));

  const groups = rows.map((a, row) => {
    const id = `${n}-${row}`, gold = `url(#k${n})`;
    const word = (extra: Record<string, unknown> = {}, dx = 0, dy = 0) =>
      s('text', { x: a.xs.map((v) => v + dx).join(' '), y: a.ys.map((v) => v + dy).join(' '), rotate: a.turn.join(' '), 'font-size': 100, 'font-family': FACE, ...extra }, a.line);

    // Lower edge of the glaze: a slow wave with a few runs.
    const edge = a.base - 14;
    let pour = `M${a.to + 30} ${a.base - 130}V${edge}`;
    for (let x = a.to + 30; x > a.from - 30;) {
      const w = 14 + rnd() * 18, run = rnd() > 0.62 ? 9 + rnd() * 7 : -3 + rnd() * 6;
      pour += `C${x - w * 0.15} ${edge + run} ${x - w * 0.85} ${edge + run} ${x - w} ${edge}`;
      x -= w;
    }
    pour += `V${a.base - 130}Z`;

    // Breaks run from the top of a word to its foot, with a few short side cracks.
    let breaks = '', hairs = '';
    const count = Math.max(1, Math.round((a.to - a.from) / 190));
    for (let i = 0; i < count; i++) {
      const lean = rnd() > 0.5 ? 1 : -1;
      let x = a.from + ((i + 0.3 + rnd() * 0.35) * (a.to - a.from)) / count, y = a.base - 92;
      breaks += `M${x.toFixed(1)} ${y}`;
      while (y < a.base + 12) {
        x += lean * (rnd() * 26 - 6);
        y += 12 + rnd() * 14;
        breaks += `L${x.toFixed(1)} ${y.toFixed(1)}`;
        if (rnd() > 0.62) hairs += `M${x.toFixed(1)} ${y.toFixed(1)}l${(-lean * (12 + rnd() * 16)).toFixed(1)} ${(4 + rnd() * 8).toFixed(1)}l${(-lean * (8 + rnd() * 14)).toFixed(1)} ${(rnd() * 8 - 7).toFixed(1)}`;
      }
    }
    const line = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
    defs.append(
      s('linearGradient', { id: `g${id}`, x1: 0, y1: a.base - 84, x2: 0, y2: a.base, gradientUnits: 'userSpaceOnUse' },
        s('stop', { offset: 0, 'stop-color': '#4fb0ac' }), s('stop', { offset: 0.45, 'stop-color': '#237880' }), s('stop', { offset: 1, 'stop-color': '#15505c' })),
      s('clipPath', { id: `t${id}` }, word()),
      s('clipPath', { id: `p${id}` }, s('path', { d: pour })),
      s('mask', { id: `m${id}`, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, s('rect', { width: W, height: H, fill: '#fff' }), word({ fill: '#000' }, 2.2, 4)));
    return s('g', {},
      word({ fill: '#1d1220', stroke: '#1d1220', 'stroke-width': 13, 'stroke-linejoin': 'round', opacity: 0.32 }, 3, 11),
      ...[8, 6, 4].map((d) => word({ fill: '#7c3823', stroke: '#7c3823', 'stroke-width': 8, 'stroke-linejoin': 'round' }, 0, d)),
      word({ fill: '#f0d3ac', stroke: '#f0d3ac', 'stroke-width': 8, 'stroke-linejoin': 'round' }),
      word({ fill: '#c8734c' }),
      s('g', { 'clip-path': `url(#t${id})` },
        s('path', { d: pour, fill: '#0d3a42', transform: 'translate(0 3)', opacity: 0.55 }),
        s('path', { d: pour, fill: `url(#g${id})` }),
        s('path', { d: hairs, stroke: gold, 'stroke-width': 2.6, ...line }),
        s('path', { d: breaks, stroke: '#5b3510', 'stroke-width': 7, opacity: 0.6, ...line }),
        s('path', { d: breaks, stroke: gold, 'stroke-width': 4.8, ...line })),
      s('g', { 'clip-path': `url(#p${id})` }, word({ fill: '#e9fffb', opacity: 0.7, mask: `url(#m${id})` })));
  });
  const end = rows.at(-1);
  if (end) {
    const tool = hammer(92, 2.1);
    tool.setAttribute('transform', `translate(${end.to + 92} ${end.base + 6}) rotate(-146)`);
    groups.push(tool);
    W = Math.max(W, Math.ceil(end.to + 130));
  }
  return s('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, defs, ...groups);
}
