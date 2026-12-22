import type { Piece, Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { at, bar, box, decor, disc, poly, rest } from '../shapes.ts';

const A = JOINTS[6]!, B = JOINTS[7]!;
const TAU = Math.PI * 2;

/** Every tooth is the same size, so any two wheels mesh: 0.84 m pitch leaves a 0.45 m gap for the hammer head. */
const pitchRadius = (teeth: number) => (teeth * 0.84) / TAU;
const TOOTH = 0.14;

interface Wheel { x: number; y: number; teeth: number; phase: number }

function gear(id: string, w: Wheel, o: Partial<Piece> = {}): Piece {
  const rp = pitchRadius(w.teeth), out = rp + TOOTH, root = rp - TOOTH, f: number[] = [];
  const put = (r: number, a: number) => f.push(w.x + Math.cos(a) * r, w.y + Math.sin(a) * r);
  for (let i = 0; i < w.teeth; i++) {
    const a = w.phase + (i / w.teeth) * TAU;
    put(root, a - 0.23 / root); put(out, a - 0.14 / out); put(out, a + 0.14 / out); put(root, a + 0.23 / root);
  }
  return poly(id, f, { look: 'gear', surface: 'metal', depth: 0.7, ...o, opts: { x: w.x, y: w.y, r: out, teeth: w.teeth, phase: w.phase, ...o.opts } });
}

/** A wheel that meshes with `w`, sitting at `angle` from its centre. */
function meshed(w: Wheel, angle: number, teeth: number): Wheel {
  const d = pitchRadius(w.teeth) + pitchRadius(teeth);
  // The teeth of `w` do not usually point straight at the new wheel, so carry the offset across.
  const pitch = TAU / w.teeth, off = (((angle - w.phase) % pitch) + pitch) % pitch;
  const phase = angle + Math.PI + TAU / teeth / 2 + (off / pitch) * (TAU / teeth);
  return { x: w.x + Math.cos(angle) * d, y: w.y + Math.sin(angle) * d, teeth, phase };
}

/** Part of a ring, between two angles in degrees. */
function arc(id: string, cx: number, cy: number, r0: number, r1: number, from: number, to: number, o: Partial<Piece> = {}): Piece {
  const n = Math.max(2, Math.round(Math.abs(to - from) / 9)), f: number[] = [];
  const put = (r: number, d: number) => f.push(cx + Math.cos((d * Math.PI) / 180) * r, cy + Math.sin((d * Math.PI) / 180) * r);
  for (let i = 0; i <= n; i++) put(r1, from + ((to - from) * i) / n);
  for (let i = n; i >= 0; i--) put(r0, from + ((to - from) * i) / n);
  return poly(id, f, { surface: 'metal', ...o });
}

/** An outline drawn along a clock hand: pairs of (distance from the boss, half width), then mirrored. */
function hand(id: string, cx: number, cy: number, deg: number, shape: [number, number][]): Piece {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), f: number[] = [];
  const put = (u: number, v: number) => f.push(cx + u * c - v * s, cy + u * s + v * c);
  for (const [u, v] of shape) put(u, -v);
  for (const [u, v] of [...shape].reverse()) put(u, v);
  return poly(id, f, { look: 'clockhand', surface: 'metal', depth: 0.32, opts: { x: cx, y: cy, a, len: shape.at(-1)![0] } });
}

const great: Wheel = { x: 14.3, y: 74.6, teeth: 12, phase: 0.12 };
const second = meshed(great, 2.15, 9);
/** Dial centre. The clock stopped at nine, and the hour hand has sagged since. */
const DX = 14.7, DY = 80.3;

