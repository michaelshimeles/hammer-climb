import * as THREE from 'three';
import { FEEL } from '../../shared/config.ts';
import { SOIL_Y } from './pot.ts';
import { Sculpt, TINT, add, clamp, cross, curve, lerp, mixRgb, norm, rand, rgb, shade, smooth, type Finish, type RGB, type V3, type Weights } from './sculpt.ts';

/**
 * Bones. Each part is modelled in its own space with the bone's `pivot` as the
 * joint. Torso parts use pot space, face parts use head space (origin at the
 * middle of the head), arms and legs run along +x from the joint.
 */
export const BONES = [
  ['hip', '', [0, 0.32, 0]],
  ['chest', 'hip', [0, 0.5, 0]],
  ['head', 'chest', [0, 0, 0]],
  ['beard', 'head', [0, -0.05, 0.06]],
  ['beardTip', 'beard', [0, -0.2, 0.15]],
  ['hat', 'head', [0, 0.12, -0.01]],
  ['bobble', 'hat', [-0.022, 0.2, -0.03]],
  ['browL', 'head', [0.058, 0.06, 0.15]],
  ['browR', 'head', [-0.058, 0.06, 0.15]],
  ['lidL', 'head', [0.055, 0.002, 0.122]],
  ['lidR', 'head', [-0.055, 0.002, 0.122]],
  ['bagL', 'head', [0.055, 0.002, 0.122]],
  ['bagR', 'head', [-0.055, 0.002, 0.122]],
  ['eyeL', 'head', [0.055, 0.002, 0.122]],
  ['eyeR', 'head', [-0.055, 0.002, 0.122]],
  ['mouth', 'head', [0, -0.086, 0.165]],
  ['tache', 'head', [0, -0.058, 0.165]],
  ['upL', '', [0, 0, 0]], ['foreL', '', [0.31, 0, 0]], ['handL', '', [0, 0, 0]],
  ['upR', '', [0, 0, 0]], ['foreR', '', [0.31, 0, 0]], ['handR', '', [0, 0, 0]],
  ['shaft', '', [0, 0, 0]],
  ['steel', '', [0, 0, 0]],
  ['sprout', '', [-0.205, SOIL_Y, 0.13]],
  ['thighL', '', [0, 0, 0]], ['shinL', '', [0.36, 0, 0]], ['footL', '', [0, 0, 0]],
  ['thighR', '', [0, 0, 0]], ['shinR', '', [0.36, 0, 0]], ['footR', '', [0, 0, 0]],
] as const satisfies readonly (readonly [string, string, V3])[];
export type BoneName = (typeof BONES)[number][0];
export const BONE = Object.fromEntries(BONES.map((b, i) => [b[0], i])) as Record<BoneName, number>;

export const HEAD_Y = 0.97;
export const ARM = { upper: 0.31, fore: 0.3, shoulderX: 0.19, shoulderY: 0.665, shoulderZ: -0.01, grip: 0.082 };
export const LEG = { thigh: 0.36, shin: 0.36, hipX: 0.085, ankle: 0.075 };
/** Handle length from the centre of the head to the butt. */
export const HANDLE = 1.7;

const C = {
  skin: rgb('#e9b08a'), skinDark: rgb('#b5714f'), rosy: rgb('#d9705a'), nose: rgb('#dd7f63'),
  beard: rgb('#6f3a22'), beardDark: rgb('#35190f'), beardTip: rgb('#a8623a'), silver: rgb('#cfc8bf'),
  wool: rgb('#dcc9a2'), woolDark: rgb('#a8926c'), woolLight: rgb('#efe1c2'),
  denim: rgb('#41618a'), denimLight: rgb('#7f9cbb'), leather: rgb('#74452a'), mustard: rgb('#c98a2c'), thread: rgb('#f1e4c6'),
  glove: rgb('#55703f'), gloveDark: rgb('#33472a'), gloveCuff: rgb('#d8b36a'),
  frame: rgb('#3a241b'), white: rgb('#fbf5ea'), iris: rgb('#3f7d86'), ink: rgb('#17110f'),
  wood: rgb('#c08a4c'), woodDark: rgb('#6f4526'), woodPale: rgb('#ddb277'), cord: rgb('#8b3f2b'),
  steel: rgb('#9aa3ab'), steelDark: rgb('#4a5159'), steelBright: rgb('#b9c1c8'),
  leaf: rgb('#6e9a3c'), leafDark: rgb('#46702c'), petal: rgb('#fbf3e4'), yolk: rgb('#eeb02f'),
  shirt: rgb('#a34a38'), trouser: rgb('#6a4a34'), trouserDark: rgb('#46301f'), boot: rgb('#3e6149'), bootDark: rgb('#26392c'), sole: rgb('#2b2420'),
};

const blend = (a: number, b: number, w: number): Weights => [a, b, clamp(w)];

/** Jumper outline: height, half width, half depth, forward shift. */
const BODY = curve([
  [0.24, 0.222, 0.185, 0], [0.32, 0.228, 0.195, 0.004], [0.4, 0.243, 0.212, 0.012], [0.48, 0.25, 0.22, 0.016], [0.56, 0.25, 0.212, 0.012],
  [0.64, 0.243, 0.19, 0.002], [0.7, 0.215, 0.165, -0.006], [0.75, 0.16, 0.135, -0.01], [0.79, 0.112, 0.11, -0.01], [0.84, 0.1, 0.1, -0.01],
]);
const bend = (x: number, k: number) => Math.sign(x) * Math.abs(x) ** k;
/** Point on the jumper. `a` is the angle from the front toward screen right. */
function onBody(a: number, y: number, off = 0): V3 {
  const [w, d, z] = BODY(y) as [number, number, number];
  return [(w + off) * bend(Math.sin(a), 0.9), y, z + (d + off) * bend(Math.cos(a), 0.9)];
}
const torsoBone = (p: V3): Weights => blend(BONE.hip, BONE.chest, smooth(0.34, 0.62, p[1]));

