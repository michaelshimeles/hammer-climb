import * as THREE from 'three';
import type { Decor, Level } from '../../shared/types.ts';
import type { Baker } from './bake.ts';
import type { ArtKit, DecorBuilder, MaterialName } from './kit.ts';
import { noise2, random } from './solid.ts';
import { WATER_Y } from './water.ts';

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Left and right edge of the mountain's body at a height, worked out from where the climb goes. */
export function bodyAt(level: Level, y: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  const r = level.route;
  for (let i = 0; i + 1 < r.length; i++) {
    const a = r[i]!, b = r[i + 1]!;
    for (let k = 0; k <= 4; k++) {
      const py = a.y + ((b.y - a.y) * k) / 4, px = a.x + ((b.x - a.x) * k) / 4, w = Math.abs(py - y);
      // Rows further away count for less, so the edge follows the path without steps.
      if (w < 6) { lo = Math.min(lo, px + w * 0.45); hi = Math.max(hi, px - w * 0.45); }
    }
  }
  if (lo === Infinity) { lo = level.spawn[0]; hi = lo; }
  const top = level.summitY, tip = smooth(top - 26, top + 1, y);
  const left = lo - 2.6 + 1.5 * (noise2(y * 0.22, 3, 9) - 0.5) + tip * 1.6;
  // The garden keeps open sky behind it. The heap only starts where the climb does.
  const start = 8.4 + 0.8 * noise2(y * 0.5, 1, 2);
  const crane = level.sections.find((s) => s.id === 'crane'), lift = crane ? smooth(crane.fromY + 1, crane.fromY + 5, y) * (1 - smooth(crane.fromY + 9, crane.fromY + 13, y)) * 7 : 0;
  return [(y < 30 ? Math.max(left, start) : left) + lift, hi + 15 - tip * 12.4 + 2 * (noise2(y * 0.2, 8, 4) - 0.5)];
}

const ROCKS: [number, MaterialName[]][] = [
  [0, ['sandstone', 'granite', 'sandstone', 'soil']], [22, ['sandstone', 'granite', 'slate']], [46, ['sandstone', 'sandstone', 'granite']],
  [72, ['slate', 'granite', 'slate']], [86, ['slate', 'granite', 'ice']], [101, ['granite', 'slate', 'sandstone']],
];

/** The dark bulk behind the climb: big stacked rock with abandoned things wedged in it. */
export function buildHeap(level: Level, kit: ArtKit, baker: Baker, decor: Record<string, DecorBuilder>) {
  const r = random(99), top = level.summitY - 5;
  const shade = (v: number) => `#${new THREE.Color(v, v * 0.97, v * 0.94).getHexString()}`;
  for (const [z, gapX, gapY, size] of [[-10.5, 4.4, 3.6, 3.1], [-6.4, 3.3, 2.6, 2.15]] as const) {
    let row = 0;
    for (let y = -2.5; y < top; y += gapY, row++) {
      const [lo, hi] = bodyAt(level, y), back = z < -8, a = lo + (back ? -1.6 : 0.6), b = hi + (back ? 3 : 0);
      for (let x = a + (row % 2) * gapX * 0.5; x < b; x += gapX * (0.85 + r() * 0.3)) {
        const edge = Math.min(1, (x - a) / 5 + 0.62), s = size * edge * (0.8 + r() * 0.45), kinds = [...ROCKS].reverse().find((k) => y >= k[0])?.[1] ?? ROCKS[0]![1];
        const m = kit.boulder(s * (1.1 + r() * 0.4), s * (0.75 + r() * 0.35), s * 0.85, kinds[Math.floor(r() * kinds.length)]!, { seed: Math.floor(r() * 9000), tint: shade(0.36 + r() * 0.22) });
        m.position.set(x, y + (r() - 0.5), z + (r() - 0.5) * 1.6);
        m.rotation.z = (r() - 0.5) * 0.8;
        baker.add(m, 0, false);
      }
    }
  }
  // Reeds and stones where the garden meets the pond.
  for (let x = -13; x < 13; x += 0.8 + r() * 1.7) {
    const o = decor[r() < 0.72 ? 'reeds' : 'stones']?.({ look: '', x: 0, y: 0, seed: Math.floor(r() * 9000) }, kit);
    if (!o) continue;
    o.position.set(x, WATER_Y + 0.04, -5.1 - r() * 2.6);
    o.scale.setScalar(0.9 + r() * 0.8);
    baker.add(o, 0, false);
  }
  // Things people started and gave up on, half buried.
  const junk = ['crate', 'barrel', 'ladder', 'post', 'deadbranch', 'shrub', 'bucket', 'beam', 'wheel', 'frame', 'pipe', 'chair'];
  for (let y = 1.5; y < top; y += 1.15) {
    const [lo, hi] = bodyAt(level, y), x = lo + 0.5 + r() * Math.max(1, Math.min(hi - lo, 22) - 1), pick = junk[Math.floor(r() * junk.length)]!, s = 1.1 + r() * 1.1, seed = Math.floor(r() * 9000);
    if (y > 84 && (pick === 'shrub' || pick === 'barrel')) continue;
    const o = decor[pick]?.({ look: pick, x: 0, y: 0, seed, opts: { tint: shade(0.62) } } as Decor, kit) ?? scrap(kit, pick, r);
    o.position.set(x, y, -4 - r() * 1.1);
    o.rotation.set((r() - 0.5) * 0.4, (r() - 0.5) * 1.4, (r() - 0.5) * 1.5);
    o.scale.setScalar(s);
    baker.add(o, 0, false);
  }
}

function scrap(kit: ArtKit, what: string, r: () => number): THREE.Object3D {
  const g = new THREE.Group(), tint = '#a89a8a', put = (o: THREE.Object3D, x: number, y: number, rz = 0) => { o.position.set(x, y, 0); o.rotation.z = rz; g.add(o); };
  if (what === 'wheel') {
    g.add(kit.mesh(new THREE.TorusGeometry(0.55, 0.06, 6, 20), 'darkwood', tint));
    for (let i = 0; i < 4; i++) put(kit.block(1.06, 0.05, 0.05, 'wood', tint), 0, 0, (i * Math.PI) / 4);
    g.add(kit.mesh(new THREE.SphereGeometry(0.1, 8, 6), 'iron'));
  } else if (what === 'frame') {
    for (const s of [-1, 1]) { put(kit.block(0.07, 1.3, 0.06, 'paint', tint), s * 0.45, 0); put(kit.block(0.97, 0.07, 0.06, 'paint', tint), 0, s * 0.62); }
    put(kit.block(0.04, 1.2, 0.04, 'paint', tint), 0, 0); put(kit.block(0.9, 0.04, 0.04, 'paint', tint), 0, 0);
  } else if (what === 'pipe') g.add(kit.tube([[0, -0.9, 0], [0, 0.3, 0], [0.25, 0.7, 0], [0.9, 0.8, 0]], 0.11, 'rust'));
  else if (what === 'chair') {
    for (const x of [-0.2, 0.2]) { put(kit.block(0.05, 0.95, 0.05, 'wood', tint), x, 0.47); const l = kit.block(0.05, 0.45, 0.05, 'wood', tint); l.position.set(x, 0.22, 0.4); g.add(l); }
    const seat = kit.block(0.48, 0.05, 0.46, 'wood', tint); seat.position.set(0, 0.46, 0.2); g.add(seat);
    for (const y of [0.65, 0.85]) put(kit.block(0.4, 0.09, 0.03, 'wood', tint), 0, y);
  } else put(kit.block(2.2 + r(), 0.16, 0.14, 'darkwood', tint), 0, 0);
  return g;
}