export const section: Section = {
  id: 'clockwork',
  name: 'Clockwork',
  fromY: A[1],
  pieces: [
    // The case: a floor that hands every miss back to the start, and two side boards.
    poly('clock-floor', [17, 73.03, 8.4, 74.74, 8.4, 74.25, 11, 73.35, 14, 72.7, 17, 72.55], { look: 'clockcase', surface: 'wood', depth: 1.8, seed: 3 }),
    poly('clock-side-left', [8.1, 74.4, 8.62, 74.4, 8.6, 80.3, 8.44, 80.62, 8.36, 80.95, 8.24, 80.9, 8.12, 81.6], { look: 'clockcase', surface: 'wood', depth: 0.7, seed: 4 }),
    poly('clock-side-right', [19.75, 80.0, 19.92, 80.25, 20.08, 79.8, 20.25, 80.1, 20.25, 86.1, 20.1, 85.7, 19.96, 86.0, 19.75, 85.4], { look: 'clockcase', surface: 'wood', depth: 0.7, seed: 5 }),

    gear('clock-great-wheel', great),
    gear('clock-second-wheel', second),

    // The dial's hands. Boss first, then the two walks.
    disc('clock-dial-boss', DX, DY, 0.5, { look: 'boss', surface: 'metal', depth: 0.6, sides: 12 }),
    hand('clock-hour-hand', DX, DY, 183.5, [[0.3, 0.15], [1.25, 0.13], [1.45, 0.3], [1.75, 0.3], [1.95, 0.13], [2.15, 0.08]]),
    hand('clock-minute-hand', DX, DY, 36, [[0.3, 0.16], [1.0, 0.13], [1.06, 0.28], [1.22, 0.28], [1.28, 0.12], [2.0, 0.11], [2.06, 0.26], [2.22, 0.26], [2.28, 0.11], [2.95, 0.05]]),
    arc('clock-bezel-top', DX, DY, 3.2, 3.55, 72, 122, { look: 'bezel', depth: 0.7 }),

    arc('clock-bezel-low', DX, DY, 3.2, 3.55, 295, 313, { look: 'bezel', depth: 0.7 }),

    // Pendulum, hung from a bracket on the right-hand board.
    poly('clock-bracket', [18.2, 82.8, 18.25, 82.55, 18.9, 82.4, 19.9, 81.6, 19.9, 82.8], { look: 'bracket', surface: 'metal', depth: 1 }),
    bar('clock-pendulum-rod', 18.85, 82.5, 18.9, 79.4, 0.13, { look: 'rod', surface: 'metal', depth: 0.13 }),
    disc('clock-pendulum-bob', 18.92, 78.8, 0.72, { look: 'bob', surface: 'metal', depth: 0.4, sides: 18 }),

    // The cuckoo on its long arm, and the house it came out of.
    bar('clock-cuckoo-arm', 12.8, 84.35, 16.7, 84.42, 0.24, { look: 'scissor', surface: 'wood', depth: 0.3 }),
    poly('clock-cuckoo', [16.4, 84.3, 17.05, 84.28, 17.38, 84.5, 17.5, 84.68, 17.86, 84.84, 17.84, 84.95, 17.48, 84.93, 17.3, 85.08, 17.05, 85.06, 16.92, 84.86, 16.6, 84.76, 16.2, 84.86, 15.95, 84.7], { look: 'cuckoo', surface: 'wood', depth: 0.6 }),
    box('clock-cuckoo-house', 12.05, 84.35, 1.7, 2.5, { look: 'cuckoohouse', surface: 'wood', depth: 1.6 }),
    poly('clock-cuckoo-roof', [10.8, 86, 10.8, 85.72, 11.5, 85.55, 12.7, 85.55, 13.2, 85.75, 13.2, 86], { look: 'cuckooroof', surface: 'wood', depth: 2 }),

    // Small things to catch a hammer on.
    poly('clock-bracket-lip', [18.2, 82.75, 18.36, 82.75, 18.33, 82.92, 18.22, 82.96], { look: 'coathook', surface: 'metal', depth: 0.8 }),
    poly('clock-arm-peg-near', [13.88, 84.46, 13.96, 84.46, 13.95, 84.58, 13.89, 84.58], { look: 'coathook', surface: 'metal', depth: 0.26 }),
    poly('clock-arm-peg-far', [15.2, 84.48, 15.28, 84.48, 15.27, 84.6, 15.21, 84.6], { look: 'coathook', surface: 'metal', depth: 0.26 }),
    poly('clock-bob-nut', [18.72, 79.42, 19.1, 79.42, 19.06, 79.66, 18.78, 79.66], { look: 'coathook', surface: 'metal', depth: 0.3 }),
    poly('clock-floor-batten', [16.1, 73.18, 16.32, 73.14, 16.32, 73.29, 16.14, 73.33], { look: 'clockcase', surface: 'wood', depth: 1.6, seed: 6 }),

    // Climbs out of the left-hand corner, where the ice chute above drops people.
    poly('clock-mainspring', [9.35, 74.4, 10.1, 74.3, 10.25, 74.6, 10.05, 74.8, 10.25, 75.05, 10.05, 75.25, 10.25, 75.5, 10.05, 75.7, 10.2, 75.95, 9.25, 75.95, 9.4, 75.7, 9.2, 75.5, 9.4, 75.25, 9.2, 75.05, 9.4, 74.8, 9.2, 74.6], { look: 'spring', surface: 'metal', depth: 0.9 }),
    // Keeps a pot off the side board. Leaning on it, a hard swing could drive the hammer into the wood.
    poly('clock-corner-block', [8.55, 74.5, 9.3, 74.5, 9.42, 75.95, 9.36, 76.12, 8.55, 77.35], { look: 'clockcase', surface: 'wood', depth: 0.8, seed: 6 }),
    poly('clock-fallen-weight', [11.35, 74.0, 12.3, 73.8, 12.45, 74.1, 12.35, 74.42, 11.95, 74.6, 11.5, 74.58, 11.2, 74.35], { look: 'pinecone', surface: 'metal', depth: 0.6 }),
    poly('clock-coat-hook-low', [8.5, 78.55, 8.88, 78.5, 9.0, 78.62, 8.98, 78.8, 8.9, 78.8, 8.86, 78.68, 8.5, 78.7], { look: 'coathook', surface: 'metal', depth: 0.12 }),
  ],
  decor: [
    decor('dial', DX, DY, { z: -1.05 }),
    decor('spandrel', DX, DY, { z: -2.5, seed: 4 }),
    decor('casepost', 9.35, 73.9, { z: -2.1, opts: { height: 11 } }),
    decor('casepost', 19.6, 77.2, { z: -2.1, opts: { height: 7.7 } }),
    decor('casehood', 14.5, 84.9, { z: -2.3, opts: { width: 10.4 } }),
    decor('moondial', 14.7, 85.9, { z: -2.3 }),
    // The train behind the glass.
    decor('cog', 16.7, 78.2, { z: -1.7, seed: 1, opts: { r: 1.35, teeth: 22, spokes: 6 } }),
    decor('cog', 18.2, 76.4, { z: -1.9, seed: 2, opts: { r: 0.95, teeth: 16, tint: '#7a5a50' } }),
    decor('cog', 11.0, 77.2, { z: -1.6, seed: 3, opts: { r: 1.5, teeth: 24, spokes: 6 } }),
    decor('cog', 9.9, 79.6, { z: -1.8, seed: 4, opts: { r: 1.0, teeth: 16, tint: '#7a5a50' } }),
    decor('cog', 16.4, 74.9, { z: -1.5, seed: 5, opts: { r: 1.1, teeth: 18 } }),
    decor('cog', 12.3, 73.9, { z: -1.4, seed: 6, scale: 0.8, opts: { r: 0.8, teeth: 13 } }),
    decor('cog', 23.2, 82.4, { z: -3.5, seed: 7, opts: { r: 2.3, teeth: 26, spokes: 7, tint: '#a08c80' } }),
    decor('stuckcog', 17.9, 80.1, { z: -0.95, opts: { r: 0.62 } }),
    decor('clockweight', 10.2, 84.2, { z: -1.5, opts: { length: 2.6 } }),
    decor('clockweight', 17.6, 83.6, { z: -1.8, opts: { length: 5.4 } }),
    decor('clockchain', 9.7, 84.2, { z: -1.6, opts: { length: 9 } }),
    decor('pocketwatch', 19.0, 82.2, { z: -0.7, opts: { length: 0.7 } }),
    decor('pocketwatch', 13.6, 84.2, { z: -0.9, scale: 0.8, opts: { length: 0.3 } }),
    decor('windingkey', 10.7, 74.2, { z: -1.1, rot: 0.32 }),
    decor('hanglantern', 18.45, 82.45, { z: 0.35, opts: { length: 0.35 } }),
    decor('lantern', 12.75, 73.86, { z: -0.75 }),
  ],
  route: [
    rest(A[0], A[1]),
    at(16.6, 74.2),
    rest(14.6, 76.8),
    rest(second.x - 0.05, 78.72),
    at(11.7, 79.9),
    at(12.2, 80.8, 0.5),
    rest(13.6, 80.82),
    at(15.5, 81.5),
    rest(16.3, 82.0),
    at(17.6, 82.8),
    rest(18.65, 83.22, 0.5),
    at(17.9, 84.3),
    at(16.8, 85.4),
    rest(14.0, 84.95),
    rest(B[0], B[1]),
  ],
};