function torso(s: Sculpt) {
  const wool = (y: number, k = 1): RGB => shade(mixRgb(C.woolDark, C.wool, smooth(0.34, 0.44, y) * lerp(1, 0.35, smooth(0.68, 0.8, y))), k);
  s.grid(44, 17, (u, v) => {
    const a = u * Math.PI * 2, y = lerp(0.24, 0.83, v);
    // Slack wool gathers in soft horizontal folds above the rim.
    return onBody(a, y, 0.007 * Math.sin(y * 46 + Math.sin(a * 2) * 1.6) * smooth(0.62, 0.44, y));
  }, { color: (_u, _v, p) => wool(p[1], 0.86), rough: 0.95, facet: 0.3, bone: torsoBone, knit: (u, _v, p) => [u * 104 + 0.001, p[1] / 0.0125],
    // Below the waistband his shirt shows, once there is no pot to hide it.
    pick: (u, v) => (v < 5 / 17 ? { color: Math.floor(u * 22) % 2 ? C.shirt : shade(C.shirt, 0.72) } : undefined) });

  // Rope cables: two strands that really pass over and under each other.
  const cable = (a: number, y0: number, y1: number, wide: number) => {
    const turns = (y1 - y0) / 0.135, n = Math.round(turns * 9);
    for (const phase of [0, Math.PI]) {
      const path = Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n, y = lerp(y0, y1, t), w = t * turns * Math.PI * 2 + phase, r = BODY(y)[0]!;
        return onBody(a + (Math.sin(w) * wide) / r, y, 0.005 + Math.cos(w) * 0.0095);
      });
      s.tube(path, () => [0.0105, 0.0155], 6, {
        color: (_u, _v, p) => mixRgb(wool(p[1], 0.8), wool(p[1], 1.17), smooth(0.0, 0.02, Math.hypot(p[0], p[2]) - Math.hypot(...([onBody(a, p[1])[0], onBody(a, p[1])[2], 0] as V3)))),
        rough: 0.95, facet: 0.35, bone: torsoBone,
      }, (t) => { const p = onBody(a, lerp(y0, y1, t)); return norm([p[0], 0, p[2]]); }, false);
    }
  };
  cable(0, 0.45, 0.64, 0.021);
  for (const k of [-1, 1]) {
    cable(k * 0.5, 0.45, 0.73, 0.021);
    cable(k * 1.02, 0.45, 0.7, 0.019);
    for (const a of [0.25, 0.76, 1.32]) {
      const path = Array.from({ length: 15 }, (_, i) => onBody(k * a, lerp(0.45, 0.72, i / 14), 0.001));
      s.tube(path, () => [0.0065, 0.0065], 5, { color: (_u, _v, p) => wool(p[1], 1.06), rough: 0.95, facet: 0.3, bone: torsoBone }, norm([Math.sin(k * a), 0, Math.cos(k * a)]), false);
    }
    // Shoulder caps so the sleeves grow out of the jumper.
    s.blob([k * 0.15, 0.668, -0.012], [0.105, 0.082, 0.098], 2, { color: wool(0.6, 0.92), rough: 0.95, facet: 0.35, bone: BONE.chest, knit: (_u, _v, p) => [p[2] / 0.0135 + 40, p[1] / 0.0125] });
  }
  // Rolled collar and ribbed hem.
  const ribs = (y: number, r: (a: number) => V3, tall: number, n: number, bone: Finish['bone'], thick: number, tone = C.wool) => s.grid(n * 3, 4, (u, v) => {
    const a = u * Math.PI * 2, b = r(a), w = v * Math.PI, rib = 1 + 0.32 * Math.cos(a * n);
    const out = Math.sin(w) * thick * rib;
    return [b[0] * (1 + out / 0.2), y + (v - 0.5) * tall, b[2] * (1 + out / 0.2)];
  }, { color: (u) => shade(tone, 0.68 + 0.34 * (0.5 + 0.5 * Math.cos(u * Math.PI * 2 * n))), rough: 0.95, facet: 0.25, bone });
  ribs(0.8, (a) => [0.108 * Math.sin(a), 0, -0.008 + 0.106 * Math.cos(a)], 0.062, 22, BONE.chest, 0.05);
  // The waistband rides up and sits in a fat roll on the rim.
  ribs(0.422, (a) => onBody(a, 0.422), 0.066, 32, torsoBone, 0.026);
  ribs(0.262, (a) => onBody(a, 0.27), 0.05, 22, BONE.hip, 0.01, C.shirt);

  patch(s, (x, y) => onBody(0.76 + x / 0.24, 0.5 + y, 0.026), 0.047, 0.046, C.denim, C.denimLight, 0.12, torsoBone);
  patch(s, (x, y) => onBody(-0.75 + x / 0.24, 0.585 + y, 0.026), 0.038, 0.036, C.mustard, C.cord, -0.2, torsoBone);
}

/** Sewn-on square with a checked weave and running stitches. */
function patch(s: Sculpt, on: (x: number, y: number) => V3, w: number, h: number, base: RGB, check: RGB, turn: number, bone: Finish['bone'], facing?: V3) {
  const at = (x: number, y: number) => on(x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn));
  const mid = at(0, 0), out: V3 = facing ?? norm([mid[0], 0, mid[2]]), n = 6;
  s.grid(n, n, (u, v) => {
    const x = (u * 2 - 1) * w, y = (v * 2 - 1) * h, rim = Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1));
    return add(at(x, y), out, rim > 0.99 ? -0.016 : 0);
  }, { color: (u, v) => mixRgb(base, check, (Math.round(u * n) % 3 === 1 ? 0.5 : 0) + (Math.round(v * n) % 3 === 1 ? 0.35 : 0)), rough: 0.95, facet: 0.25, bone }, out, false);
  for (let i = 0; i < 4; i++) for (let k = -2; k <= 2; k++) {
    const e = 0.84, t = k * 0.36;
    const [x0, y0, x1, y1] = i < 2 ? [(t - 0.1) * w, (i ? e : -e) * h, (t + 0.1) * w, (i ? e : -e) * h] : [(i % 2 ? e : -e) * w, (t - 0.1) * h, (i % 2 ? e : -e) * w, (t + 0.1) * h];
    s.tube([add(at(x0, y0), out, 0.002), add(at(x1, y1), out, 0.002)], () => [0.0028, 0.0028], 4, { color: C.thread, bone }, out);
  }
}

const HB = { bone: BONE.head } as const;

/** Skull surface point for a direction angle. `a` runs from the front toward screen right. */
function skull(a: number, y: number, off = 0): V3 {
  const t = clamp(y / 0.168, -1, 1), r = Math.sqrt(1 - t * t);
  const jaw = lerp(0.84, 1, smooth(-0.14, -0.02, y));
  return [(0.153 * jaw * r + off) * Math.sin(a), y, (0.153 * r + off) * Math.cos(a)];
}

