import type { Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, box, decor, poly, rest } from '../shapes.ts';

const A = JOINTS[1]!, B = JOINTS[2]!;

/** A palm house that slid off its own foundations. Zigzag of hooks, right, left, right. */
export const section: Section = {
  id: 'greenhouse',
  name: 'The Broken Greenhouse',
  fromY: A[1],
  pieces: [
    // The cliff the glasshouse leans on, and the quarry face carried up on the left.
    poly('cliff-foot', [19.75, 8.6, 23.6, 8.6, 24.1, 10.4, 23.2, 12.2, 21.6, 12.8, 20.55, 12.5, 20.35, 11.9, 19.7, 11.55], { look: 'granite', depth: 4.6, seed: 41 }),
    poly('cliff-toe', [22.9, 8.6, 31, 8.6, 31, 13.6, 26.6, 14.0, 23.9, 13.0, 22.4, 11.4], { look: 'rock', depth: 3.4, seed: 42 }),
    poly('cliff-belly', [20.55, 12.2, 22.4, 11.9, 24.8, 12.9, 25.3, 15.4, 23.6, 17.0, 21.2, 16.9, 20.5, 16.9, 20.35, 16.05, 19.55, 15.64, 19.4, 15.2, 20.3, 14.2], { look: 'rock', depth: 4, seed: 43 }),
    poly('cliff-shoulder', [24.0, 13.0, 31, 12.8, 31, 17.6, 26.2, 18.4, 23.7, 17.2, 24.4, 15.2], { look: 'slate', depth: 5, seed: 38, opts: { tint: '#dccbb8' } }),
    poly('cliff-brow', [20.5, 16.7, 23.2, 16.3, 24.9, 18.0, 24.3, 20.6, 17.6, 20.6, 18.4, 19.5, 19.3, 18.6, 20.25, 17.1], { look: 'granite', depth: 4.4, seed: 39 }),
    poly('cliff-back', [23.4, 17.4, 31, 17.0, 31, 20.6, 23.2, 20.6], { look: 'rock', depth: 3.6, seed: 37 }),
    poly('kiln-floor', [17.0, 20.62, 17.35, 20.3, 23.7, 20.3, 23.7, 21.0, 17.04, 21.0], { look: 'kiln-floor', surface: 'brick', depth: 4.4, seed: 44 }),
    poly('yard', [23.4, 20.3, 31, 20.3, 31, 20.88, 23.4, 20.88], { look: 'terrace', depth: 4.6, seed: 36 }),
    poly('cliff-east', [30.4, 14.2, 50, 14.2, 50, 20.88, 30.4, 20.88], { look: 'quarry', depth: 4.2, seed: 35 }),
    poly('quarry-4', [-28, 14.6, -13.1, 14.7, -13.0, 18.6, -13.4, 19.3, -20.6, 26.8, -28, 26.8], { look: 'quarry', depth: 5.4, seed: 45 }),

    // Ground floor.
    poly('dwarf-wall', [15.05, 8.9, 15.45, 8.9, 15.45, 9.5, 15.28, 9.72, 15.05, 9.66], { look: 'dwarf-wall', surface: 'brick', depth: 1.1, seed: 46 }),
    // First taste of glass: a fallen pane bridging the gap, just too steep to sit on.
    bar('pane-2', 15.4, 9.62, 16.46, 10.02, 0.09, { look: 'greenhouse-pane', surface: 'glass', depth: 1, seed: 57 }),
    poly('potting-bench', [16.45, 8.9, 18.4, 8.9, 18.45, 10.12, 16.38, 10.12], { look: 'potting-bench', surface: 'wood', depth: 1.3, seed: 47 }),
    poly('big-pot', [18.72, 8.9, 19.42, 8.9, 19.58, 10.92, 19.62, 11.28, 18.5, 11.28, 18.54, 10.92], { look: 'terracotta', surface: 'brick', depth: 1.1, seed: 48 }),
    poly('small-pot', [16.55, 10.08, 16.8, 10.08, 16.88, 10.46, 16.47, 10.46], { look: 'terracotta', surface: 'brick', depth: 0.4, seed: 49 }),

    // Lower gallery.
    bar('bracket-1', 17.2, 12.4, 18.08, 12.7, 0.12, { look: 'iron-bar', surface: 'metal', depth: 0.12 }),
    poly('gallery-1', [14.55, 12.7, 16.5, 12.62, 16.5, 12.8, 14.55, 12.88], { look: 'staging-slats', surface: 'wood', depth: 1.4, seed: 50 }),
    bar('gallery-shard', 14.42, 12.68, 14.3, 13.75, 0.09, { t2: 0.05, look: 'greenhouse-pane', surface: 'glass', depth: 1.1, seed: 59 }),
    poly('gallery-pot', [14.62, 12.83, 14.9, 12.83, 15.0, 13.3, 14.52, 13.3], { look: 'terracotta', surface: 'brick', depth: 0.45, seed: 51 }),

    // The big pane. Hammers skid on it too, so the iron at its foot and head is what holds.
    bar('pane-1', 16.9, 14.5, 18.2, 15.25, 0.1, { look: 'greenhouse-pane', surface: 'glass', depth: 1.3, seed: 52 }),
    box('pane-1-foot', 16.86, 14.52, 0.16, 0.36, { rot: 0.52, look: 'iron-bar', surface: 'metal', depth: 1.4 }),
    box('pane-1-head', 18.22, 15.28, 0.2, 0.24, { rot: 0.52, look: 'iron-bar', surface: 'metal', depth: 1.4 }),
    poly('shelf-2', [18.1, 15.44, 19.6, 15.34, 19.6, 15.58, 18.1, 15.62], { look: 'staging-slats', surface: 'wood', depth: 1.2, seed: 53 }),

    poly('shelf-pot', [19.3, 15.54, 19.62, 15.54, 19.74, 16.04, 19.2, 16.02], { look: 'terracotta', surface: 'brick', depth: 0.5, seed: 56 }),

    // Ribs across to the gutter, outside over the allotment.
    bar('rib-1', 16.62, 16.76, 17.66, 17.12, 0.13, { look: 'iron-bar', surface: 'metal', depth: 0.13 }),
    bar('rib-2', 15.12, 16.4, 16.24, 16.7, 0.13, { look: 'iron-bar', surface: 'metal', depth: 0.13 }),
    poly('gutter', [12.72, 15.88, 14.66, 15.99, 14.77, 16.29, 12.62, 16.14], { look: 'greenhouse-gutter', surface: 'metal', depth: 0.7, seed: 54 }),

    // Up to the ridge and over the kiln's lip.
    bar('rib-3', 14.4, 18.14, 14.95, 18.0, 0.13, { look: 'iron-bar', surface: 'metal', depth: 0.13 }),
    poly('ridge', [14.95, 18.78, 16.35, 18.84, 16.35, 19.06, 14.95, 19.02], { look: 'staging-slats', surface: 'wood', depth: 1.1, seed: 55 }),
    poly('finial', [16.28, 18.97, 16.5, 18.97, 16.47, 19.14, 16.43, 19.42, 16.35, 19.42, 16.31, 19.14], { look: 'greenhouse-finial', surface: 'metal', depth: 0.2, seed: 58 }),
    bar('kiln-bracket', 18.2, 20.12, 16.6, 20.05, 0.14, { look: 'iron-bar', surface: 'metal', depth: 0.14 }),
  ],
  decor: [
    decor('palmhouse', 16.45, 9.0, { z: -2.15, rot: -0.045, seed: 5 }),
    decor('palm', 17.5, 9.0, { z: -3.0, seed: 6, scale: 1.12 }),
    decor('staging', 14.75, 9.0, { z: -1.35, seed: 7 }),
    decor('staging', 18.3, 9.0, { z: -2.6, seed: 8, scale: 1.2 }),
    decor('vinewall', 13.4, 9.0, { z: -1.8, seed: 9, opts: { width: 1.6, height: 4.2 } }),
    decor('vinewall', 19.4, 12.0, { z: -1.2, seed: 10, opts: { width: 1.6, height: 3.4 } }),
    decor('hanging-basket', 16.2, 12.3, { z: -1.2, seed: 11, opts: { length: 0.8, dead: true } }),
    decor('hanging-basket', 18.55, 14.9, { z: -1.1, seed: 12, opts: { length: 0.75 } }),
    decor('hanging-basket', 13.6, 15.6, { z: -1.3, seed: 13, opts: { length: 0.9 } }),
    decor('hanging-basket', 15.7, 18.5, { z: -1.25, seed: 14, opts: { length: 0.8, dead: true } }),
    decor('fern', 15.9, 9.0, { z: -0.8, seed: 15 }),
    decor('fern', 19.75, 11.6, { z: -0.5, seed: 16, scale: 0.9 }),
    decor('fern', 20.0, 15.8, { z: 0.35, seed: 17, scale: 0.8 }),
    decor('shards', 14.3, 8.95, { z: 0.9, seed: 18 }),
    decor('shards', 17.6, 8.93, { z: 1.2, seed: 19 }),
    decor('grass', 13.2, 8.93, { z: 0.6, seed: 20, scale: 0.7 }),
    decor('flowers', 16.0, 8.85, { z: 1.1, seed: 21, scale: 0.7 }),
    decor('stones', 19.1, 8.9, { z: 1.1, seed: 22 }),
    decor('hanglantern', 14.95, 12.65, { z: -0.7, scale: 1, opts: { length: 0.35 } }),
    decor('ivy', 17.3, 20.35, { z: -0.7, seed: 23, opts: { length: 1.5 } }),
    decor('roots', 18.3, 19.8, { z: -0.6, seed: 26, scale: 1.2 }),
    decor('roots', 19.9, 14.3, { z: 0.7, seed: 27 }),
    // Things the cliff has swallowed.
    decor('cartwheel', 22.4, 13.2, { z: 1.75, rot: 0.3, seed: 29, scale: 1.25 }),
    decor('bathtub', 21.5, 9.9, { z: 2.0, rot: -0.35, seed: 30 }),
    decor('old-door', 26.0, 18.9, { z: 1.85, rot: -0.3, seed: 31 }),
    decor('shrub', 21.0, 12.5, { z: 1.7, seed: 32, scale: 0.9 }),
    decor('shrub', 24.6, 13.6, { z: 1.9, seed: 33, scale: 1.1 }),
    decor('ivy', 20.6, 10.75, { z: 2.2, seed: 34, scale: 0.9, opts: { length: 1.1 } }),
    // Broken stone tucked under the cliff's front foot, which overhangs the turf.
    decor('boulder', 20.6, 8.52, { z: 2.2, seed: 41, opts: { w: 1.6, h: 1.15, d: 1.0 } }),
    decor('boulder', 22.1, 8.5, { z: 2.3, seed: 42, opts: { w: 2.0, h: 1.3, d: 1.0 } }),
    decor('boulder', 23.8, 8.55, { z: 2.2, seed: 43, opts: { w: 1.8, h: 1.1, d: 1.0, material: 'sandstone' } }),
    decor('flowers', 20.9, 8.9, { z: 2.4, seed: 35 }),
    decor('fern', 23.0, 8.9, { z: 2.4, seed: 36, scale: 1.2 }),
    decor('ivy', -13.4, 17.5, { z: 0.9, seed: 28, scale: 1.8, opts: { length: 2.4 } }),
  ],
  route: [
    rest(A[0], A[1]), at(15.3, 10.4), rest(17.4, 10.54), rest(19.05, 11.7), at(17.6, 13.05, 0.75), rest(15.6, 13.26),
    at(17.3, 15.6), rest(18.6, 16.02), at(17.0, 17.2), at(15.4, 17.1), rest(13.35, 16.64), at(14.4, 18.6), rest(15.65, 19.46),
    at(16.6, 20.9), rest(B[0], B[1]),
  ],
};
