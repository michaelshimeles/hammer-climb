import type { Piece, Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, box, decor, disc, poly, rest } from '../shapes.ts';

const A = JOINTS[4]!, B = JOINTS[5]!;

/** Right half of the cello body, as (along the neck, across) pairs from the bottom up. */
const CELLO_HALF: [number, number][] = [
  [-1.7, 0.3], [-1.55, 0.68], [-1.2, 0.92], [-0.8, 0.94], [-0.48, 0.8], [-0.34, 0.84], [-0.1, 0.58], [0.2, 0.5], [0.5, 0.6], [0.62, 0.72], [0.8, 0.7], [1.15, 0.72], [1.42, 0.52], [1.6, 0.24],
];
const CELLO = { x: 8.7, y: 52.15, a: 1.69 };
/** A point on the cello: `u` up its neck, `v` to its right. */
const cello = (u: number, v: number): [number, number] => [
  CELLO.x + Math.cos(CELLO.a) * u + Math.sin(CELLO.a) * v,
  CELLO.y + Math.sin(CELLO.a) * u - Math.cos(CELLO.a) * v,
];
const onCello = (uv: [number, number][]) => uv.flatMap(([u, v]) => cello(u, v));

const pieces: Piece[] = [
  // Grand piano on its side. Its legs stick out over the drop.
  poly('orchestra-piano', [2.98, 45.98, 4.14, 45.98, 4.68, 52.1, 3.53, 52.2], { look: 'op-piano', surface: 'wood', depth: 1.8, seed: 1 }),
  poly('orchestra-leg1', [3.4, 48.02, 3.4, 48.42, 2.2, 48.26, 2.2, 48.0], { look: 'op-leg', surface: 'wood', depth: 0.34, seed: 2 }),
  disc('orchestra-castor1', 2.14, 48.14, 0.17, { look: 'op-castor', surface: 'metal', depth: 0.24, sides: 10 }),
  poly('orchestra-leg2', [3.6, 50.22, 3.6, 50.6, 2.42, 50.69, 2.42, 50.45], { look: 'op-leg', surface: 'wood', depth: 0.34, seed: 3 }),
  disc('orchestra-castor2', 2.36, 50.6, 0.17, { look: 'op-castor', surface: 'metal', depth: 0.24, sides: 10 }),
  // The lid is propped open on the far side and the tuba sits in the V.
  poly('orchestra-lid', [4.08, 46.02, 4.26, 45.86, 7.98, 49.72, 7.83, 49.9], { look: 'op-lid', surface: 'wood', depth: 1.7 }),
  poly('orchestra-tuba', [
    4.7, 52.7, 4.7, 52.94, 4.86, 52.93, 5.2, 52.36, 5.48, 51.82, 5.78, 51.42, 6.12, 51.28, 6.45, 51.38, 6.72, 51.8, 6.97, 52.45, 7.28, 53.2, 7.43, 53.27, 7.47, 53.04,
    7.22, 52.5, 7.12, 51.9, 7.28, 51.2, 7.36, 50.4, 7.2, 49.6, 6.78, 48.8, 6.2, 48.16, 5.6, 47.78, 5.08, 47.78, 4.72, 48.2, 4.54, 48.9, 4.5, 49.6, 4.6, 50.6, 4.76, 51.5, 4.86, 52.2,
  ], { look: 'op-tuba', surface: 'metal', depth: 1.7 }),

  // Cello, with its bow pushed through behind the strings.
  poly('orchestra-cello', onCello([...CELLO_HALF, ...CELLO_HALF.map(([u, v]): [number, number] => [u, -v]).reverse()]), { look: 'op-cello', surface: 'wood', depth: 0.7, opts: { x: CELLO.x, y: CELLO.y, a: CELLO.a } }),
  poly('orchestra-neck', onCello([[1.4, 0.17], [4.9, 0.13], [4.9, -0.13], [1.4, -0.17]]), { look: 'op-neck', surface: 'wood', depth: 0.3 }),
  disc('orchestra-scroll', ...cello(5.28, -0.12), 0.34, { look: 'op-scroll', surface: 'wood', depth: 0.42, sides: 12 }),
  bar('orchestra-peg1', ...cello(4.72, 0.1), ...cello(4.66, 0.52), 0.11, { look: 'op-peg', t2: 0.16, depth: 0.12 }),
  bar('orchestra-peg2', ...cello(4.9, -0.1), ...cello(4.96, -0.42), 0.11, { look: 'op-peg', t2: 0.16, depth: 0.12 }),
  bar('orchestra-bow', 7.12, 55.52, 9.8, 55.3, 0.13, { look: 'op-bow', depth: 0.16 }),

  // Percussion, hung over the piano.
  disc('orchestra-bassdrum', 5.2, 56.0, 0.96, { look: 'op-bassdrum', surface: 'fabric', depth: 0.95, sides: 22 }),
  poly('orchestra-triangle', [3.78, 57.94, 3.78, 58.05, 2.68, 58.05, 3.15, 58.88, 3.45, 58.4, 3.54, 58.46, 3.15, 59.1, 2.49, 57.94], { look: 'op-triangle', surface: 'metal', depth: 0.11 }),
  box('orchestra-tom', 1.72, 55.82, 1.36, 0.84, { look: 'op-tom', surface: 'fabric', depth: 1.3, rot: 0.1 }),

  // Music stand: the lip is all that holds you.
  poly('orchestra-desk', [0.18, 56.9, 0.26, 56.93, 0.31, 57.16, 0.24, 57.18, 0.17, 57.04, -1.12, 57.56, -1.16, 57.46], { look: 'op-desk', surface: 'metal', depth: 0.9 }),
  poly('orchestra-stand', [-0.52, 53.9, -0.43, 53.9, -0.43, 57.22, -0.52, 57.26], { look: 'op-pole', surface: 'metal', depth: 0.09 }),

  // Tips a pot that falls off the left side back onto the balcony, instead of onto the slide.
  bar('orchestra-gangplank', -3.0, 53.35, 0.6, 51.0, 0.16, { depth: 1.4, seed: 15 }),

  // Organ loft. Pipes at the left end, the next rest on top.
  poly('orchestra-loft', [0.88, 59.1, 1.3, 58.98, 5.6, 59.2, 6.0, 59.42, 6.0, 60.0, 0.88, 60.0], { look: 'op-loft', surface: 'wood', depth: 1.8 }),
  ...([[0.44, 0.86, 58.4, 59.24], [0.88, 1.36, 58.95, 60.22], [1.38, 1.98, 58.92, 60.98], [2.0, 2.46, 58.96, 60.62], [2.48, 2.84, 59, 60.3]] as const).map(([x0, x1, y0, y1], i) =>
    poly(`orchestra-pipe${i + 1}`, [x0 + 0.1, y0, x1 - 0.1, y0, x1, y0 + 0.36, x1, y1, x0, y1 - 0.05, x0, y0 + 0.36], { look: 'op-pipe', surface: 'metal', depth: x1 - x0, seed: i })),
  poly('orchestra-metronome', [5.18, 59.95, 6.0, 59.95, 5.76, 61.05, 5.44, 61.05], { look: 'op-metronome', surface: 'wood', depth: 0.7 }),
];

