import type { Piece, Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, box, decor, disc, poly, rest } from '../shapes.ts';

const A = JOINTS[5]!, B = JOINTS[6]!;

/** The dangling girder: a point `u` metres along it and `v` above its top face. */
const G = { x: 13.7, y: 65.25, a: 0.35, len: 3.2 };
const girder = (u: number, v: number): [number, number] => [G.x + Math.cos(G.a) * u - Math.sin(G.a) * v, G.y + Math.sin(G.a) * u + Math.cos(G.a) * v];
const onGirder = (...uv: number[]) => { const f: number[] = []; for (let i = 0; i < uv.length; i += 2) f.push(...girder(uv[i]!, uv[i + 1]!)); return f; };

const pieces: Piece[] = [
  // Way up to the cab.
  box('crane-grating', 7.5, 61.94, 1.2, 0.12, { look: 'tc-grating', surface: 'metal', depth: 1.2 }),
  poly('crane-rail', [8.02, 61.95, 8.1, 61.95, 8.12, 62.48, 7.72, 62.5, 7.72, 62.43, 8.04, 62.41], { look: 'tc-rail', surface: 'metal', depth: 0.07 }),
  poly('crane-cab', [8.7, 62.35, 10.1, 62.25, 10.55, 63.0, 10.35, 63.98, 8.7, 63.98], { look: 'tc-cab', surface: 'metal', depth: 1.5 }),
  poly('crane-cabroof', [8.55, 63.94, 11.05, 63.94, 11.05, 64.08, 8.6, 64.12], { look: 'tc-cabroof', surface: 'metal', depth: 1.7 }),
  poly('crane-beacon', [8.7, 64.05, 8.96, 64.05, 8.93, 64.24, 8.83, 64.31, 8.73, 64.24], { look: 'tc-beacon', surface: 'glass', depth: 0.24 }),
  bar('crane-mirror', 10.45, 63.3, 11.0, 63.42, 0.08, { look: 'tc-mirror', surface: 'metal', depth: 0.08 }),

  // Parked hook block. The rope falls sit in front of and behind the climber.
  poly('crane-block', [11.95, 66.75, 12.85, 66.75, 12.95, 67.1, 12.8, 67.65, 12.0, 67.65, 11.85, 67.1], { look: 'tc-block', surface: 'metal', depth: 0.7 }),
  poly('crane-hook', [
    12.52, 66.8, 12.5, 66.05, 12.42, 65.6, 12.2, 65.36, 11.92, 65.33, 11.7, 65.5, 11.62, 65.92, 11.77, 65.98, 11.86, 65.68, 11.98, 65.56, 12.13, 65.6, 12.24, 65.8, 12.28, 66.2, 12.26, 66.8,
  ], { look: 'tc-hook', surface: 'metal', depth: 0.22 }),

  // The load it dropped, still slung under the hook. A missed swing slides down it and back to the cello.
  bar('crane-dropped-beam', 15.3, 60.7, 9.7, 58.1, 0.24, { look: 'girder', surface: 'metal', depth: 0.6, seed: 16 }),

  // Girder left hanging. The ribs are the only thing that stops you sliding off the low end.
  poly('crane-girder', onGirder(0, -0.34, G.len, -0.34, G.len, 0, 0, 0), { look: 'tc-girder', surface: 'metal', depth: 0.6 }),
  poly('crane-rib1', onGirder(0.42, -0.05, 0.5, -0.05, 0.5, 0.14, 0.42, 0.14), { look: 'tc-rib', surface: 'metal', depth: 0.6 }),
  poly('crane-rib2', onGirder(1.72, -0.05, 1.8, -0.05, 1.8, 0.14, 1.72, 0.14), { look: 'tc-rib', surface: 'metal', depth: 0.6 }),
  poly('crane-rib3', onGirder(2.42, -0.05, 2.5, -0.05, 2.5, 0.14, 2.42, 0.14), { look: 'tc-rib', surface: 'metal', depth: 0.6 }),

  // The sling that came off its low end.
  bar('crane-sling', 14.12, 65.1, 14.16, 64.12, 0.08, { look: 'tc-chain', surface: 'metal', depth: 0.08 }),
  disc('crane-ring', 14.17, 63.98, 0.17, { look: 'tc-ring', surface: 'metal', depth: 0.07, sides: 12 }),

  // Somebody hung a plank from it. A swing off the hook that comes up short can still land here.
  // Without it a practised player made this crossing one time in seven, and there is no other way up.
  box('crane-seat', 13.625, 63.6, 1.25, 0.1, { look: 'plank', depth: 0.8, seed: 19 }),

  // The jib. Round its tip and up on top.
  poly('crane-jib-root', [4.6, 68.55, 5.2, 68.3, 9.2, 68.32, 9.2, 69.26, 4.6, 69.36], { look: 'tc-jib', surface: 'metal', depth: 1 }),
  poly('crane-jib-mid', [9.1, 68.32, 13.0, 68.28, 13.0, 69.12, 9.1, 69.26], { look: 'tc-jib', surface: 'metal', depth: 1 }),
  poly('crane-jib-tip', [12.9, 68.28, 14.9, 68.34, 16.1, 68.62, 16.1, 69.0, 12.9, 69.12], { look: 'tc-jib', surface: 'metal', depth: 1 }),
  poly('crane-winch', [12.0, 69.1, 13.15, 69.06, 13.1, 69.62, 12.8, 69.82, 12.35, 69.84, 12.05, 69.62], { look: 'tc-winch', surface: 'metal', depth: 0.8 }),
  // Buffer at the end of the jib: the last thing to pull on when you come round the tip.
  poly('crane-jib-stop', [15.95, 68.95, 16.08, 68.95, 16.07, 69.2, 15.97, 69.2], { look: 'tc-rib', surface: 'metal', depth: 0.8 }),
  bar('crane-floodlight', 6.5, 69.25, 6.56, 70.7, 0.13, { look: 'tc-floodlight', surface: 'metal', depth: 0.13 }),
  bar('crane-lamp', 16.05, 68.7, 16.6, 68.64, 0.1, { look: 'tc-spike', surface: 'metal', depth: 0.1 }),
  poly('crane-lamp-tip', [16.52, 68.6, 16.63, 68.6, 16.62, 68.82, 16.54, 68.82], { look: 'tc-rib', surface: 'metal', depth: 0.12 }),

  // Scaffold under the clock. The lower board catches a slip that drifts right. Straight down past its end is still a long way.
  bar('crane-low-board', 17.5, 66.11, 20.1, 66.16, 0.12, { look: 'plank', depth: 0.9, seed: 17 }),
  bar('crane-low-board-2', 20.0, 66.24, 21.35, 66.28, 0.12, { look: 'plank', depth: 0.9, seed: 18 }),
  bar('crane-putlog', 17.45, 70.72, 19.4, 70.2, 0.09, { look: 'pipe', surface: 'metal', depth: 0.09, opts: { material: 'rust' } }),
  bar('crane-plank', 17.15, 70.83, 20.3, 70.92, 0.12, { look: 'plank', depth: 0.9 }),
  poly('crane-plank-toe', [20.18, 70.9, 20.28, 70.9, 20.27, 71.2, 20.20, 71.2], { look: 'plank', surface: 'wood', depth: 0.85 }),
  // A scaffold upright, stood on the low board. It stops a push off the landing from becoming a flight.
  bar('crane-upright', 21.18, 66.0, 21.14, 73.3, 0.11, { look: 'pipe', surface: 'metal', depth: 0.11, opts: { material: 'rust' } }),
  poly('crane-landing', [17.0, 72.55, 18.5, 72.55, 18.92, 72.78, 18.92, 73.0, 17.0, 73.0], { look: 'tc-landing', surface: 'stone', depth: 2 }),
  // Something to hook on the way up, and it stops a pot rolling off the end once it is there.
  poly('crane-landing-kerb', [18.82, 72.95, 18.92, 72.95, 18.91, 73.2, 18.83, 73.2], { look: 'tc-rib', surface: 'metal', depth: 1.6 }),
];

