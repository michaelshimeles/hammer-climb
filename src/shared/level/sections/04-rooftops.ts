import type { Piece, Section, Vec2 } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, box, decor, poly, rest } from '../shapes.ts';

const A = JOINTS[3]!, B = JOINTS[4]!;

/** Smooth curve through control points, sampled about every `step` metres. */
function curve(flat: number[], step = 0.45): Vec2[] {
  const p: Vec2[] = [];
  for (let i = 0; i < flat.length; i += 2) p.push([flat[i]!, flat[i + 1]!]);
  const out: Vec2[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(p.length - 1, i + 2)]!;
    const n = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p.at(-1)!);
  return out;
}

/**
 * One run of the slide. `flat` is the surface you slide on, listed downhill.
 * `side` is 1 when the thickness goes to the right of travel, -1 to the left.
 */
function chute(id: string, flat: number[], side: 1 | -1): Piece {
  const top = curve(flat), under: Vec2[] = [];
  top.forEach((q, i) => {
    const a = top[Math.max(0, i - 1)]!, b = top[Math.min(top.length - 1, i + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    under.push([q[0] + ((b[1] - a[1]) / l) * 0.2 * side, q[1] - ((b[0] - a[0]) / l) * 0.2 * side]);
  });
  return poly(id, [...top, ...under.reverse()].flatMap((q) => [q[0], q[1]]), { look: 'wd-slide', surface: 'ice', depth: 1.3, opts: { top: top.length } });
}

/** The washing line sags between its two poles and climbs to the left. */
const LINE = { x0: 7.65, y0: 41.3, x1: 3.7, y1: 43.6, sag: 0.15 };
const lineY = (x: number) => {
  const t = (LINE.x0 - x) / (LINE.x0 - LINE.x1);
  return LINE.y0 + (LINE.y1 - LINE.y0) * t - LINE.sag * 4 * t * (1 - t);
};
function washingLine(): Piece {
  const xs = Array.from({ length: 13 }, (_, i) => LINE.x0 + ((LINE.x1 - LINE.x0) * i) / 12);
  return poly('rooftops-line', [...xs.flatMap((x) => [x, lineY(x) + 0.03]), ...xs.reverse().flatMap((x) => [x, lineY(x) - 0.03])], { look: 'wd-line', surface: 'metal', depth: 0.06 });
}

const pieces: Piece[] = [
  // The end house: hook the gutter, scramble the tiles, get over the chimney.
  poly('rooftops-a-wall', [14.0, 33.1, 16.45, 33.3, 16.5, 34.95, 15.4, 35.8, 14.0, 36.12], { look: 'wd-house', surface: 'brick', depth: 1.7, seed: 1, opts: { wall: '#ffd2ae', trim: '#6f9a94' } }),
  poly('rooftops-a-roof', [17.0, 34.6, 17.0, 34.8, 15.45, 36.0, 14.9, 36.0, 14.9, 35.75, 15.4, 35.72], { look: 'wd-tiles', depth: 2.1, seed: 2, opts: { tile: '#ffb596' } }),
  poly('rooftops-a-gutter', [16.9, 34.56, 17.3, 34.6, 17.42, 35.0, 17.32, 35.02, 17.22, 34.8, 16.9, 34.78], { look: 'wd-gutter', surface: 'metal', depth: 1.1 }),
  poly('rooftops-a-stack', [14.93, 35.7, 15.53, 35.7, 15.5, 36.85, 14.95, 36.85], { look: 'wd-stack', surface: 'brick', depth: 0.9, seed: 3 }),
  box('rooftops-a-cap', 15.22, 36.9, 0.78, 0.13, { look: 'wd-coping', depth: 1.1, rot: 0.02 }),
  poly('rooftops-a-pot', [15.03, 36.96, 15.4, 36.97, 15.34, 37.36, 15.09, 37.36], { look: 'wd-chimneypot', surface: 'brick', depth: 0.36 }),
  poly('rooftops-a-coping', [13.84, 36.1, 14.96, 36.06, 14.96, 36.3, 13.84, 36.3], { look: 'wd-coping', depth: 1.9 }),

  // The alley between the houses catches early mistakes.
  poly('rooftops-leanto', [11.4, 33.2, 14.1, 33.2, 14.1, 33.92, 11.4, 33.7], { look: 'wd-tin', surface: 'metal', depth: 1.8, seed: 4 }),
  poly('rooftops-bin', [11.45, 33.6, 12.12, 33.66, 12.2, 34.5, 11.45, 34.5], { look: 'wd-bin', surface: 'metal', depth: 0.7 }),

  // The tall house: awning, gutter overhang, chimney pots.
  poly('rooftops-b-wall', [9.2, 35.6, 10.1, 34.6, 11.5, 33.0, 11.5, 39.86, 10.6, 40.5, 9.2, 40.35], { look: 'wd-house', surface: 'brick', depth: 1.7, seed: 5, opts: { wall: '#fff0cc', trim: '#b0644f', brace: false } }),
  poly('rooftops-b-awning', [11.5, 37.84, 12.58, 37.4, 12.6, 37.2, 12.76, 37.2, 12.8, 37.55, 11.5, 38.06], { look: 'wd-awning', surface: 'fabric', depth: 1.1 }),
  poly('rooftops-b-roof', [11.9, 39.8, 11.9, 40.0, 10.9, 40.7, 10.25, 40.76, 8.95, 40.46, 8.95, 40.26, 10.3, 40.5, 11.4, 39.85], { look: 'wd-tiles', depth: 2.1, seed: 6, opts: { tile: '#c9b0b0' } }),
  poly('rooftops-b-gutter', [11.8, 39.74, 12.07, 39.78, 12.19, 40.18, 12.09, 40.2, 11.99, 39.98, 11.8, 39.98], { look: 'wd-gutter', surface: 'metal', depth: 1.1 }),
  poly('rooftops-b-stack', [10.28, 40.6, 10.93, 40.55, 10.95, 41.2, 10.26, 41.24], { look: 'wd-stack', surface: 'brick', depth: 0.9, seed: 7 }),
  poly('rooftops-b-pot1', [10.29, 41.22, 10.59, 41.21, 10.55, 41.82, 10.33, 41.82], { look: 'wd-chimneypot', surface: 'brick', depth: 0.3 }),
  poly('rooftops-b-pot2', [10.63, 41.21, 10.92, 41.2, 10.87, 41.55, 10.67, 41.55], { look: 'wd-chimneypot', surface: 'brick', depth: 0.3 }),

  // The washing line. Slip on the wire and it hands you back down to the gap.
  poly('rooftops-post', [7.6, 40.4, 7.75, 40.4, 7.73, 41.42, 7.57, 41.42], { look: 'wd-post', surface: 'wood', depth: 0.16, opts: { arm: 1 } }),
  washingLine(),
  poly('rooftops-blanket', [6.86, 41.72, 6.84, 41.94, 6.72, 42.0, 6.1, 42.2, 6.0, 42.14, 5.98, 40.86, 6.36, 40.74, 6.7, 40.92], { look: 'wd-laundry', surface: 'fabric', depth: 0.34, seed: 8, opts: { kind: 'blanket', tint: '#e8705a' } }),
  poly('rooftops-sock', [5.8, lineY(5.8), 5.58, lineY(5.58), 5.56, 41.75, 5.32, 41.62, 5.3, 41.45, 5.72, 41.42], { look: 'wd-laundry', surface: 'fabric', depth: 0.16, opts: { kind: 'sock', tint: '#fff0cf' } }),
  poly('rooftops-shirt', [5.32, 42.62, 5.3, 42.82, 5.18, 42.9, 4.62, 43.1, 4.5, 43.06, 4.02, 42.5, 4.18, 42.32, 4.5, 42.58, 4.46, 41.56, 5.24, 41.5, 5.3, 42.28, 5.56, 42.02, 5.74, 42.16], { look: 'wd-laundry', surface: 'fabric', depth: 0.3, seed: 9, opts: { kind: 'shirt', tint: '#ffffff' } }),
  poly('rooftops-pole', [3.62, 42.6, 3.8, 42.6, 3.78, 43.76, 3.62, 43.76], { look: 'wd-post', surface: 'wood', depth: 0.18 }),

  // A tin roof across the gap. A slip on the line costs the last few hooks, not the whole mountain.
  poly('rooftops-gap-tin', [3.3, 38.3, 9.3, 37.95, 9.3, 38.2, 3.3, 38.55], { look: 'wd-tin', surface: 'metal', depth: 1.8, seed: 14 }),

  // The playground on the last roof. The way on goes up and round the balcony, over the mouth of the slide.
  poly('rooftops-c-wall', [0.95, 40.7, 2.2, 39.6, 3.6, 40.1, 3.72, 42.45, 0.75, 42.45], { look: 'wd-house', surface: 'brick', depth: 1.7, seed: 10, opts: { wall: '#cfe6da', trim: '#e6b85a', brace: false } }),
  poly('rooftops-c-terrace', [0.6, 42.42, 3.95, 42.42, 3.95, 42.7, 0.6, 42.7], { look: 'wd-coping', depth: 2 }),
  poly('rooftops-deck', [-0.3, 42.68, 1.62, 42.68, 1.6, 43.86, -0.3, 43.86], { look: 'wd-playdeck', surface: 'wood', depth: 1.3 }),
  chute('rooftops-slide-1', [-0.2, 43.86, -0.5, 43.82, -0.9, 43.6, -1.42, 43.03, -2.15, 42.02, -4.1, 39.5, -6, 37.7, -8, 35.3, -9.5, 33.2, -10.4, 32.2], -1),
  chute('rooftops-slide-2', [-12.6, 35.2, -12.68, 32.6, -12.5, 30.9, -11.85, 29.4, -10.8, 28.1, -9, 26.4, -7.3, 24.0, -6.4, 22.9], -1),
  chute('rooftops-slide-3', [-4.35, 25.8, -4.28, 23.4, -4.5, 21.7, -5.2, 20.2, -6.3, 19.0, -8, 17.3, -9.5, 15, -10.4, 13.9], 1),
  chute('rooftops-slide-4', [-12.6, 16.8, -12.68, 14.2, -12.5, 12.4, -12.0, 10.6, -11.3, 8.4, -10.7, 6.1, -10, 3.9, -9.1, 2.0, -8.2, 0.8, -7.2, 0.2, -6.4, 0.03], -1),

  // Canopy over the mouth of the slide. Falls from the piano land here. Slip on the deck itself and the slide still has you.
  poly('rooftops-canopy', [-2.7, 46.2, -0.45, 45.62, -0.42, 45.78, -2.7, 46.37], { look: 'wd-awning', surface: 'fabric', depth: 1.3 }),

  // Far out on both sides, at the top of the quarry slopes. Without these a stubborn climber could walk off the world.
  poly('rooftops-edge-left', [-60, 39, -34.1, 39, -33.8, 45.5, -33.3, 52, -60, 52], { look: 'quarry', depth: 5, seed: 91 }),
  poly('rooftops-edge-right', [41.1, 39, 70, 39, 70, 52, 40.3, 52, 40.8, 45.5], { look: 'quarry', depth: 5, seed: 92 }),

  // Balcony that ends this stretch and starts the next.
  // The upstand gives the hammer something to bite and stops a pot rolling back off onto the slide.
  poly('rooftops-balcony', [1.0, 45.8, 1.45, 45.56, 4.16, 45.5, 4.16, 46.0, 1.0, 46.0], { look: 'wd-balcony', depth: 2 }),
  poly('rooftops-balcony-lip', [0.99, 45.95, 1.1, 45.95, 1.09, 46.2, 1.01, 46.2], { look: 'wd-coping', depth: 1.9 }),
];

export const section: Section = {
  id: 'rooftops',
  name: 'Washing Day',
  fromY: A[1],
  pieces,
  decor: [
    // On the fronts of the houses.
    decor('wd-window', 15.2, 34.35, { z: 0.86, seed: 1, opts: { w: 0.6, h: 0.72, shutter: '#7fb0a8', box: true } }),
    decor('wd-window', 10.35, 39.1, { z: 0.86, seed: 2, opts: { w: 0.62, h: 0.86, shutter: '#c97a62', box: true } }),
    decor('wd-window', 9.85, 37.35, { z: 0.86, seed: 3, opts: { w: 0.46, h: 0.7, lit: true } }),
    decor('wd-window', 10.85, 37.35, { z: 0.86, seed: 4, opts: { w: 0.46, h: 0.7, shutter: '#c97a62' } }),
    decor('wd-window', 10.75, 35.6, { z: 0.86, seed: 5, opts: { w: 0.6, h: 0.8, shutter: '#c97a62', box: true } }),
    decor('wd-window', 2.55, 41.45, { z: 0.86, seed: 6, opts: { w: 0.7, h: 0.8, shutter: '#e6b85a', box: true } }),
    decor('wd-window', 1.5, 41.6, { z: 0.86, seed: 7, opts: { w: 0.42, h: 0.5, lit: true } }),
    // The rest of the street, leaning in from behind.
    decor('wd-townhouse', 16.2, 26.6, { z: -3.2, rot: -0.05, seed: 11, opts: { w: 3.6, h: 8.2, wall: '#c9ab90' } }),
    decor('wd-townhouse', 12.8, 28.6, { z: -4.2, rot: 0.04, seed: 12, opts: { w: 3.2, h: 9.4, wall: '#b7b39a', tile: '#8a6458' } }),
    decor('wd-townhouse', 10.9, 30.3, { z: -3.2, rot: -0.03, seed: 13, opts: { w: 3.4, h: 8.4, wall: '#c4b494' } }),
    decor('wd-townhouse', 6.0, 31.2, { z: -4.6, rot: 0.06, seed: 14, opts: { w: 3.8, h: 8.6, wall: '#a9b3a8', tile: '#a87a5e' } }),
    decor('wd-townhouse', 2.3, 34.2, { z: -3.0, rot: -0.02, seed: 15, opts: { w: 3.5, h: 7.4, wall: '#a8bdb0', tile: '#a86e58' } }),
    decor('wd-townhouse', 3.9, 40.4, { z: -5.2, rot: 0.05, seed: 16, opts: { w: 4.2, h: 6.2, wall: '#c2a588' } }),
    decor('wd-townhouse', 13.7, 37.6, { z: -5.6, rot: -0.06, seed: 17, opts: { w: 4, h: 4.6, wall: '#b89f8a', tile: '#7f6a6a' } }),
    decor('wd-washing', 12.4, 41.6, { z: -2.6, seed: 21, opts: { dx: -5.8, dy: 1.6, n: 7 } }),
    decor('wd-washing', 17.6, 38.2, { z: -2.4, seed: 22, opts: { dx: -4.6, dy: 1.4, n: 5 } }),
    decor('wd-washing', 7.9, 38.9, { z: -2.7, seed: 23, opts: { dx: -4.6, dy: 0.7, n: 6 } }),
    decor('wd-bunting', 9.0, 43.1, { z: -1.7, opts: { dx: -5.0, dy: 1.6 } }),
    decor('wd-bunting', 17.9, 36.2, { z: -1.5, opts: { dx: -3.2, dy: 1.7, sag: 0.4 } }),
    decor('wd-vane', 9.5, 40.55, { z: -1.05, seed: 2 }),
    decor('wd-aerial', 14.2, 36.3, { z: -1.0 }),
    decor('wd-cat', 9.15, 40.5, { z: -0.95, rot: 0.2 }),
    decor('wd-planter', 14.65, 36.3, { z: -0.8, seed: 3 }),
    decor('wd-planter', 3.35, 42.7, { z: -0.85, seed: 4, opts: { tint: '#ffd36b' } }),
    decor('wd-tub', 2.35, 42.7, { z: -0.95 }),
    decor('wd-tub', 13.3, 33.85, { z: -0.95 }),
    decor('ivy', 9.5, 40.2, { z: 0.8, seed: 5, opts: { length: 1.5 } }),
    decor('ivy', 3.4, 42.4, { z: 0.85, seed: 6, opts: { length: 1.3 } }),
    decor('ivy', 14.2, 36.05, { z: 0.82, seed: 7, opts: { length: 1.1 } }),
    decor('hanglantern', 11.75, 37.72, { z: -0.5, opts: { length: 0.2 } }),
    // The slide's tower. You see its foot from the garden long before you meet the top.
    decor('wd-helter', -8.5, 0, { z: -3.4 }),
    decor('wd-slideleg', -4.9, 0, { z: -1.1, opts: { h: 38.4 } }),
    decor('wd-slideleg', -11.4, 0, { z: -1.1, opts: { h: 28.4 } }),
    decor('wd-strut', -8.5, 36.4, { z: -3.2, opts: { dx: 2.6, dy: 0.7 } }),
    decor('wd-strut', -8.5, 33.0, { z: -3.2, opts: { dx: -1.2, dy: 0.4 } }),
    decor('wd-strut', -8.5, 28.4, { z: -3.2, opts: { dx: -2.4, dy: 0.2 } }),
    decor('wd-strut', -8.5, 24.0, { z: -3.2, opts: { dx: 1.6, dy: -0.2 } }),
    decor('wd-strut', -8.5, 18.6, { z: -3.2, opts: { dx: 2.6, dy: 0.2 } }),
    decor('wd-strut', -8.5, 12.6, { z: -3.2, opts: { dx: -3.7, dy: 0.1 } }),
    decor('wd-strut', -8.5, 7.2, { z: -3.2, opts: { dx: -2.4, dy: 0.1 } }),
    // Holds up the tin roof across the gap.
    decor('wd-strut', 4.4, 37.1, { z: -3.0, opts: { dx: -0.3, dy: 1.15, dz: 2.3 } }),
    decor('wd-strut', 6.7, 36.9, { z: -3.0, opts: { dx: 0.3, dy: 1.15, dz: 2.3 } }),
    decor('wd-footing', 2.3, 34.4, { z: -3.2, seed: 2, opts: { w: 4.1, h: 5 } }),
    decor('wd-footing', 6.0, 31.4, { z: -4.8, seed: 3, opts: { w: 4.6, h: 5 } }),
    decor('wd-footing', 10.9, 30.5, { z: -3.4, seed: 4, opts: { w: 4, h: 4 } }),
    decor('wd-footing', 13.4, 28.4, { z: -4.2, seed: 5, opts: { w: 5, h: 4 } }),
    decor('wd-arrow', 1.25, 43.62, { z: -0.95 }),
    decor('wd-bunting', 1.0, 45.4, { z: -1.2, opts: { dx: -8.2, dy: 1.2, sag: 1.0 } }),
  ],
  route: [
    rest(A[0], A[1]),
    rest(16.9, 35.45),
    at(15.4, 37.6, 0.7),
    rest(14.4, 36.72, 0.5),
    at(13.2, 37.5, 0.8),
    rest(12.1, 38.25, 0.5),
    at(12.8, 39.6, 0.8),
    rest(11.75, 40.7, 0.5),
    at(10.6, 42.0, 0.7),
    rest(9.5, 41.0, 0.5),
    at(8.0, 41.9, 0.7),
    rest(6.4, 42.55, 0.5),
    rest(4.9, 43.42, 0.5),
    at(3.7, 44.2, 0.6),
    rest(2.6, 43.12),
    rest(1.0, 44.28, 0.4),
    at(0.5, 45.4, 0.6),
    rest(B[0], B[1]),
  ],
};