function face(s: Sculpt) {
  s.grid(34, 22, (u, v) => {
    const a = u * Math.PI * 2, y = lerp(-0.166, 0.166, v);
    let p = skull(a, y);
    const x = p[0], front = smooth(0.02, 0.1, p[2]);
    const socket = Math.exp(-(((Math.abs(x) - 0.056) / 0.03) ** 2) - ((y - 0.004) / 0.028) ** 2);
    const brow = Math.exp(-(((Math.abs(x) - 0.05) / 0.045) ** 2) - ((y - 0.052) / 0.018) ** 2);
    const cheek = Math.exp(-(((Math.abs(x) - 0.082) / 0.034) ** 2) - ((y + 0.045) / 0.028) ** 2);
    p = add(p, [0, 0, 1], front * (-0.02 * socket + 0.016 * brow + 0.022 * cheek));
    return add(p, [Math.sign(x), 0, 0], cheek * front * 0.006);
  }, {
    color: (_u, _v, p) => {
      const cheek = Math.exp(-(((Math.abs(p[0]) - 0.088) / 0.036) ** 2) - ((p[1] + 0.044) / 0.03) ** 2) * smooth(0, 0.08, p[2]);
      const socket = Math.exp(-(((Math.abs(p[0]) - 0.055) / 0.032) ** 2) - ((p[1] - 0.006) / 0.03) ** 2) * smooth(0.04, 0.1, p[2]);
      return mixRgb(mixRgb(C.skin, C.rosy, cheek * 0.75), C.skinDark, clamp(socket * 0.55 + smooth(0.05, 0.09, p[1]) * 0.6));
    },
    rough: 0.62, facet: 0.3, ...HB,
  });
  // Nose: a bridge, a big round tip and two wings.
  const noseSkin = (_u: number, _v: number, p: V3) => mixRgb(C.skin, C.nose, smooth(0.0, -0.035, p[1]));
  s.tube([[0, 0.034, 0.142], [0, 0.012, 0.161], [0, -0.012, 0.18], [0, -0.03, 0.186]], (t) => [lerp(0.012, 0.024, t), lerp(0.013, 0.025, t)], 8, { color: noseSkin, rough: 0.55, facet: 0.3, ...HB }, [0, 0, 1]);
  s.blob([0, -0.032, 0.186], [0.0335, 0.029, 0.032], 2, { color: noseSkin, rough: 0.5, facet: 0.35, ...HB });
  for (const k of [-1, 1]) {
    s.blob([k * 0.026, -0.038, 0.17], [0.0165, 0.0145, 0.019], 1, { color: C.nose, rough: 0.55, facet: 0.3, ...HB });
    // Ear with a darker hollow.
    s.ball(2, (d) => [k * (0.155 + d[0] * k * 0.02 + 0.012 * Math.max(0, -d[2])), -0.006 + d[1] * 0.044, -0.006 + d[2] * 0.028 - 0.006 * d[1]], { color: (_u, _v, p) => mixRgb(C.skin, C.rosy, 0.35 + 6 * Math.max(0, Math.abs(p[0]) - 0.16)), rough: 0.6, facet: 0.35, ...HB });
    eye(s, k);
    brow(s, k);
  }
  specs(s);
  // Mouth: mostly hidden, opens on a fright.
  const M = BONE.mouth;
  s.blob([0, -0.093, 0.168], [0.037, 0.026, 0.03], 2, { color: rgb('#42130f'), rough: 0.6, facet: 0.2, bone: M });
  s.tube([[-0.024, -0.078, 0.186], [0, -0.0775, 0.194], [0.024, -0.078, 0.186]], () => [0.006, 0.004], 5, { color: C.white, rough: 0.35, bone: M }, [0, 1, 0]);
  s.tube([[-0.036, -0.1, 0.176], [-0.019, -0.114, 0.19], [0, -0.118, 0.195], [0.019, -0.114, 0.19], [0.036, -0.1, 0.176]], (t) => [0.008 * Math.sin(Math.PI * lerp(0.15, 0.85, t)), 0.008], 6, { color: rgb('#b9584a'), rough: 0.5, bone: M }, [0, 1, 0]);
}

function eye(s: Sculpt, k: number) {
  const c: V3 = [k * 0.055, 0.002, 0.122], R = 0.0355, bone = k > 0 ? BONE.eyeL : BONE.eyeR;
  const cap = (from: number, to: number, r: number, f: Finish) => s.grid(18, 3, (u, v) => {
    const a = u * Math.PI * 2, t = lerp(from, to, v);
    return [c[0] + Math.sin(t) * Math.cos(a) * r, c[1] + Math.sin(t) * Math.sin(a) * r, c[2] + Math.cos(t) * r];
  }, { rough: 0.12, facet: 0, ...f });
  cap(0.4, 1.9, R, { color: C.white, bone });
  cap(0.2, 0.62, R * 1.012, { color: (_u, v) => mixRgb(shade(C.iris, 1.5), shade(C.iris, 0.45), v), bone });
  cap(0, 0.4, R * 1.02, { color: C.ink, bone });
  s.blob([c[0] - 0.009, c[1] + 0.011, c[2] + R * 0.955], [0.0056, 0.0056, 0.002], 1, { color: C.white, aux: 0.9, bone });
  // Lids are shells that turn about the middle of the eye.
  const lid = (b: number, up: number, tone: RGB, r: number) => s.grid(14, 6, (u, v) => {
    const side = lerp(-1.45, 1.45, u), t = lerp(0, 1.62, v) * up;
    return [c[0] + Math.sin(side) * r, c[1] + Math.cos(side) * Math.sin(t) * r, c[2] + Math.cos(side) * Math.cos(t) * r];
  }, { color: (_u, v) => shade(tone, v < 0.17 ? 0.62 : 1), rough: 0.6, facet: 0.25, bone: b }, [0, 0.3 * up, 1], false);
  lid(k > 0 ? BONE.lidL : BONE.lidR, 1, mixRgb(C.skin, C.skinDark, 0.35), R * 1.075);
  lid(k > 0 ? BONE.bagL : BONE.bagR, -1, mixRgb(C.skin, C.skinDark, 0.2), R * 1.06);
}

