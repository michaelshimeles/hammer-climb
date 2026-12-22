import type { Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, decor, poly, rest } from '../shapes.ts';

const A = JOINTS[2]!, B = JOINTS[3]!;

/** Inside a bottle kiln. One shaft, a few bricks, and the floor. */
export const section: Section = {
  id: 'flue',
  name: 'The Flue',
  fromY: A[1],
  pieces: [
    // Kiln walls in section. Left one is thick at the top because its second flue is capped off.
    poly('kiln-left', [
      16.85, 23.4, 17.7, 23.4, 17.95, 23.9, 18.5, 24.55, 18.95, 25.1, 19.12, 26.5, 19.3, 28.2, 19.42, 30, 19.7, 32, 19.98, 33.7, 20.02, 34.0,
      17.85, 34.0, 17.85, 33.6, 18.0, 33.4, 17.95, 30.5, 17.75, 28, 17.3, 26, 16.9, 24.6,
    ], { look: 'kiln-wall', surface: 'brick', depth: 2.4, seed: 61 }),
    poly('kiln-right', [
      22.75, 24.3, 23.65, 24.2, 23.7, 25, 23.45, 27, 23.15, 29, 23.0, 33.9, 23.15, 34.1, 23.1, 34.9, 22.4, 34.95, 22.32, 33.6, 22.02, 31.5, 21.74, 29, 21.62, 27, 21.78, 25.8, 22.25, 25.0,
    ], { look: 'kiln-wall', surface: 'brick', depth: 2.4, seed: 62 }),

    poly('saggars', [21.25, 20.9, 22.3, 20.9, 22.28, 22.3, 21.28, 22.33], { look: 'saggars', surface: 'brick', depth: 1.1, seed: 63 }),
// A damper plate jammed across the draught. Tilted enough that a falling pot slides off it, not a hammer.
    bar('damper', 20.14, 23.92, 20.8, 24.24, 0.15, { look: 'damper', surface: 'metal', depth: 2.4 }),
    poly('corbel-1', [18.8, 25.02, 19.62, 25.1, 19.66, 25.34, 18.8, 25.34], { look: 'kiln-brick', surface: 'brick', depth: 0.9, seed: 64 }),
    poly('brick-1', [21.12, 26.6, 21.9, 26.54, 21.9, 26.76, 21.12, 26.84], { look: 'kiln-brick', surface: 'brick', depth: 0.45, seed: 65 }),
    poly('brick-2', [19.0, 27.9, 19.66, 27.96, 19.66, 28.18, 19.0, 28.14], { look: 'kiln-brick', surface: 'brick', depth: 0.45, seed: 66 }),
    poly('brick-3', [21.4, 29.3, 22.1, 29.24, 22.1, 29.46, 21.4, 29.54], { look: 'kiln-brick', surface: 'brick', depth: 0.45, seed: 67 }),
    poly('corbel-2', [19.3, 30.6, 20.14, 30.68, 20.18, 30.92, 19.3, 30.92], { look: 'kiln-brick', surface: 'brick', depth: 0.9, seed: 68 }),
    poly('rung', [21.68, 32.42, 22.4, 32.32, 22.4, 32.46, 21.7, 32.56], { look: 'flue-rung', surface: 'metal', depth: 0.5, seed: 70 }),

    // Barely there. Enough for a hammer, not for a pot.
    poly('nib-1', [21.95, 25.04, 22.6, 25.0, 22.6, 25.22, 21.93, 25.25], { look: 'kiln-brick', surface: 'brick', depth: 0.4, seed: 74 }),
    poly('nib-2', [19.2, 29.12, 19.52, 29.14, 19.52, 29.32, 19.2, 29.32], { look: 'kiln-brick', surface: 'brick', depth: 0.4, seed: 75 }),
    poly('nib-3', [21.8, 30.9, 22.2, 30.86, 22.2, 31.06, 21.8, 31.1], { look: 'kiln-brick', surface: 'brick', depth: 0.4, seed: 76 }),
    poly('nib-4', [19.6, 32.9, 20.02, 32.94, 20.02, 33.12, 19.6, 33.1], { look: 'kiln-brick', surface: 'brick', depth: 0.4, seed: 77 }),

    // Floor of the chamber.
    poly('rubble', [17.5, 20.9, 18.45, 20.9, 18.4, 21.1, 18.1, 21.28, 17.7, 21.22], { look: 'kiln-brick', surface: 'brick', depth: 0.9, seed: 78 }),

    // Yard behind the kiln, so a fall down the far side lands somewhere with a way back in.
    poly('yard-bricks', [24.9, 20.78, 26.2, 20.78, 26.2, 21.55, 25.95, 21.8, 25.0, 21.78], { look: 'brick-stack', surface: 'brick', depth: 1.1, seed: 79 }),
    poly('yard-barrel', [27.25, 20.78, 27.95, 20.78, 28.06, 21.4, 27.95, 21.92, 27.25, 21.92, 27.14, 21.4], { look: 'yard-barrel', surface: 'wood', depth: 0.8, seed: 80 }),
    poly('yard-jar', [23.95, 20.78, 24.25, 20.78, 24.42, 21.2, 24.3, 21.5, 23.9, 21.5, 23.78, 21.2], { look: 'terracotta', surface: 'brick', depth: 0.6, seed: 81 }),
    poly('quarry-right-1', [29.3, 20.6, 50, 20.6, 50, 27.0, 29.0, 27.0, 29.1, 24], { look: 'quarry', depth: 5, seed: 71 }),
    poly('quarry-right-2', [28.7, 26.8, 70, 26.8, 70, 40, 41.5, 40], { look: 'quarry', depth: 5, seed: 72 }),
    poly('quarry-5', [-60, 18.8, -13.2, 18.8, -34.5, 40, -60, 40], { look: 'quarry', depth: 5, seed: 73 }),
  ],
  decor: [
    decor('kiln-back', 0, 0, { z: 0, seed: 5 }),
    decor('light-shaft', 0, 0, { z: 0 }),
    decor('nest-pots', 18.42, 34.0, { z: -1.0, seed: 6, scale: 0.85 }),
    decor('stones', 19.7, 20.95, { z: 0.9, seed: 7, opts: { material: 'brick' } }),
    decor('bucket', 18.75, 21.0, { z: -0.7, rot: 0.04 }),
    decor('wall-weeds', 17.05, 23.45, { z: 0.6, seed: 8, rot: 1.3 }),
    decor('wall-weeds', 17.95, 34.0, { z: -0.5, seed: 9 }),
    decor('wall-weeds', 22.8, 34.95, { z: 0, seed: 10 }),
    decor('fern', 23.3, 20.88, { z: -0.7, seed: 11 }),
    // The yard nobody is meant to see unless they fall into it.
    decor('ware-rack', 25.4, 20.88, { z: -1.5, seed: 12, opts: { width: 1.8 } }),
    decor('ware-rack', 28.2, 20.88, { z: -1.7, seed: 13, opts: { width: 1.3 } }),
    decor('kick-wheel', 26.8, 20.88, { z: -1.2, seed: 14 }),
    decor('hanglantern', 24.3, 24.2, { z: -0.9, opts: { length: 0.5 } }),
    decor('grass', 24.5, 20.82, { z: 0.8, seed: 15, scale: 0.8 }),
    decor('flowers', 26.7, 20.8, { z: 1.0, seed: 16, scale: 0.7 }),
    decor('ivy', 29.1, 26.6, { z: 0.8, seed: 17, scale: 1.6, opts: { length: 2.2 } }),
  ],
  route: [
    rest(A[0], A[1]), rest(21.8, 22.73), at(20.5, 24.7), rest(19.46, 25.77), at(20.6, 27.4), at(20.4, 28.8), at(20.8, 30.1), rest(20.02, 31.35),
    at(21.1, 33.1), at(20.4, 34.5), rest(B[0], B[1]),
  ],
};
