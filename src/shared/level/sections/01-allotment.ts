import type { Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, decor, disc, poly, rest } from '../shapes.ts';

const A = JOINTS[0]!, B = JOINTS[1]!;

/**
 * Teaches without saying so: drag along the bed, hop the compost, hook the tree,
 * pull over a boulder, then a zigzag of junk up to the terrace.
 */
export const section: Section = {
  id: 'allotment',
  name: 'The Allotment',
  fromY: A[1],
  pieces: [
    // Ground, and the quarry face that closes the world on the left. Each course of
    // the face leans out over the one below, so there is no ledge to hook.
    poly('allotment-ground', [-26, -5, 31, -5, 31, 0, 7.6, 0.02, 3, 0, -2.2, 0, -4.4, 0.05, -5.6, 0, -9, 0, -11.5, 0.08, -14.6, 0.02, -26, 0], { look: 'garden-bed', depth: 9, seed: 1 }),
    poly('quarry-1', [-28, -1, -14.35, -1, -14.3, 1.8, -14.1, 4.1, -14.5, 4.6, -28, 4.6], { look: 'quarry', depth: 5, seed: 2 }),
    poly('quarry-2', [-28, 3.9, -13.95, 4.0, -13.8, 7.2, -13.65, 9.6, -14.2, 10.2, -28, 10.2], { look: 'quarry', depth: 5.4, seed: 3 }),
    poly('quarry-3', [-28, 9.4, -13.5, 9.5, -13.45, 12.4, -13.2, 14.8, -13.8, 15.3, -28, 15.3], { look: 'quarry', depth: 5, seed: 4 }),

    // Behind the start. Washing Day's slide lands around x = -6, so leave a clear run-out.
    poly('stump', [-3.75, -0.15, -2.8, -0.15, -2.95, 0.3, -3.1, 0.38, -3.6, 0.35], { look: 'garden-stump', surface: 'wood', depth: 0.8, seed: 5 }),

    // First bumps.
    poly('doorstep', [1.75, -0.15, 3.05, -0.15, 2.9, 0.24, 2.5, 0.34, 2.0, 0.27], { look: 'rock', depth: 1.5, seed: 11 }),
    poly('compost', [3.35, -0.15, 6.05, -0.15, 5.85, 0.4, 5.35, 0.8, 4.35, 0.88, 3.75, 0.55], { look: 'compost', surface: 'fabric', depth: 2.4, seed: 12 }),

    // The dead fruit tree.
    poly('tree-trunk', [6.98, -0.2, 7.58, -0.2, 7.46, 0.5, 7.4, 1.3, 7.36, 2.0, 7.2, 2.14, 7.03, 2.02, 7.06, 1.2, 7.08, 0.5], { look: 'fruit-trunk', surface: 'wood', depth: 0.5, seed: 13 }),
    bar('tree-low', 7.2, 1.42, 6.12, 1.9, 0.17, { t2: 0.09, look: 'fruit-branch', seed: 14 }),
    bar('tree-right', 7.25, 1.2, 7.92, 1.58, 0.16, { t2: 0.09, look: 'fruit-branch', seed: 15 }),
    bar('tree-snag', 7.14, 1.9, 6.78, 2.52, 0.14, { t2: 0.08, look: 'fruit-branch', seed: 16 }),

    // Boulders.
    poly('boulder-1', [9.0, -0.15, 11.1, -0.15, 11.0, 1.0, 10.55, 1.46, 9.65, 1.52, 9.18, 1.32, 8.93, 0.7], { look: 'granite', depth: 2.2, seed: 17 }),
    poly('boulder-2', [10.65, -0.15, 13.6, -0.15, 13.7, 2.7, 12.5, 2.82, 11.25, 2.78, 10.92, 2.3, 10.72, 1.2], { look: 'rock', depth: 3, seed: 18 }),
    poly('boulder-wedge', [9.95, 1.2, 10.95, 1.2, 10.95, 1.95, 10.55, 1.86], { look: 'rock', depth: 1.4, seed: 19 }),

    // Tipped wheelbarrow. The pot fits in the tray.
    poly('barrow-tray', [12.75, 3.42, 13.75, 3.3, 14.2, 4.12, 14.08, 4.16, 13.7, 3.78, 12.75, 3.86, 12.46, 4.1, 12.33, 4.08], { look: 'barrow-tray', surface: 'metal', depth: 1.1, seed: 20 }),
    bar('barrow-handle', 12.85, 3.46, 11.96, 3.74, 0.12, { t2: 0.1, look: 'barrow-handle', seed: 21 }),
    disc('barrow-wheel', 13.78, 3.08, 0.36, { look: 'barrow-wheel', surface: 'fabric', depth: 0.18, seed: 22 }),
    bar('barrow-leg', 12.78, 3.5, 12.66, 2.76, 0.09, { look: 'pipe', surface: 'metal', depth: 0.09 }),

    // Shed roof, with a very large watering can on it.
    poly('shed-roof', [7.3, 5.12, 11.18, 4.73, 11.23, 4.93, 7.32, 5.32], { look: 'shed-roof', surface: 'wood', depth: 2.2, seed: 23 }),
    poly('can-body', [7.55, 5.24, 9.12, 5.08, 9.03, 6.36, 8.95, 6.52, 7.77, 6.58, 7.67, 6.46], { look: 'can-body', surface: 'metal', depth: 1.4, seed: 24 }),
    bar('can-spout', 8.95, 5.75, 9.95, 6.5, 0.24, { t2: 0.15, look: 'can-spout', surface: 'metal', depth: 0.22, seed: 25 }),
    poly('can-rose', [9.77, 6.58, 10.05, 6.28, 10.27, 6.54, 9.95, 6.88], { look: 'can-rose', surface: 'metal', depth: 0.42, seed: 26 }),

    // The hill the terrace sits on, hollowed where the barrow is parked.
    poly('hill-foot', [13.3, -0.5, 31, -0.5, 31, 5.4, 14.85, 5.4, 14.25, 4.2, 14.35, 3.2, 13.5, 2.6], { look: 'rock', depth: 4, seed: 27 }),
    poly('hill-shelf', [11.72, 7.36, 12.05, 7.02, 13.1, 6.62, 14.5, 6.1, 14.85, 4.9, 31, 4.9, 31, 8.3, 13.45, 8.3, 13.3, 7.72, 11.92, 7.64], { look: 'rock', depth: 3.2, seed: 28 }),
    poly('terrace', [12.86, 8.8, 13.12, 8.4, 13.5, 7.6, 31, 7.4, 31, 9.0, 13.0, 9.0], { look: 'terrace', depth: 6, seed: 29 }),
    poly('hill-east', [30.4, -1, 50, -1, 50, 14.6, 30.4, 14.6], { look: 'quarry', depth: 4.4, seed: 9 }),
  ],
  decor: [
    // Garden behind the bed, down to the pond.
    decor('shed', 0, 0, { z: 0, seed: 3 }),
    decor('garden-fence', -5.6, 0, { z: -2.3, seed: 4, opts: { width: 3 } }),
    decor('garden-fence', 1.2, 0, { z: -2.5, seed: 9, opts: { width: 1.6 } }),
    decor('bicycle', -3.55, 0, { z: -2, rot: 0.06, seed: 5 }),
    decor('scarecrow', -1.75, 0, { z: -1.75, rot: -0.05, seed: 6, scale: 1.12 }),
    decor('beanpoles', 2.45, 0, { z: -1.75, seed: 7 }),
    decor('sunflowers', 5.9, 0, { z: -2.3, seed: 8 }),
    decor('sunflowers', -6.5, 0, { z: -2.6, seed: 18, scale: 0.9 }),
    decor('cabbages', -0.95, 0, { z: -1.2, seed: 10, opts: { count: 6 } }),
    decor('cabbages', -0.6, -0.02, { z: -2, seed: 11, opts: { count: 5 } }),
    decor('cabbages', -8.9, 0, { z: -1.3, seed: 12, opts: { count: 6 } }),
    decor('bucket', 1.35, 0, { z: -1.1, rot: 0.03 }),
    decor('kite', 6.55, 3.35, { z: -0.62, rot: 0.6 }),
    decor('half-boat', -0.6, -0.45, { z: -5.2, rot: 0.07, seed: 13 }),
    decor('jetty', 4.1, -0.12, { z: -3.1, seed: 14 }),
    decor('pond-reeds', -4.6, -0.35, { z: -3.9, seed: 15, opts: { width: 2.4 } }),
    decor('pond-reeds', 2.2, -0.35, { z: -4, seed: 16, opts: { width: 1.6 } }),
    decor('pond-reeds', 6.6, -0.35, { z: -3.8, seed: 17, opts: { width: 1.8 } }),
    decor('pond-reeds', -9.4, -0.35, { z: -3.9, seed: 19, opts: { width: 3 } }),
    decor('lilies', -2.8, -0.4, { z: -7, seed: 20 }),
    decor('lilies', 2.7, -0.4, { z: -8.5, seed: 21 }),
    decor('lilies', -8, -0.4, { z: -7.5, seed: 22 }),
    // Junk by the shed and boulders.
    decor('barrel', 7.05, 0, { z: -1.75, scale: 1.25, seed: 3 }),
    decor('ladder', 11.0, 0, { z: -1.5, rot: 0.2, scale: 1.7 }),
    decor('crate', 11.6, 2.6, { z: -1.7, rot: 0.08, seed: 4 }),
    decor('ivy', 12.72, 8.75, { z: -0.6, seed: 5, opts: { length: 1.3 } }),
    decor('ivy', 13.6, 6.35, { z: -0.95, seed: 6, opts: { length: 1.7 } }),
    decor('roots', 12.9, 6.6, { z: -0.75, seed: 7, scale: 1.1 }),
    decor('fern', 14.0, 2.72, { z: 0.9, seed: 8, scale: 0.9 }),
    decor('fern', 11.05, 0, { z: 1.25, seed: 9 }),
    decor('mushrooms', 8.7, 0, { z: 0.8, seed: 10, scale: 1.3 }),
    decor('cartwheel', 15.4, 1.5, { z: 2.0, rot: 0.4, seed: 40, scale: 1.3 }),
    decor('old-door', 17.4, 3.0, { z: 2.05, rot: 0.24, seed: 41 }),
    decor('shrub', 14.5, 0, { z: 2.1, seed: 42 }),
    decor('shrub', 15.0, 5.35, { z: 1.8, seed: 43, scale: 0.9 }),
    decor('grass', 13.3, 7.68, { z: -0.9, seed: 11 }),
    // Low things in front of the path.
    decor('grass', -2.4, -0.12, { z: 0.8, seed: 21, scale: 0.8 }),
    decor('grass', 0.75, -0.2, { z: 1.1, seed: 22, scale: 0.75 }),
    decor('flowers', -1.1, -0.28, { z: 1.5, seed: 23, scale: 0.7 }),
    decor('stones', 1.55, -0.12, { z: 0.8, seed: 24 }),
    decor('grass', 3.2, -0.18, { z: 1, seed: 25, scale: 0.7, opts: { dry: true } }),
    decor('flowers', 6.35, -0.25, { z: 1.4, seed: 26, scale: 0.7 }),
    decor('grass', 8.4, -0.12, { z: 0.8, seed: 27, scale: 0.7 }),
    decor('grass', -4.9, -0.2, { z: 1.1, seed: 28, scale: 0.8, opts: { dry: true } }),
    decor('flowers', -7.6, -0.25, { z: 1.4, seed: 29, scale: 0.7 }),
    decor('stones', -9.8, -0.15, { z: 0.9, seed: 30 }),
    // The quarry face.
    decor('ivy', -14.0, 6.4, { z: 0.8, seed: 31, scale: 1.6, opts: { length: 2.4 } }),
    decor('ivy', -13.8, 11.5, { z: 0.9, seed: 32, scale: 1.8, opts: { length: 2.2 } }),
    decor('fern', -14.4, 0, { z: 0.9, seed: 33, scale: 1.4 }),
  ],
  route: [
    rest(A[0], A[1]), at(2.4, 0.78), rest(4.85, 1.27), at(6.3, 1.7), at(7.2, 2.62), rest(9.85, 1.93),
    rest(11.6, 3.21), rest(13.21, 4.25), rest(10.65, 5.42), at(10.1, 7.15), rest(8.4, 6.97), at(10.3, 7.55), rest(12.35, 8.08), rest(B[0], B[1]),
  ],
};