function brow(s: Sculpt, k: number) {
  const bone = k > 0 ? BONE.browL : BONE.browR, rnd = rand(k + 5);
  // Three tufts that overlap from the nose outward.
  for (const [x0, y0, x1, y1, w] of [[0.02, 0.052, 0.062, 0.067, 0.0135], [0.042, 0.058, 0.088, 0.066, 0.014], [0.066, 0.064, 0.11, 0.052, 0.011]] as const) {
    const z = (x: number) => 0.012 + Math.sqrt(Math.max(0, 0.166 ** 2 - x * x * 1.15));
    const path = [0, 0.35, 0.7, 1].map((t): V3 => { const x = lerp(x0, x1, t); return [k * x, lerp(y0, y1, t) + Math.sin(t * Math.PI) * 0.007, z(x) - 0.012 + 0.01 * Math.sin(t * Math.PI)]; });
    s.tube(path, (t) => [0.011 * (0.35 + Math.sin(Math.PI * (0.2 + 0.72 * t))), w * Math.sin(Math.PI * (0.22 + 0.74 * t))], 6, { color: (_u, v) => mixRgb(C.beardDark, C.beard, clamp(v * 1.3 + rnd() * 0.15)), rough: 0.9, facet: 0.75, bone }, [0, 0, 1]);
  }
}

function specs(s: Sculpt) {
  const f: Finish = { color: C.frame, rough: 0.3, facet: 0.1, ...HB };
  for (const k of [-1, 1]) {
    const c: V3 = [k * 0.0585, 0.0, 0.172], R = 0.0475, yaw = k * 0.2;
    const at = (a: number, r: number, z: number): V3 => [c[0] + Math.cos(a) * r * Math.cos(yaw) + z * Math.sin(yaw), c[1] + Math.sin(a) * r, c[2] - Math.cos(a) * r * Math.sin(yaw) + z * Math.cos(yaw)];
    const n = 24, T = 0.0062;
    s.grid(n, 7, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2; return at(a, R + Math.cos(b) * T, Math.sin(b) * T); }, f);
    // A curl of light on the glass stands in for the lens.
    s.grid(8, 1, (u, v) => { const a = lerp(1.95, 2.75, u), w = Math.sin(u * Math.PI) * 0.0042; return at(a, R * 0.8 + (v ? w : -w), 0.004); }, { color: C.white, aux: 0.75, rough: 0.2, ...HB }, [0, 0, 1], false);
    s.tube([at(k > 0 ? 0.35 : Math.PI - 0.35, R, 0), [k * 0.137, 0.016, 0.12], [k * 0.163, 0.014, 0.03], [k * 0.163, 0.006, -0.02]], () => [0.0052, 0.0038], 5, f, [0, 1, 0]);
  }
  s.tube([[-0.0135, 0.008, 0.181], [-0.006, 0.0165, 0.187], [0.006, 0.0165, 0.187], [0.0135, 0.008, 0.181]], () => [0.005, 0.0045], 6, f, [0, 1, 0]);
}

const BEARD_LOW = -0.36;
const beardBone = (p: V3): Weights => p[1] > -0.1 ? blend(BONE.head, BONE.beard, smooth(-0.015, -0.1, p[1])) : blend(BONE.beard, BONE.beardTip, smooth(-0.13, -0.3, p[1]));

/** A tapered clump of hair along a curve, wider than it is thick. */
function lock(s: Sculpt, path: V3[], w: number, thick: number, out: V3, tone: (t: number) => RGB, bone: Finish['bone'], sides = 6) {
  const full = curve(path.map((p, i) => [i / (path.length - 1), ...p])), n = 6;
  s.tube(Array.from({ length: n + 1 }, (_, i) => full(i / n) as unknown as V3), (t) => {
    const k = t < 0.35 ? lerp(0.6, 1, Math.sin((t / 0.35) * Math.PI * 0.5)) : (1 - (t - 0.35) / 0.65) ** 0.85;
    return [thick * k, w * k];
  }, sides, { color: (u, v) => shade(tone(v), 0.86 + 0.2 * Math.cos(u * Math.PI * 2)), rough: 0.82, facet: 0.8, bone }, out);
}

function beard(s: Sculpt) {
  const rnd = rand(23);
  const tone = (grey: number, dark: number) => (t: number): RGB => {
    const body = t < 0.45 ? mixRgb(C.beardDark, C.beard, t / 0.45) : mixRgb(C.beard, C.beardTip, (t - 0.45) / 0.55);
    return shade(mixRgb(body, C.silver, grey * smooth(0.05, 0.5, t)), dark);
  };
  // Solid mass underneath, so there is never a gap between the clumps.
  s.grid(20, 12, (u, v) => {
    const a = u * Math.PI * 2, y = lerp(-0.03, BEARD_LOW + 0.05, v), k = Math.sin(Math.PI * lerp(0.36, 0.985, v)) ** 0.65;
    return [0.142 * k * Math.sin(a), y, lerp(0.025, 0.105, smooth(0, 0.6, v)) + (Math.cos(a) > 0 ? 0.108 : 0.075) * k * Math.cos(a)];
  }, { color: shade(C.beardDark, 0.85), rough: 0.9, facet: 0.6, bone: beardBone });

  // [count, spread of angles, root height, length at the chin, length at the ears, bulge, width]
  const rows = [[11, 1.42, -0.085, 0.3, 0.13, 0.045, 0.043], [12, 1.62, -0.062, 0.225, 0.125, 0.064, 0.037], [13, 1.72, -0.036, 0.145, 0.11, 0.074, 0.029]] as const;
  rows.forEach(([n, spread, root, chin, ear, bulge, width], row) => {
    for (let i = 0; i < n; i++) {
      const q = ((i + 0.5) / n) * 2 - 1, a = q * spread + (rnd() - 0.5) * 0.1, side = Math.abs(q);
      // Leave the mouth clear on the top row.
      if (row === 2 && side < 0.2) continue;
      const len = lerp(chin, ear, side ** 1.5) * (0.9 + rnd() * 0.22), y0 = root + 0.05 * side ** 2 + (rnd() - 0.5) * 0.01;
      const out: V3 = [Math.sin(a), 0, Math.cos(a)], r0 = 0.125, sway = (rnd() - 0.5) * 0.04;
      const pt = (r: number, y: number, dx: number): V3 => [out[0] * r + dx, y, out[2] * r + 0.018];
      const path = [pt(r0, y0, 0), pt(r0 + bulge, y0 - len * 0.33, 0), pt(r0 + bulge * 0.95, y0 - len * 0.7, sway * 0.5 - out[0] * len * 0.14), pt(r0 + bulge * (0.75 + rnd() * 0.6), y0 - len, sway - out[0] * len * 0.32)];
      // Two streaks of silver from the corners of the mouth and a few stray ones.
      const grey = Math.exp(-(((Math.abs(a) - 0.4) / 0.13) ** 2)) * 0.9 + (rnd() > 0.85 ? 0.3 : 0);
      lock(s, path, width * (0.86 + rnd() * 0.3), 0.022 - row * 0.003, norm([out[0], 0.25, out[2]]), tone(grey, 0.84 + row * 0.1 + rnd() * 0.12), beardBone);
    }
  });
  // Moustache: two sweeping halves of three clumps each.
  for (const k of [-1, 1]) for (const [x, y, dy, w, l, g] of [[0.004, -0.066, -0.05, 0.02, 0.098, 0], [0.01, -0.06, -0.026, 0.02, 0.118, 0.3], [0.014, -0.053, -0.006, 0.015, 0.112, 0]] as const) {
    const z = 0.178;
    lock(s, [[k * x, y, z], [k * (x + l * 0.36), y + 0.002, z + 0.014], [k * (x + l * 0.75), y + dy * 0.62, z - 0.016], [k * (x + l), y + dy + 0.012, z - 0.05]], w, 0.019, [0, 0.15, 1], tone(g, 1.08), BONE.tache);
  }
  // Sideburns and hair pushed out from under the hat.
  for (const k of [-1, 1]) for (let i = 0; i < 6; i++) {
    const a = k * (1.28 + i * 0.27), out: V3 = [Math.sin(a), 0, Math.cos(a)], y0 = 0.055 - (i > 1 ? 0.01 : 0), len = (i < 2 ? 0.1 : 0.125) + rnd() * 0.03;
    const p = (r: number, y: number): V3 => [out[0] * r, y, out[2] * r - 0.004];
    lock(s, [p(0.146, y0), p(0.17, y0 - len * 0.4), p(0.168, y0 - len * 0.75), p(0.176 + rnd() * 0.02, y0 - len)], 0.027, 0.016, out, tone(rnd() * 0.5, 0.95), BONE.head);
  }
}

