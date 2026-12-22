import * as THREE from 'three';

/** Light and air at one height. Everything between two entries is a smooth blend. */
interface Key {
  y: number;
  /** Sky from high to low, then the dark that distance fades to. */
  top: string; mid: string; low: string; shade: string;
  cloud: string; cloudDark: string; cover: number;
  sun: string; power: number;
  /** Where light comes from, degrees. 0 is behind the camera, negative is from the left. */
  turn: number; lift: number;
  /** Where the disc hangs on screen: across from the centre, and up. */
  disc: [number, number]; moon: number;
  above: string; below: string; fill: number;
  haze: number; stars: number; aurora: number; night: number; exposure: number;
}

const KEYS: Key[] = [
  // Misty peach dawn over the pond.
  { y: 0, top: '#b7a9c6', mid: '#ffc3a0', low: '#fff0cc', shade: '#a08a92', cloud: '#fff3e0', cloudDark: '#eeb09c', cover: 0.62, sun: '#ffd0a0', power: 3.6, turn: -52, lift: 30, disc: [-0.62, 0.47], moon: 0, above: '#ffdcc0', below: '#8a6a5c', fill: 1.15, haze: 0.11, stars: 0, aurora: 0, night: 0.25, exposure: 1.12 },
  // Clear warm day.
  { y: 13, top: '#3d8dc4', mid: '#93cbe0', low: '#e6f0e6', shade: '#58788a', cloud: '#fffaf0', cloudDark: '#a9c0c8', cover: 0.64, sun: '#fff0d0', power: 4, turn: -38, lift: 48, disc: [-0.8, 0.98], moon: 0, above: '#d6ecf4', below: '#8d7a5c', fill: 1.05, haze: 0.15, stars: 0, aurora: 0, night: 0, exposure: 1.10 },
  { y: 36, top: '#3f86ba', mid: '#a5cfdc', low: '#f3ead2', shade: '#586e80', cloud: '#fff4e0', cloudDark: '#b0b4b8', cover: 0.59, sun: '#ffe9c0', power: 4, turn: -42, lift: 44, disc: [-0.85, 0.9], moon: 0, above: '#d8e6ec', below: '#94785a', fill: 1.1, haze: 0.13, stars: 0, aurora: 0, night: 0, exposure: 1.10 },
  { y: 52, top: '#6c93b0', mid: '#f0cf9a', low: '#ffe3a4', shade: '#6c5c62', cloud: '#ffe3b0', cloudDark: '#b89880', cover: 0.59, sun: '#ffd890', power: 4, turn: -50, lift: 36, disc: [-0.7, 0.66], moon: 0, above: '#f0dcc0', below: '#8f6a4c', fill: 1.05, haze: 0.15, stars: 0, aurora: 0, night: 0.1, exposure: 1.12 },
  // Golden late afternoon by the crane.
  { y: 66, top: '#8a7f98', mid: '#f6a75c', low: '#ffd27a', shade: '#5e4150', cloud: '#ffcf80', cloudDark: '#a8645a', cover: 0.55, sun: '#ffb658', power: 3.8, turn: -58, lift: 26, disc: [-0.52, 0.45], moon: 0, above: '#f0c8a0', below: '#8a5440', fill: 0.98, haze: 0.18, stars: 0, aurora: 0, night: 0.3, exposure: 1.14 },
  // Violet dusk by the clock.
  { y: 80, top: '#2b2c5c', mid: '#8a5590', low: '#f58d78', shade: '#43315a', cloud: '#e88f94', cloudDark: '#4a3768', cover: 0.53, sun: '#ff9c80', power: 2.5, turn: -60, lift: 24, disc: [-0.4, 0.3], moon: 0, above: '#a08cc8', below: '#5c3a50', fill: 1.5, haze: 0.14, stars: 0.35, aurora: 0, night: 0.85, exposure: 1.21 },
  // Blue night on the ice.
  { y: 91, top: '#060c26', mid: '#132a58', low: '#2f5e8c', shade: '#13244a', cloud: '#3f628c', cloudDark: '#0f1c3c', cover: 0.69, sun: '#b8d4ff', power: 2.5, turn: -36, lift: 46, disc: [0.55, 0.74], moon: 1, above: '#5f86c8', below: '#20304e', fill: 1.35, haze: 0.12, stars: 1, aurora: 1, night: 1, exposure: 1.30 },
  { y: 100, top: '#0a1232', mid: '#24386c', low: '#7a6a94', shade: '#1f2a52', cloud: '#7a7aa8', cloudDark: '#1c2448', cover: 0.64, sun: '#c4d2ff', power: 2.4, turn: -34, lift: 42, disc: [0.62, 0.6], moon: 1, above: '#6c86c4', below: '#30304e', fill: 1.3, haze: 0.11, stars: 0.9, aurora: 0.6, night: 1, exposure: 1.28 },
  // First light at the bell.
  { y: 112, top: '#2c4478', mid: '#b98fae', low: '#ffc79a', shade: '#5c587e', cloud: '#ffd0b0', cloudDark: '#6c5c86', cover: 0.59, sun: '#ffc896', power: 3.2, turn: -54, lift: 24, disc: [-0.45, 0.36], moon: 0, above: '#c0b4d8', below: '#7a5a60', fill: 1.2, haze: 0.1, stars: 0.3, aurora: 0.1, night: 0.6, exposure: 1.19 },
];

type Colors = 'top' | 'mid' | 'low' | 'shade' | 'cloud' | 'cloudDark' | 'sun' | 'above' | 'below';
type Numbers = 'cover' | 'power' | 'turn' | 'lift' | 'moon' | 'fill' | 'haze' | 'stars' | 'aurora' | 'night' | 'exposure';
export type Mood = Record<Colors, THREE.Color> & Record<Numbers, number> & { discX: number; discY: number };

const COLOR_KEYS: Colors[] = ['top', 'mid', 'low', 'shade', 'cloud', 'cloudDark', 'sun', 'above', 'below'];
const NUMBER_KEYS: Numbers[] = ['cover', 'power', 'turn', 'lift', 'moon', 'fill', 'haze', 'stars', 'aurora', 'night', 'exposure'];
const READY = KEYS.map((k) => ({ ...k, colors: Object.fromEntries(COLOR_KEYS.map((c) => [c, new THREE.Color(k[c])])) as Record<Colors, THREE.Color> }));

export function createMood(): Mood {
  const m = { discX: 0, discY: 0 } as Mood;
  for (const c of COLOR_KEYS) m[c] = new THREE.Color();
  return m;
}

export function moodAt(y: number, out: Mood) {
  let i = 0;
  while (i < READY.length - 2 && y > READY[i + 1]!.y) i++;
  const a = READY[i]!, b = READY[i + 1]!, t = Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y))), k = t * t * (3 - 2 * t);
  for (const c of COLOR_KEYS) out[c].copy(a.colors[c]).lerp(b.colors[c], k);
  for (const n of NUMBER_KEYS) out[n] = a[n] + (b[n] - a[n]) * k;
  out.discX = a.disc[0] + (b.disc[0] - a.disc[0]) * k;
  out.discY = a.disc[1] + (b.disc[1] - a.disc[1]) * k;
}
