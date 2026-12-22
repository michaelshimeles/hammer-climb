import { mkdirSync } from 'node:fs';
import { Sim } from '../src/shared/sim.ts';
import type { Piece, Vec2 } from '../src/shared/types.ts';
import { filmSvg, savePng, type Frame } from './film.ts';
const box = (id: string, x0: number, y0: number, x1: number, y1: number): Piece => ({ id, look: 'rock', surface: 'stone', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Vec2[] });
const pieces = [box('g', -30, -2, 30, 0), box('ledge', 2, 0, 6, 1.6), box('hi', -6, 2.6, -3, 3.0)];
const run = (x: number, y: number, moves: [number, number, number][], every = 12) => {
  const s = new Sim({ pieces, spawn: [x, y] }); const fr: Frame[] = []; let k = 0; let apex = y;
  const snap = () => { const [cx, cy] = s.cursor(); fr.push({ ...s.pose(), cx, cy }); };
  for (const [tx, ty, t] of moves) {
    const n = Math.max(1, Math.round(t * 120)); const [cx, cy] = s.cursor();
    for (let i = 0; i < n; i++) { if (k++ % every === 0) snap(); s.step((tx - cx) / n, (ty - cy) / n); apex = Math.max(apex, s.pose().y); }
  }
  snap(); const q = s.pose(); console.log('apex', (apex - y).toFixed(2), 'end', q.x.toFixed(2), q.y.toFixed(2), 'a', q.a.toFixed(2)); return fr;
};
const v = { x0: -2, y0: -0.3, x1: 5, y1: 5 };
mkdirSync('.artifacts', { recursive: true });
await savePng([
  filmSvg(pieces, run(-10, 0.42, [[0.5, 0.2, .2], [0.35, -0.55, .2], [0.02, -1.86, .1], [0.02, -1.86, 1]]), { x0: -13, y0: -0.3, x1: -7, y1: 4.7 }),
  filmSvg(pieces, run(-10, 0.42, [[0.5, 0.2, .2], [0.35, -0.55, .2], [0.02, -1.86, .6], [0.02, -1.86, 1]]), { x0: -13, y0: -0.3, x1: -7, y1: 4.7 }),
  filmSvg(pieces, run(1.0, 0.42, [[0.4, 1.4, .3], [1.3, 1.3, .2], [1.35, 0.95, .2], [1.2, 0.1, .5], [1.2, 0.1, .5]]), v),
  filmSvg(pieces, run(1.0, 0.42, [[0.4, 1.4, .3], [1.3, 1.3, .2], [1.35, 0.95, .2], [1.2, 0.1, .5], [0.8, -0.9, .5], [-0.4, -0.9, .4], [0, 1, .3], [0, 1, .5]]), v),
], '.artifacts/feel.png');