function hat(s: Sculpt) {
  const tone = (k: number): RGB => [k, k, k], cream: RGB = C.woolLight;
  const lean = (p: V3): V3 => [p[0], p[1] + p[2] * 0.09, p[2] - 0.008];
  const N = 26;
  // Turned-up brim with proper ribs.
  s.grid(N * 4, 7, (u, v) => {
    const a = u * Math.PI * 2, w = v * Math.PI * 2, rib = 0.5 + 0.5 * Math.cos(a * N);
    const r = 0.1655 + Math.cos(w) * 0.0135 + (Math.cos(w) > 0 ? rib * 0.0085 : 0), y = 0.1 + Math.sin(w) * 0.034 + Math.sin(2 * w) * 0.004;
    return lean([r * Math.sin(a), y, r * 0.985 * Math.cos(a)]);
  }, { color: (u) => tone(0.62 + 0.45 * (0.5 + 0.5 * Math.cos(u * Math.PI * 2 * N))), tint: TINT.hat, rough: 0.95, facet: 0.2, bone: BONE.head, knit: (u, v) => [u * 78 + 0.001, v * 11] });
  const slouch = (p: V3): Weights => blend(BONE.head, BONE.hat, smooth(0.12, 0.19, p[1]));
  const crown = (u: number, v: number): V3 => {
    const a = u * Math.PI * 2, t = lerp(0, 1, v);
    const r = 0.163 * Math.cos(t * Math.PI * 0.5) ** 0.62 + 0.004, rib = 0.5 + 0.5 * Math.cos(a * 13);
    const fold = 0.006 * Math.sin(a * 3 + 1) * Math.sin(t * Math.PI);
    const h = 0.115 + 0.092 * Math.sin(t * Math.PI * 0.5);
    return lean([(r + rib * 0.007 * (1 - t) + fold) * Math.sin(a) - 0.022 * t * t, h, (r + rib * 0.007 * (1 - t) + fold) * Math.cos(a) - 0.026 * t * t]);
  };
  const NV = 11;
  const look = (u: number, k: number) => k * (0.74 + 0.3 * (0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 13)));
  s.grid(52, NV, crown, {
    color: (u, v) => tone(look(u, lerp(1, 0.85, v))), tint: TINT.hat, rough: 0.95, facet: 0.2, bone: slouch, knit: (u, _v, p) => [u * 78 + 0.001, p[1] / 0.0125],
    pick: (_u, v) => (v > 3 / NV && v < 5 / NV ? { color: (u) => shade(cream, look(u, 0.98)), tint: TINT.none } : undefined),
  });
  // Bobble: a ball of cut yarn.
  const rnd = rand(3), top = lean([-0.022, 0.236, -0.028]);
  const spikes = new Map<string, number>();
  s.ball(3, (d) => {
    const id = d.map((x) => Math.round(x * 100)).join();
    const k = spikes.get(id) ?? (spikes.set(id, 0.84 + rnd() * 0.3), spikes.get(id)!);
    return [top[0] + d[0] * 0.05 * k, top[1] + d[1] * 0.046 * k, top[2] + d[2] * 0.05 * k];
  }, { color: (_u, _v, p) => shade(cream, 0.6 + 0.5 * smooth(0.036, 0.054, Math.hypot(p[0] - top[0], p[1] - top[1], p[2] - top[2]))), rough: 1, facet: 0.8, bone: BONE.bobble });
}