export const section: Section = {
  id: 'orchestra',
  name: 'The Orchestra Pit',
  fromY: A[1],
  pieces,
  decor: [
    // The hall that all this fell out of.
    decor('op-curtain', -3.6, 59.6, { z: -4.4, seed: 1, opts: { w: 4.4, h: 11.5, pull: 0.55 } }),
    decor('op-curtain', 6.2, 60.4, { z: -4.8, seed: 2, opts: { w: 4.6, h: 9, pull: -0.35, tint: '#7c3438' } }),
    decor('op-rank', -0.4, 60.0, { z: -3.0, seed: 3, opts: { n: 11, h: 5.2 } }),
    decor('op-rank', 5.2, 53.6, { z: -3.9, seed: 4, opts: { n: 9, h: 5.6 } }),
    decor('op-harp', 0.2, 50.0, { z: -3.4, rot: 0.16, seed: 5, scale: 1.25 }),
    decor('op-case', 9.6, 47.2, { z: -3.7, rot: -0.24, seed: 6, scale: 1.2, opts: { tint: '#7a5c54' } }),
    decor('op-case', 11.2, 49.4, { z: -3.6, rot: 0.3, seed: 7, scale: 1.1, opts: { tint: '#5c6a70' } }),
    decor('op-case', 7.0, 45.4, { z: -4.3, rot: 0.1, seed: 8, scale: 1.4, opts: { kind: 1, tint: '#6a5a4a' } }),
    decor('op-case', 0.0, 47.6, { z: -4.3, rot: -0.12, seed: 9, scale: 1.3, opts: { kind: 1, tint: '#5a5058' } }),
    decor('op-horn', -0.9, 54.7, { z: -3.6, rot: 0.4 }),
    decor('op-horn', 10.2, 58.0, { z: -4.0, rot: -0.9, scale: 1.3 }),
    decor('op-horn', 2.5, 48.0, { z: -3.4, rot: 2.2 }),
    decor('op-cymbal', 2.75, 52.9, { z: -3.4, seed: 1, opts: { tilt: 0.42 } }),
    decor('op-cymbal', 10.2, 53.0, { z: -3.6, rot: -0.14, opts: { tilt: -0.3 } }),
    // Slings the loose board hangs from.
    decor('rope', -2.75, 53.2, { z: -0.35, opts: { dx: 0.35, dy: 6.2, sag: 0.02, radius: 0.028 } }),
    decor('rope', 0.3, 51.2, { z: -0.35, opts: { dx: -0.5, dy: 7.6, sag: 0.02, radius: 0.028 } }),
    decor('op-pages', 1.8, 58.0, { z: -1.6, seed: 1, opts: { n: 6, spread: 2.4 } }),
    decor('op-pages', 6.6, 55.4, { z: -1.7, seed: 2, opts: { n: 6, spread: 2.6 } }),
    decor('op-pages', 0.4, 51.6, { z: -1.6, seed: 3, opts: { n: 5, spread: 2.2 } }),
    decor('op-pages', -1.8, 55.6, { z: -1.5, seed: 4, opts: { n: 5, spread: 2.2 } }),
    decor('op-footlight', 1.25, 46.0, { z: -0.75 }),
    decor('op-footlight', 2.05, 46.0, { z: -0.8 }),
    decor('op-footlight', 3.35, 60.0, { z: -0.72 }),
    decor('op-footlight', 4.75, 60.0, { z: -0.72 }),
    decor('op-baton', 4.05, 52.14, { z: -0.5 }),
    decor('crate', 5.6, 47.0, { z: -3.2, rot: 0.2, seed: 3, scale: 1.5, opts: { tint: '#9a8878' } }),
    decor('crate', 1.6, 53.0, { z: -3.8, rot: -0.14, seed: 4, scale: 1.7, opts: { tint: '#9a8878' } }),
    decor('hanglantern', 7.4, 60.2, { z: -2.2, opts: { length: 1.4 } }),
    decor('hanglantern', 0.2, 58.9, { z: -1.9, opts: { length: 1.8 } }),
  ],
  route: [
    rest(A[0], A[1]),
    at(1.6, 48.3, 0.6),
    rest(2.4, 48.76, 0.5),
    at(1.75, 50.8, 0.6),
    rest(2.78, 51.07, 0.5),
    rest(4.0, 52.6, 0.5),
    at(5.0, 53.4, 0.7),
    rest(6.05, 51.75, 0.6),
    at(7.6, 53.8, 0.6),
    at(6.6, 55.2, 0.7),
    at(6.75, 56.1, 0.5),
    rest(7.6, 55.98, 0.45),
    at(7.7, 58.2, 0.7),
    rest(5.2, 57.38, 0.5),
    at(3.5, 56.6, 0.8),
    rest(1.7, 56.68, 0.5),
    at(0.7, 57.4, 0.7),
    rest(-0.5, 57.74, 0.55),
    rest(0.46, 59.68, 0.45),
    at(1.6, 61.4, 0.7),
    rest(B[0], B[1]),
  ],
};
