import type { Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, decor, poly, rest, rock } from '../shapes.ts';

const A = JOINTS[7]!, B = JOINTS[8]!;

/** The ladder lies frozen in this slope, foot to top. */
const L0 = [14.35, 91.55] as const, L1 = [17.05, 94.55] as const;
const LEN = Math.hypot(L1[0] - L0[0], L1[1] - L0[1]);
const UX = (L1[0] - L0[0]) / LEN, UY = (L1[1] - L0[1]) / LEN;
/** A point `u` metres up the ladder and `v` metres out from the ice. */
const onLadder = (u: number, v: number) => [L0[0] + UX * u - UY * v, L0[1] + UY * u + UX * v] as const;

const rung = (i: number, u: number, out: number) => {
  const a = onLadder(u - 0.05, -0.12), b = onLadder(u + 0.05, -0.12), c = onLadder(u + 0.04, out), d = onLadder(u - 0.04, out);
  return poly(`falls-rung-${i}`, [...a, ...b, ...c, ...d], { look: 'icerung', surface: 'wood', depth: 0.9 });
};

export const section: Section = {
  id: 'falls',
  name: 'The Frozen Falls',
  fromY: A[1],
  pieces: [
    // Lower catch: a plunge pool frozen solid, stone lip on the left.
    poly('falls-pool', [13.55, 87.8, 14.2, 87.4, 15.2, 87.17, 17, 87.08, 18.8, 87.2, 19.4, 88.6, 19.3, 90.1, 18.4, 90.6, 17.7, 89.8, 17.2, 88.85, 16.7, 88.12, 16.2, 87.9, 14.5, 87.92, 14.05, 88.08, 13.7, 88.11], { look: 'ice', surface: 'ice', depth: 3, seed: 81 }),
    poly('falls-pool-lip', [13.3, 87.9, 13.6, 87.62, 14.1, 87.66, 14.15, 88.02, 13.9, 88.17, 13.5, 88.19], { look: 'granite', depth: 2, seed: 82 }),

    // The spine: ledge under the chute, wall between it and the chute, curtain down to the clock.
    poly('falls-spine', [10.35, 86.02, 10.85, 86.02, 10.95, 87.3, 11.1, 88.6, 11.55, 89.35, 12.3, 89.85, 12.68, 90.08, 12.6, 90.3, 11.9, 90.42, 11.15, 90.54, 10.85, 91.4, 10.95, 93, 11.0, 93.76, 10.22, 93.2, 10.08, 92.4, 10.05, 90.4, 10.2, 88.2], { look: 'ice', surface: 'ice', depth: 2.4, seed: 83 }),
    poly('falls-spine-nub', [12.2, 90.2, 12.75, 89.9, 13.12, 89.95, 13.16, 90.3, 12.85, 90.55, 12.3, 90.6], { look: 'granite', depth: 1.4, seed: 84 }),

    // Embedded ladder on the right-hand cliff.
    poly('falls-cliff', [14.35, 91.55, 14.2, 91.3, 14.6, 90.95, 15.8, 90.6, 17.4, 90.6, 18.4, 90.3, 19.4, 90, 19.7, 92, 19.5, 94.4, 18.3, 94.45, 17.05, 94.55], { look: 'ice', surface: 'ice', depth: 2.8, seed: 85 }),
    ...[0.25, 0.85, 1.42, 2.02, 2.6, 3.2, 3.75].map((u, i) => rung(i, u, [0.17, 0.15, 0.18, 0.12, 0.17, 0.16, 0.15][i]!)),
    poly('falls-seat', [17, 94.5, 17.2, 94.25, 18.9, 94.2, 19.3, 94.9, 19.4, 96.3, 18.9, 96.6, 18.6, 95.9, 18.5, 94.72, 17.4, 94.68], { look: 'granite', depth: 2, seed: 86 }),

    // Hanging slab above the ladder.
    poly('falls-slab', [12.2, 95.6, 12.5, 95.2, 13.4, 95.2, 14.6, 95.45, 15.4, 95.75, 15.5, 96.02, 14.6, 96.2, 13.7, 96.36, 12.6, 96.45], { look: 'ice', surface: 'ice', depth: 2.4, seed: 87 }),
    poly('falls-slab-stone', [12.55, 96.3, 13.75, 96.15, 13.8, 96.5, 13.0, 96.56, 12.6, 96.52], { look: 'granite', depth: 1.8, seed: 88 }),
    poly('falls-slab-branch', [15.2, 95.75, 15.8, 95.95, 16.35, 96.28, 16.42, 96.55, 16.3, 96.55, 16.2, 96.38, 15.7, 96.12, 15.2, 96.0], { look: 'frozenbranch', surface: 'wood', depth: 0.2, seed: 89 }),

    poly('falls-icicle-pool', [16.75, 90.7, 17.2, 90.7, 17.05, 90.2, 16.96, 89.85, 16.88, 90.2], { look: 'icicle', surface: 'ice', depth: 0.4, seed: 61 }),
    poly('falls-icicle-slab-a', [13.2, 95.25, 13.65, 95.3, 13.5, 94.8, 13.4, 94.35, 13.32, 94.8], { look: 'icicle', surface: 'ice', depth: 0.4, seed: 62 }),
    poly('falls-icicle-slab-b', [13.95, 95.35, 14.3, 95.42, 14.2, 95.05, 14.12, 94.75, 14.04, 95.05], { look: 'icicle', surface: 'ice', depth: 0.35, seed: 63 }),

    // The chute: down to the left, round the bend, and out over the clock.
    poly('falls-chute-top', [12.3, 95.7, 11.7, 95.25, 10.5, 94.5, 9.2, 93.65, 7.9, 92.85, 6.9, 92.2, 6.2, 91.6, 6.25, 91.3, 7.2, 91.55, 8.6, 92.3, 10, 93.1, 11.4, 94.1, 12.5, 95.1], { look: 'ice', surface: 'ice', depth: 2.6, seed: 90 }),
    poly('falls-chute-low', [4.4, 90.5, 4.6, 90.1, 5.2, 89.5, 6.1, 89.0, 7.4, 88.5, 8.65, 88.0, 8.7, 87.75, 8.0, 87.4, 6.4, 87.6, 5, 88.0, 4.2, 88.7], { look: 'ice', surface: 'ice', depth: 2.6, seed: 91 }),
    poly('falls-pier', [2.2, 99.6, 2.5, 97.6, 2.3, 95.4, 2.9, 93, 2.8, 90.4, 3.5, 88.6, 4.4, 88.3, 4.5, 90.4, 4.35, 92.4, 4.7, 94.6, 4.5, 97, 4.8, 99.6], { look: 'granite', depth: 3, seed: 92 }),

    // The crossing.
    rock('falls-wedged-stone', 10.7, 97.0, 1.15, 0.95, 5, { look: 'granite', depth: 2.2 }),
    bar('falls-fallen-trunk', 8.72, 98.03, 4.7, 99.1, 0.42, { look: 'frozentrunk', surface: 'wood', depth: 0.62, t2: 0.3, seed: 93 }),
    poly('falls-trunk-stub', [8.2, 98.2, 8.45, 98.15, 8.5, 98.55, 8.36, 98.62], { look: 'frozenbranch', surface: 'wood', depth: 0.16, seed: 94 }),
    poly('falls-trunk-stub-far', [6.3, 98.7, 6.5, 98.65, 6.36, 99.12, 6.24, 99.1], { look: 'frozenbranch', surface: 'wood', depth: 0.14, seed: 96 }),
    poly('falls-top-ledge', [2.2, 99.55, 4.9, 99.5, 5.1, 99.8, 5.0, 100, 2.3, 100], { look: 'granite', depth: 3, seed: 95 }),
  ],
  decor: [
    // The falls themselves, stopped mid drop, behind everything you can touch.
    decor('icefall', 15.8, 97.6, { z: -2.2, seed: 1, opts: { width: 8, height: 9.5, shade: 0.44 } }),
    decor('icefall', 8.6, 99.2, { z: -2.6, seed: 2, opts: { width: 8.5, height: 10, shade: 0.4 } }),
    decor('icefall', 12.2, 100.6, { z: -3.4, seed: 3, opts: { width: 13, height: 13, shade: 0.34 } }),
    decor('icefall', 3.4, 98.6, { z: -2.4, seed: 4, opts: { width: 4, height: 8, shade: 0.4 } }),
    decor('icefall', 7.2, 89.2, { z: -2.0, seed: 5, opts: { width: 5, height: 4.5, shade: 0.4 } }),
    decor('icefall', 16.4, 88.2, { z: -2.1, seed: 6, opts: { width: 5, height: 2.6, shade: 0.44 } }),

    decor('ladderrails', L0[0], L0[1], { z: 0, opts: { dx: L1[0] - L0[0], dy: L1[1] - L0[1] } }),
    decor('icicles', 15.6, 90.7, { z: -1.0, seed: 3, opts: { width: 2.4 } }),
    decor('icicles', 12.0, 90.2, { z: -0.9, seed: 4, opts: { width: 0.9 } }),
    decor('icicles', 14.0, 95.3, { z: -0.95, seed: 5, opts: { width: 2.2 } }),
    decor('icicles', 9.2, 92.9, { z: -0.7, seed: 6, rot: 0.55, opts: { width: 3 } }),
    decor('icicles', 7.2, 87.65, { z: -0.6, seed: 7, opts: { width: 3 } }),
    decor('icicles', 7.0, 98.35, { z: -0.35, seed: 8, rot: -0.26, opts: { width: 2.6 } }),
    decor('icicles', 16.2, 87.4, { z: -0.7, seed: 9, opts: { width: 4 } }),

    decor('snowdrift', 18.2, 94.7, { z: -0.7, seed: 1, opts: { width: 1 } }),
    decor('snowdrift', 4.2, 100, { z: -1, seed: 2, opts: { width: 2 } }),
    decor('snowdrift', 13.2, 96.52, { z: -0.8, seed: 3, opts: { width: 0.9 } }),
    decor('snowfir', 17.9, 97.55, { z: -2.5, seed: 1, opts: { height: 3.2 } }),
    decor('snowfir', 19.35, 97.3, { z: -2.3, seed: 2, opts: { height: 2.3 } }),
    decor('snowfir', 14.5, 97.55, { z: -2.6, seed: 3, opts: { height: 2.8 } }),
    decor('snowfir', 7.4, 99.1, { z: -2.9, seed: 5, opts: { height: 3.4 } }),
    // What the wedged stone is wedged in.
    decor('boulder', 10.75, 96.35, { z: -1.5, seed: 12, opts: { w: 2.0, h: 1.05, d: 2.4, material: 'ice', tint: '#4f6c88' } }),
    decor('rowboat', 8.6, 91.0, { z: -2.55, rot: 0.42, scale: 0.85 }),
    decor('oar', 6.6, 90.4, { z: -2.2, rot: 0.8 }),
    decor('fish', 15.1, 87.9, { z: 0.72, scale: 0.75, rot: 0.1 }),
    decor('fish', 16.4, 87.75, { z: 0.78, scale: 0.6, rot: -0.2, seed: 2 }),
    decor('fish', 17.6, 92.6, { z: 0.74, scale: 0.8, rot: 0.5 }),
    decor('skates', 16.4, 96.35, { z: -0.3, scale: 0.8 }),
    decor('hanglantern', 6.35, 98.62, { z: 0.3, opts: { length: 0.25 } }),
    decor('lantern', 18.25, 94.7, { z: -0.45 }),
    decor('lantern', 2.75, 100, { z: 0.7 }),
    decor('coldlight', 7.2, 91.0, { z: -0.6 }),
    decor('coldlight', 11.2, 93.6, { z: 0.4 }),
    decor('coldlight', 15.6, 89.6, { z: -0.6, opts: { power: 0.5 } }),
  ],
  route: [
    rest(A[0], A[1]),
    at(12.6, 87.9),
    at(13.7, 88.8),
    rest(15.3, 88.35),
    at(13.5, 90.2),
    rest(11.7, 90.92, 0.5),
    at(13.4, 91.7),
    rest(14.7, 92.5),
    at(15.8, 93.8),
    rest(17.35, 95.1),
    at(16.2, 96.7),
    rest(13.2, 96.96, 0.5),
    rest(10.7, 97.9, 0.45),
    at(9.6, 98.6),
    rest(7.7, 98.95),
    at(5.9, 99.6),
    rest(B[0], B[1]),
  ],
};