/** Sleeve, forearm and glove cuff, laid out along +x. The elbow points toward +y. */
function arm(s: Sculpt, k: number) {
  const up = k > 0 ? BONE.upL : BONE.upR, fo = k > 0 ? BONE.foreL : BONE.foreR, E = ARM.upper, W = E + ARM.fore;
  const bone = (p: V3): Weights => blend(up, fo, smooth(E - 0.075, E + 0.075, p[0]));
  const R = curve([[-0.1, 0.03, 0.03], [-0.06, 0.078, 0.078], [0, 0.098, 0.096], [0.08, 0.09, 0.087], [0.17, 0.08, 0.078], [0.25, 0.08, 0.078], [E, 0.085, 0.078], [E + 0.06, 0.082, 0.078], [E + 0.12, 0.078, 0.076]]);
  const at = (x: number, a: number, off = 0): V3 => {
    const [ry, rz] = R(x) as [number, number];
    // Creases pinch on the inside of the elbow and run out toward the point.
    const near = Math.exp(-(((x - E) / 0.1) ** 2)), inside = 0.5 - 0.5 * Math.cos(a);
    const crease = Math.sin(x * 88 + Math.sin(a) * 1.3) * (0.003 + 0.0085 * near * inside) + 0.004 * Math.sin(x * 37 + a * 2);
    const r = 1 + (crease * smooth(-0.05, 0.03, x)) / 0.08;
    return [x, (ry * r + off) * Math.cos(a), (rz * r + off) * Math.sin(a)];
  };
  const wool = (k2: number) => shade(C.wool, k2);
  s.grid(18, 19, (u, v) => at(lerp(-0.1, E + 0.125, v), u * Math.PI * 2), {
    color: (u, _v, p) => { const c = Math.sin(p[0] * 88 + Math.sin(u * Math.PI * 2) * 1.3); return wool(0.88 + 0.12 * c * smooth(0.02, 0.2, p[0])); },
    rough: 0.95, facet: 0.3, bone, knit: (u, _v, p) => [u * 38 + 0.001, p[0] / 0.0125],
  });
  // One rope cable down the side that faces the camera, stopping short of the elbow.
  for (const phase of [0, Math.PI]) {
    const n = 15;
    const path = Array.from({ length: n + 1 }, (_, i) => { const x = lerp(-0.03, E - 0.09, i / n), w = (x / 0.125) * Math.PI * 2 + phase; return at(x, -k * 1.75 + (Math.sin(w) * 0.019) / 0.08, 0.004 + Math.cos(w) * 0.008); });
    s.tube(path, () => [0.0095, 0.0145], 6, { color: (_u, _v, p) => wool(0.82 + 0.34 * smooth(0.078, 0.1, Math.hypot(p[1], p[2]))), rough: 0.95, facet: 0.35, bone }, [0, 0, -k], false);
  }
  // Leather elbow patch.
  const oval = (r: number, a: number): V3 => at(E + 0.005 + Math.cos(a) * r * 0.072, (Math.sin(a) * r * 0.052) / 0.08, 0.011 - (r > 0.95 ? 0.009 : 0));
  s.grid(16, 4, (u, v) => oval(v, u * Math.PI * 2), { color: (_u, v) => shade(C.leather, v > 0.7 ? 0.8 : 1.05), rough: 0.6, facet: 0.2, bone }, [0, 1, 0]);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; s.tube([oval(0.86, a), oval(0.86, a + 0.2)].map((p) => add(p, [0, 0.0008, 0])), () => [0.0026, 0.0026], 4, { color: C.thread, bone }, [0, 1, 0]); }
  // Rolled cuff: two thick turns.
  for (const [x, r, t] of [[E + 0.1, 0.081, 0.0195], [E + 0.13, 0.074, 0.0165]] as const) {
    s.grid(18, 6, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, q = r + Math.cos(b) * t * 0.85 + 0.003 * Math.sin(a * 3 + x * 90); return [x + Math.sin(b) * t + 0.005 * Math.sin(a * 2), q * Math.cos(a), q * 0.97 * Math.sin(a)]; }, { color: (_u, v) => wool(0.92 + 0.16 * Math.cos(v * Math.PI * 2)), rough: 0.95, facet: 0.25, bone: fo, knit: (u, v) => [u * 36 + 0.001, v * 8] });
  }
  // Bare forearm, thick and sunburnt.
  s.tube([[E + 0.08, 0, 0], [E + 0.14, 0, 0], [E + 0.19, 0.002, 0], [W - 0.04, 0, 0]], (t) => { const r = lerp(0.056, 0.04, smooth(0.25, 1, t)); return [r, r]; }, 10, { color: (_u, v) => mixRgb(C.skin, C.skinDark, v < 0.5 ? 0.55 : 0.12), rough: 0.62, facet: 0.35, bone: fo });
  // Gauntlet cuff with a stitched band.
  const flare = (x: number) => lerp(0.0585, 0.042, smooth(W - 0.1, W - 0.01, x));
  s.grid(16, 5, (u, v) => { const x = lerp(W - 0.1, W + 0.012, v), a = u * Math.PI * 2, r = flare(x) * (1 + 0.03 * Math.sin(a * 3)); return [x, r * Math.cos(a), r * Math.sin(a)]; }, { color: (_u, v) => (v < 0.3 ? C.gloveCuff : shade(C.glove, 0.95)), rough: 0.75, facet: 0.35, bone: fo });
  s.grid(16, 6, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, r = 0.0585 + Math.cos(b) * 0.0065; return [W - 0.1 + Math.sin(b) * 0.0075, r * Math.cos(a), r * Math.sin(a)]; }, { color: C.gloveCuff, rough: 0.7, facet: 0.2, bone: fo });
  s.blob([W, 0, 0], [0.041, 0.041, 0.041], 2, { color: shade(C.glove, 0.92), rough: 0.75, facet: 0.35, bone: fo });
}

/**
 * Gloved fist round the handle. The handle runs along x with the hammer head
 * toward +x, and the wrist sits on +y. `k` is 1 for his left hand, -1 for his right.
 */
function hand(s: Sculpt, k: number) {
  const bone = k > 0 ? BONE.handL : BONE.handR, back = -k;
  // Angle from the wrist direction, going round by the back of the hand.
  const ring = (x: number, a: number, r: number): V3 => [x, Math.cos(a) * r, Math.sin(a) * r * back];
  const leather = (_u: number, v: number) => shade(C.glove, 0.85 + 0.35 * v);
  // Back of the hand, from wrist to knuckles.
  const spine: V3[] = [[-0.002, ARM.grip + 0.008, 0], ring(0, 0.42, 0.071), ring(0, 1.0, 0.059), ring(0, 1.6, 0.056), ring(0, 2.12, 0.053)];
  s.tube(spine, (t) => [lerp(0.037, 0.019, smooth(0, 0.55, t)), lerp(0.036, 0.06, smooth(0, 0.6, t))], 10, { color: leather, rough: 0.72, facet: 0.4, bone }, (t) => { const a = lerp(0.1, 2.12, t); return [0, Math.cos(a), Math.sin(a) * back]; });
  // Heel of the palm.
  s.blob([0.004, 0.05, -back * 0.018], [0.045, 0.028, 0.024], 2, { color: shade(C.gloveDark, 1.2), rough: 0.75, facet: 0.4, bone });
  for (let i = 0; i < 4; i++) {
    const x = 0.044 - i * 0.0295, th = [0.0165, 0.0172, 0.0166, 0.0148][i]!, end = [5.1, 5.25, 5.2, 5.0][i]!, r = 0.0275 + th * 0.86;
    const path = Array.from({ length: 11 }, (_, j) => { const t = j / 10, a = lerp(1.95, end, t); return ring(x + 0.002 * Math.sin(t * 6), a, r + 0.0035 * Math.cos(t * Math.PI * 5) ** 2); });
    s.tube(path, (t) => { const j = 1 + 0.13 * Math.cos(t * Math.PI * 5) ** 2; return [th * j * (t > 0.95 ? 0.6 : 1), th * 1.02 * j * (t > 0.95 ? 0.6 : 1)]; }, 8, { color: (_u, v) => shade(mixRgb(C.glove, C.gloveCuff, smooth(0.72, 0.95, v) * 0.35), 0.82 + 0.3 * Math.cos(v * Math.PI * 5) ** 2), rough: 0.7, facet: 0.35, bone }, (t) => { const a = lerp(1.95, end, t); return [0, Math.cos(a), Math.sin(a) * back]; });
    // Knuckle.
    const c = ring(x, 2.0, r + 0.006);
    s.blob(c, [0.0165, 0.0165, 0.0165], 1, { color: shade(C.glove, 1.22), rough: 0.7, facet: 0.4, bone });
  }
  // Thumb comes round the other way and lies along the handle toward the hammer head.
  const thumb = [0.1, 0.75, 1.35, 1.9, 2.3].map((a, i) => ring(0.028 + i * 0.0115, -a, 0.056 - i * 0.0018));
  s.tube(thumb, (t) => { const r = lerp(0.0215, 0.0165, t) * (t > 0.95 ? 0.65 : 1); return [r, r]; }, 8, { color: (_u, v) => shade(C.glove, 0.95 + 0.25 * v), rough: 0.7, facet: 0.35, bone }, (t) => { const a = -lerp(0.1, 2.3, t); return [0, Math.cos(a), Math.sin(a) * back]; });
}