export const section: Section = {
  id: 'crane',
  name: 'The Crane',
  fromY: A[1],
  pieces,
  decor: [
    decor('tc-mast', 9.3, 52.4, { z: -2.9, opts: { h: 16.8 } }),
    decor('tc-head', 9.3, 69.2, { z: -2.4 }),
    decor('tc-counterweight', 5.35, 68.4, { z: -1.25 }),
    decor('tc-ropes', 12.4, 67.6, { z: -0.2, opts: { h: 0.75 } }),
    decor('tc-seatropes', 13.625, 63.65, { z: -0.3 }),
    decor('tc-hoist', 15.95, 66.11, { z: -0.36, opts: { dx: -0.5, dy: 2.5 } }),
    decor('tc-scaffold', 17.1, 58.6, { z: -3.9, seed: 1, opts: { w: 5, h: 14 } }),
    decor('tc-bucket', 14.0, 60.4, { z: -3.6, rot: 0.2, scale: 1.3 }),
    decor('tc-blocks', 11.4, 57.2, { z: -3.8, seed: 2 }),
    decor('tc-blocks', 15.4, 55.8, { z: -4.2, seed: 3 }),
    decor('tc-sign', 9.3, 60.75, { z: -2.05, scale: 1.3 }),
    decor('wd-bunting', 8.9, 72.0, { z: -2.0, opts: { dx: -4.6, dy: -2.4, sag: 0.4 } }),
  ],
  route: [
    rest(A[0], A[1]),
    at(5.6, 61.5, 0.6),
    rest(7.3, 62.42, 0.5),
    at(8.2, 63.9, 0.7),
    rest(10.45, 64.5, 0.5),
    at(11.5, 64.1, 0.5),
    at(12.9, 64.7, 0.5),
    rest(...girder(0.85, 0.47), 0.5),
    rest(...girder(2.85, 0.47), 0.5),
    at(17.0, 68.1, 0.6),
    at(16.8, 69.6, 0.6),
    rest(15.6, 69.44, 0.5),
    at(16.9, 70.8, 0.7),
    rest(17.8, 71.34, 0.5),
    at(19.45, 72.2, 0.7),
    rest(B[0], B[1]),
  ],
};
