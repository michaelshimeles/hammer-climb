import type { Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, decor, poly, rest } from '../shapes.ts';

const A = JOINTS[8]!, B = JOINTS[9]!;

export const section: Section = {
  id: 'belltower',
  name: 'The Bell Tower',
  fromY: A[1],
  pieces: [
    // Footing: a leaning rock that carries the tower out over nothing.
    poly('tower-spur', [2.4, 99.9, 2.6, 97.4, 1.2, 98.2, -0.6, 98.6, -2.3, 99.4, -2.95, 100.2, -3.03, 100.95, 1.6, 100.95, 2.4, 100.6], { look: 'granite', depth: 3.4, seed: 101 }),
    poly('tower-floor', [-3.06, 100.85, 2.3, 100.85, 2.3, 101.3, 0.6, 101.32, -0.7, 101.28, -3.06, 101.3], { look: 'masonry', depth: 3, seed: 102 }),
    poly('tower-buttress', [2.2, 99.95, 3.0, 99.95, 3.0, 100.95, 2.75, 101.35, 2.2, 101.5], { look: 'masonry', depth: 1.6, seed: 103 }),

    // Right-hand wall with its window.
    poly('tower-wall-right', [1.55, 101.2, 2.3, 101.2, 2.3, 102.6, 1.55, 102.6], { look: 'masonry', depth: 3, seed: 104 }),
    poly('tower-sill-right', [1.4, 102.55, 2.5, 102.55, 2.55, 102.72, 2.45, 102.8, 1.4, 102.8], { look: 'dressed', depth: 3.2, seed: 105 }),

    // The keep above the windows, one broken lump of masonry.
    poly('tower-keep', [1.55, 105.0, 2.3, 105.0, 2.35, 113.4, -3.0, 113.4, -3.0, 108.2, -2.2, 108.2, -1.8, 108.7, -0.9, 109.0, 0.1, 108.9, 1.0, 108.3, 1.5, 107.2], { look: 'masonry', depth: 3, seed: 106 }),

    // Broken stair, then the left-hand wall and window.
    poly('tower-stair', [0.55, 102.7, 0.55, 103.0, 0.15, 103.0, 0.15, 103.32, -0.25, 103.32, -0.25, 103.64, -0.65, 103.64, -0.65, 103.96, -1.1, 103.96, -1.1, 103.6, -0.5, 103.0, 0.1, 102.6], { look: 'dressed', depth: 1.8, seed: 107 }),
    poly('tower-wall-left', [-3.0, 101.2, -2.25, 101.2, -2.25, 105.75, -3.0, 105.75], { look: 'masonry', depth: 3, seed: 108 }),
    poly('tower-sill-left', [-3.15, 105.7, -2.1, 105.7, -2.1, 105.95, -3.15, 105.95], { look: 'dressed', depth: 3.2, seed: 109 }),

    poly('tower-rubble', [0.75, 101.25, 1.6, 101.25, 1.6, 101.85, 1.15, 101.78, 0.85, 101.55], { look: 'rubble', depth: 1.4, seed: 118 }),
    poly('tower-fallen-block', [-2.3, 101.25, -1.75, 101.25, -1.6, 101.5, -1.85, 101.72, -2.3, 101.68], { look: 'rubble', depth: 1.2, seed: 119 }),

    // Outside, over the drop.
    poly('tower-gargoyle-low', [-2.95, 105.0, -2.95, 105.72, -4.4, 105.66, -4.65, 105.9, -4.75, 106.15, -4.95, 105.95, -5.35, 105.8, -5.4, 105.55, -5.05, 105.45, -4.4, 105.2, -3.6, 104.9], { look: 'gargoyle', depth: 0.7, seed: 110 }),
    bar('tower-scaffold-low', -6.1, 107.85, -4.5, 107.99, 0.14, { depth: 1.2, seed: 111 }),
    poly('tower-string-course', [-3.3, 108.8, -2.95, 108.7, -2.95, 109.05, -3.3, 109.0], { look: 'dressed', depth: 3.2, seed: 112 }),
    poly('tower-gargoyle-high', [-2.95, 109.5, -2.95, 110.17, -3.85, 110.13, -4.02, 110.37, -4.15, 110.57, -4.3, 110.37, -4.68, 110.25, -4.73, 110.0, -4.42, 109.9, -3.88, 109.7, -3.45, 109.4], { look: 'gargoyle', depth: 0.7, seed: 113 }),
    bar('tower-scaffold-high', -6.35, 112.15, -4.8, 112.27, 0.14, { depth: 1.2, seed: 114 }),

    // The lowest board catches a slip off the scaffold. A wild swing still clears it, and then it is a long way down.
    bar('tower-scaffold-foot', -7.6, 104.65, -5.55, 104.45, 0.14, { depth: 1.2, seed: 126 }),
    // An upright outside the low boards. It catches a slow swing. A fast or high one still goes over.
    bar('tower-upright', -6.42, 107.2, -6.41, 108.85, 0.11, { look: 'plank', depth: 0.11, seed: 127 }),
    bar('tower-toeboard-low', -6.04, 107.87, -5.99, 108.27, 0.07, { depth: 1.1, seed: 121 }),
    bar('tower-toeboard-high', -6.27, 112.17, -6.24, 112.4, 0.07, { depth: 1.1, seed: 122 }),
    // A timber stub for the bold: hook it from the high gargoyle and skip the last board.
    poly('tower-putlog', [-3.42, 112.22, -2.95, 112.18, -2.95, 112.36, -3.4, 112.4], { look: 'plank', surface: 'wood', depth: 0.3, seed: 123 }),
    poly('tower-corbel', [-3.0, 112.95, -2.95, 113.38, -3.36, 113.62, -3.3, 113.4, -3.16, 113.2], { look: 'dressed', depth: 0.7, seed: 124 }),
    poly('tower-hood', [2.25, 104.9, 2.5, 104.98, 2.56, 105.12, 2.25, 105.28], { look: 'dressed', depth: 2.6, seed: 125 }),

    // Belfry.
    poly('tower-belfry-floor', [-3.35, 114, -3.4, 113.75, -3.0, 113.35, 2.4, 113.35, 3.7, 113.6, 3.75, 114], { look: 'dressed', depth: 3.6, seed: 115 }),
    poly('bell', [1.05, 114.35, 2.95, 114.35, 2.87, 114.62, 2.62, 114.98, 2.5, 115.5, 2.36, 115.88, 2.0, 116.08, 1.64, 115.88, 1.5, 115.5, 1.38, 114.98, 1.13, 114.62], { look: 'bell', surface: 'metal', depth: 1.9 }),
    poly('tower-belfry-pillar', [3.2, 113.95, 3.7, 113.95, 3.7, 116.6, 3.2, 116.6], { look: 'masonry', depth: 1.2, seed: 116 }),
    poly('tower-pillar-cap', [3.1, 116.55, 3.8, 116.55, 3.88, 116.75, 3.6, 116.9, 3.45, 117.15, 3.3, 116.9, 3.02, 116.75], { look: 'dressed', depth: 1.4, seed: 120 }),
    poly('tower-headstock', [1.5, 116.05, 3.7, 116.05, 3.8, 116.5, 1.4, 116.5], { look: 'beam', surface: 'wood', depth: 0.6, seed: 117 }),
  ],
  decor: [
    // Inside the ruin.
    decor('backwall', -0.35, 101.3, { z: -1.75, seed: 2, opts: { width: 5.2, height: 7.6, sill: 2.9, spring: 5 } }),
    decor('pointedarch', -0.35, 106.3, { z: -1.5, opts: { width: 1.75 } }),
    decor('lantern', -1.2, 101.3, { z: -1.1 }),
    decor('hanglantern', 0.2, 108.85, { z: -0.6, opts: { length: 1.1 } }),
    decor('bellrope', 0.75, 108.5, { z: -0.9, opts: { length: 5.6 } }),
    decor('stones', 0.1, 101.32, { z: 0.5, seed: 4, opts: { material: 'sandstone' } }),
    decor('ivy', 2.0, 108.6, { z: 0.3, seed: 2, opts: { length: 2.2 } }),
    decor('ivy', -2.65, 105.7, { z: 1.45, seed: 5, opts: { length: 2.6 } }),
    decor('pottedplant', -2.62, 105.95, { z: -1.0, seed: 3, opts: { tint: '#ff9ab0' } }),
    decor('pottedplant', 1.75, 102.8, { z: -1.1, seed: 5, opts: { pot: '#7ad0c8' } }),

    // Scaffold frame. It stands behind the boards, clear of the climb.
    decor('pole', -5.95, 103.9, { z: -0.75, opts: { height: 10.8, lash: 3.85 } }),
    decor('pole', -7.3, 103.9, { z: -0.75, opts: { height: 3.3, lash: 0.6 } }),
    decor('pole', -5.7, 104.35, { z: -0.7, rot: 1.57, opts: { height: 1.8 } }),
    decor('pole', -7.3, 106.9, { z: -0.85, rot: -0.82, opts: { height: 1.95 } }),
    decor('pole', -5.8, 107.5, { z: -0.6, rot: 1.57, opts: { height: 0.8 } }),
    decor('pole', -5.8, 108.65, { z: -0.6, rot: 1.57, opts: { height: 0.8 } }),
    decor('pole', -4.72, 105.9, { z: -0.75, opts: { height: 7.6, lash: 2.0 } }),
    decor('pole', -5.95, 105.6, { z: -0.95, rot: -0.36, opts: { height: 3.2 } }),
    decor('pole', -4.72, 109.4, { z: -0.95, rot: 0.38, opts: { height: 3.3 } }),
    decor('pole', -2.9, 107.75, { z: -0.7, rot: 1.57, opts: { height: 3.3 } }),
    decor('pole', -2.9, 112.05, { z: -0.7, rot: 1.57, opts: { height: 3.4 } }),
    decor('streamer', -6.05, 114.6, { z: -0.7, seed: 1, opts: { length: 1.7, tint: '#ff8a5c' } }),
    decor('streamer', -4.75, 113.4, { z: -0.7, seed: 2, opts: { length: 1.2, tint: '#ffd27a' } }),
    decor('bucket', -5.75, 107.95, { z: -0.35 }),
    decor('hanglantern', -5.0, 112.3, { z: -0.35, opts: { length: 0.4 } }),

    // Face of the keep.
    decor('rosewindow', -0.35, 111.2, { z: 0.29, opts: { r: 1.15 } }),
    decor('course', -0.33, 109.5, { z: 0.22, opts: { width: 5.1 } }),
    decor('course', -0.33, 113.0, { z: 0.22, opts: { width: 5.1 } }),
    decor('bunting', -5.95, 114.6, { z: -0.8, opts: { dx: 3.25, dy: 1.75, sag: 0.45 } }),

    // Belfry: columns and arches stand behind, open to the morning.
    decor('column', -2.7, 114, { z: -1.35, opts: { height: 2.5 } }),
    decor('column', 0.05, 114, { z: -1.35, opts: { height: 2.5 } }),
    decor('column', 3.3, 114, { z: -1.35, opts: { height: 2.5 } }),
    decor('pointedarch', -1.32, 116.5, { z: -1.35, opts: { width: 2.6, broken: 0.55 } }),
    decor('pointedarch', 1.68, 116.5, { z: -1.35, opts: { width: 3.1 } }),
    decor('glory', 2.0, 115.4, { z: -1.2 }),
    decor('blossom', -1.75, 114, { z: -1.75, seed: 2, opts: { height: 2.5 } }),
    decor('streamer', 1.55, 116.1, { z: 0.36, seed: 3, opts: { length: 1.1, width: 0.14, tint: '#ffd27a' } }),
    decor('streamer', 2.5, 116.1, { z: 0.36, seed: 4, opts: { length: 1.3, width: 0.14, tint: '#ff8a5c' } }),
    decor('pottedplant', -2.35, 114, { z: -0.8, seed: 1, opts: { pot: '#7ad0c8', tint: '#ffe08a' } }),
    decor('pottedplant', -0.55, 114, { z: -1.0, seed: 2, opts: { tint: '#ffa0b4' } }),
    decor('pottedplant', -0.95, 114, { z: -0.8, seed: 7, scale: 0.8, opts: { pot: '#b49ae0', tint: '#fff0c0' } }),
    decor('lantern', 0.72, 114, { z: -0.95 }),
    decor('flowers', -1.5, 114, { z: -0.7, seed: 3, opts: { tint: '#ffd890' } }),
    decor('grass', -2.95, 114, { z: -0.6, seed: 3 }),
    decor('dove', 3.35, 117.13, { z: 0, rot: 0, seed: 1 }),
    decor('dove', 2.3, 116.5, { z: 0.1, seed: 2 }),
    decor('dove', -0.6, 117.6, { z: -2.2, seed: 1, opts: { fly: true, radius: 3.2 } }),
    decor('dove', 0.6, 118.3, { z: -2.6, seed: 3, opts: { fly: true, radius: 2.4 } }),
    decor('dove', -4.8, 107.2, { z: -2.8, seed: 2, opts: { fly: true, radius: 2.2 } }),
  ],
  route: [
    rest(A[0], A[1]),
    at(2.9, 102.0),
    rest(2.0, 103.22, 0.5),
    rest(-0.8, 104.38, 0.5),
    at(-1.7, 105.8),
    rest(-2.7, 106.37, 0.5),
    rest(-3.8, 106.12, 0.5),
    at(-4.1, 107.6),
    rest(-5.2, 108.37, 0.5),
    at(-5.2, 110.0),
    rest(-3.95, 110.59, 0.7),
    at(-4.2, 112.1),
    rest(-5.4, 112.71, 0.5),
    at(-3.6, 113.9),
    at(-2.3, 114.42),
    rest(B[0], B[1]),
  ],
};