/** Handle along x: hammer head at 0, butt at -HANDLE. */
function hammer(s: Sculpt) {
  const rnd = rand(9), wobble = Array.from({ length: 40 }, () => rnd());
  const L = HANDLE, H = BONE.shaft;
  s.grid(10, 34, (u, v) => {
    const x = lerp(0.07, -L, v), a = u * Math.PI * 2, i = Math.round(v * 34);
    const swell = 0.0055 * smooth(-L + 0.14, -L + 0.02, x) - 0.002 * Math.exp(-(((x + 0.55) / 0.3) ** 2));
    const r = (i === 34 ? 0.72 : 1) * (0.0255 + swell + (wobble[i]! - 0.5) * 0.0018);
    return [x, r * 1.1 * Math.cos(a), r * 0.96 * Math.sin(a) + 0.0022 * Math.sin(x * 5)];
  }, {
    color: (u, _v, p) => {
      const x = p[0], grain = wobble[(Math.floor(u * 10) * 7 + Math.floor(-x * 9) * 3 + 40) % 40]!;
      const base = mixRgb(C.wood, C.woodPale, smooth(-0.25, -0.6, x) * smooth(-1.5, -1.1, x) * 0.7);
      const dirt = Math.max(smooth(-0.24, -0.1, x) * 0.75, smooth(-1.52, -1.66, x) * 0.7);
      return shade(mixRgb(base, C.woodDark, dirt), 0.8 + 0.32 * grain);
    },
    rough: 0.55, facet: 0.7, bone: H,
  });
  s.grid(10, 1, (u, v) => { const a = u * Math.PI * 2, r = 0.0225 * v; return [-L, r * 1.1 * Math.cos(a), r * Math.sin(a)]; }, { color: shade(C.woodPale, 0.9), rough: 0.8, bone: H }, [-1, 0, 0]);
  // Cord whipping under the head and at the butt.
  for (const [from, turns] of [[-0.125, 5], [-L + 0.05, 7]] as const) for (let i = 0; i < turns; i++) {
    const x = from - 0.0125 * i * (from < -1 ? -1 : 1);
    s.grid(10, 4, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, r = 0.0305 + Math.cos(b) * 0.0066; return [x + Math.sin(b) * 0.0068 + 0.003 * Math.cos(a), r * 1.08 * Math.cos(a), r * Math.sin(a)]; }, { color: shade(C.cord, 0.85 + 0.3 * wobble[i]!), rough: 0.9, facet: 0.25, bone: H });
  }

  // The head follows the collision box exactly: half size along the handle and across it, corners cut.
  const A = FEEL.headAlong, B = FEEL.headAcross, cut = 0.035, D = 0.084;
  // [across, half length along the handle, half depth]
  const ring: [number, number, number, number][] = [
    [-B, A - cut, D - 0.03, 1], [-B, A - cut, D - 0.03, 1], [-B + cut, A, D, 0.9], [-B + 0.062, A, D, 0.35], [-B + 0.078, A - 0.009, D - 0.012, 0], [-0.062, A - 0.009, D - 0.012, 0], [-0.05, A, D + 0.004, 0.3],
    [0.05, A, D + 0.004, 0.3], [0.062, A - 0.009, D - 0.012, 0], [B - 0.078, A - 0.009, D - 0.012, 0], [B - 0.062, A, D, 0.35], [B - cut, A, D, 0.9], [B, A - cut, D - 0.03, 1], [B, A - cut, D - 0.03, 1],
  ];
  const n = ring.length - 1;
  const corner: [number, number][] = [[1, -0.62], [1, 0.62], [0.7, 1], [-0.7, 1], [-1, 0.62], [-1, -0.62], [-0.7, -1], [0.7, -1]];
  s.grid(8, n, (u, v) => {
    const j = Math.round(v * n), [y, a, d] = ring[j]!, c = corner[Math.round(u * 8) % 8]!;
    return j === 0 || j === n ? [0, y, 0] : [c[0] * a, y, c[1] * d];
  }, {
    color: (u, v, p) => { const w = ring[Math.round(v * n)]![3], scuff = wobble[(Math.round(u * 8) * 5 + Math.round(v * n) * 3) % 40]!; return shade(mixRgb(C.steelDark, C.steelBright, w), (Math.abs(p[1]) < 0.055 ? 0.8 : 0.92) + 0.22 * scuff); },
    rough: 0.36, metal: 0.72, facet: 1, bone: BONE.steel,
  });
  // Wedged end of the handle showing through the eye.
  s.grid(8, 2, (u, v) => { const a = u * Math.PI * 2, x = A + (v < 0.6 ? 0.007 : 0.009), r = v < 0.1 ? 1 : v < 0.6 ? 0.96 : 0; return [v < 0.1 ? A - 0.01 : x, Math.cos(a) * 0.029 * r, Math.sin(a) * 0.024 * r]; }, { color: C.woodPale, rough: 0.7, facet: 0.8, bone: BONE.steel });
}

/** Something is still growing in there with him. */
function sprout(s: Sculpt) {
  const b = BONE.sprout, base: V3 = [-0.205, SOIL_Y - 0.01, 0.13];
  const stem = (pts: V3[], r: number) => s.tube(pts, (t) => [lerp(r, r * 0.6, t), lerp(r, r * 0.6, t)], 5, { color: C.leafDark, rough: 0.7, bone: b }, [0, 0, 1]);
  const tip: V3 = [-0.262, SOIL_Y + 0.15, 0.17];
  stem([base, add(base, [-0.012, 0.05, 0.012]), [-0.24, SOIL_Y + 0.1, 0.155], tip], 0.0055);
  const leaf = (at: V3, dir: V3, len: number, w: number) => {
    const d = norm(dir), side = norm(cross(d, [0, 1, 0.4]));
    const up = cross(side, d);
    for (const f of [1, -1]) s.grid(4, 6, (u, v) => { const x = (u * 2 - 1) * w * Math.sin(Math.PI * Math.min(1, v * 0.94 + 0.06)) ** 0.8; return add(add(add(at, d, v * len), side, x), up, Math.abs(x) * 0.5 - v * v * len * 0.35 + (f < 0 ? -0.001 : 0)); }, { color: (u, v) => mixRgb(C.leafDark, C.leaf, clamp(0.3 + v + Math.abs(u - 0.5))), rough: 0.6, facet: 0.5, bone: b }, [up[0] * f, up[1] * f, up[2] * f], false);
  };
  leaf(add(base, [-0.012, 0.055, 0.012]), [-1, 0.5, 0.35], 0.085, 0.022);
  leaf(add(base, [-0.016, 0.07, 0.014]), [0.55, 0.6, 0.8], 0.065, 0.019);
  const face: V3 = norm([-0.35, 0.35, 0.87]), px = norm(cross([0, 1, 0], face)), py = cross(face, px);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, d = add([px[0] * Math.cos(a), px[1] * Math.cos(a), px[2] * Math.cos(a)], py, Math.sin(a));
    s.tube([add(tip, d, 0.008), add(add(tip, d, 0.024), face, 0.003), add(tip, d, 0.036)], (t) => [0.0028, t > 0.9 ? 0.004 : 0.0088], 5, { color: C.petal, rough: 0.7, facet: 0.4, bone: b }, face);
  }
  s.blob(add(tip, face, 0.003), [0.0125, 0.0125, 0.01], 1, { color: C.yolk, rough: 0.8, facet: 0.6, bone: b });
}

const cache = new Map<string, THREE.BufferGeometry>();
const once = (name: string, make: (s: Sculpt) => void) => {
  let g = cache.get(name);
  if (!g) { const s = new Sculpt(); make(s); g = s.build(true); cache.set(name, g); }
  return g;
};

/** Gardener, hammer and sprout as one skinned mesh. Shared by everyone. */
export const gardenerGeometry = () => once('gardener', (s) => {
  torso(s); face(s); beard(s); hat(s);
  for (const k of [1, -1]) { arm(s, k); hand(s, k); }
  hammer(s);
  sprout(s);
});

/** Trousers, boots and what fills an empty fist. Only ever seen at the end. */
export const legsGeometry = () => once('legs', (s) => {
  const cloth = (k: number) => shade(C.trouser, k);
  // Small enough to vanish between the fingers when he is holding something.
  for (const b of [BONE.handL, BONE.handR]) s.blob([0, 0.014, 0], [0.05, 0.05, 0.038], 2, { color: shade(C.gloveDark, 1.2), rough: 0.8, facet: 0.4, bone: b });
  s.blob([0, 0.3, 0], [0.205, 0.105, 0.17], 3, { color: cloth(0.8), rough: 0.95, facet: 0.4, bone: BONE.hip });
  for (const k of [1, -1]) {
    const th = k > 0 ? BONE.thighL : BONE.thighR, sh = k > 0 ? BONE.shinL : BONE.shinR, ft = k > 0 ? BONE.footL : BONE.footR, K = LEG.thigh, A = K + LEG.shin;
    const bone = (p: V3): Weights => blend(th, sh, smooth(K - 0.07, K + 0.07, p[0]));
    const R = curve([[-0.05, 0.09], [0.04, 0.104], [0.2, 0.09], [K, 0.082], [K + 0.1, 0.082], [K + 0.17, 0.078]]);
    s.grid(16, 18, (u, v) => {
      const x = lerp(-0.05, K + 0.17, v), a = u * Math.PI * 2, r = R(x)[0]! + 0.006 * Math.sin(x * 62 + Math.sin(a) * 2) * smooth(0.1, 0.3, x);
      return [x, r * Math.cos(a), r * Math.sin(a)];
    }, { color: (_u, _v, p) => mixRgb(C.trouser, C.trouserDark, 0.4 + 0.4 * Math.sin(p[0] * 62 + Math.sin(Math.atan2(p[2], p[1])) * 2)), rough: 0.95, facet: 0.45, bone });
    patch(s, (x, y) => { const a = y / 0.085; return [K + x, (0.094) * Math.cos(a), 0.094 * Math.sin(a)]; }, 0.045, 0.042, C.denim, C.denimLight, 0.15, bone, [0, 1, 0]);
    // Wellington: shaft on the shin, foot on its own bone.
    s.grid(16, 7, (u, v) => { const x = lerp(K + 0.13, A + 0.015, v), a = u * Math.PI * 2, r = lerp(0.092, 0.064, smooth(0, 0.8, v)) ; return [x, r * Math.cos(a), r * Math.sin(a)]; }, { color: (_u, v) => shade(C.boot, v < 0.15 ? 0.7 : 1), rough: 0.45, facet: 0.3, bone: sh });
    s.grid(16, 6, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, r = 0.092 + Math.cos(b) * 0.007; return [K + 0.13 + Math.sin(b) * 0.009, r * Math.cos(a), r * Math.sin(a)]; }, { color: C.bootDark, rough: 0.4, facet: 0.2, bone: sh });
    // Foot space: ankle at the origin, y up, z toward the toes.
    s.ball(3, (d) => [d[0] * (0.062 + 0.012 * smooth(0, 0.8, d[2])), Math.max(-0.062, d[1] * 0.075 * (d[2] > 0.2 ? lerp(1, 0.72, d[2]) : 1) - 0.012), 0.045 + d[2] * 0.115], { color: C.boot, rough: 0.35, facet: 0.35, bone: ft });
    s.ball(2, (d) => [d[0] * 0.077, -0.066 + clamp(d[1] * 0.03, -0.009, 0.012), 0.046 + d[2] * 0.12], { color: C.sole, rough: 0.8, facet: 0.5, bone: ft });
  }
});
