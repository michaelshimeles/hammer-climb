import * as THREE from 'three';
import type { MaterialName } from './kit.ts';

// This file and what it imports also run in the worker, so the shaders stay out of it.

export type SurfaceKind = 'solid' | 'soft' | 'glass';
export const kindOf = (m: MaterialName): SurfaceKind => (m === 'glass' ? 'glass' : m === 'leaf' || m === 'cloth' ? 'soft' : 'solid');

/** Plain data for one merged mesh, so a worker can build it and hand it over without copying. */
export interface Batch {
  kind: SurfaceKind | 'other';
  /** Set when `kind` is 'other': a look's own material. */
  paint?: Paint | THREE.Material;
  cast: boolean;
  arrays: Record<string, { data: Float32Array | Int8Array | Uint8Array; size: number; normalized: boolean }>;
  index: Uint16Array | Uint32Array | null;
  center: [number, number, number];
  radius: number;
}

/** A glow on something that never moves. */
export interface Spark { color: [number, number, number]; power: number; reach: number; flicker: boolean; at: [number, number, number]; /** Width of the halo in metres, 0 for none. */ halo: number }

/** A look's own material, reduced to what can be sent between threads. */
export interface Paint {
  type: 'MeshStandardMaterial' | 'MeshBasicMaterial';
  color: [number, number, number]; emissive: [number, number, number]; emissiveIntensity: number; roughness: number; metalness: number;
  opacity: number; transparent: boolean; side: THREE.Side; flatShading: boolean; blending: THREE.Blending; vertexColors: boolean; depthWrite: boolean; toneMapped: boolean; fog: boolean;
}

/** Null when the material holds something a `Paint` cannot, such as a texture or its own shader. */
export function paintOf(m: THREE.Material): Paint | null {
  if (m.type !== 'MeshStandardMaterial' && m.type !== 'MeshBasicMaterial') return null;
  if (Object.values(m).some((v) => (v as THREE.Texture | null)?.isTexture) || Object.hasOwn(m, 'onBeforeCompile')) return null;
  const s = m as THREE.MeshStandardMaterial, rgb = (c?: THREE.Color): [number, number, number] => (c ? [c.r, c.g, c.b] : [0, 0, 0]);
  return {
    type: m.type, color: rgb(s.color), emissive: rgb(s.emissive), emissiveIntensity: s.emissiveIntensity ?? 1, roughness: s.roughness ?? 1, metalness: s.metalness ?? 0,
    opacity: m.opacity, transparent: m.transparent, side: m.side, flatShading: !!s.flatShading, blending: m.blending, vertexColors: m.vertexColors, depthWrite: m.depthWrite, toneMapped: m.toneMapped, fog: !!s.fog,
  };
}

const paints = new Map<string, THREE.Material>();
/** Equal paints share one material. */
export function materialOf(p: Paint): THREE.Material {
  const key = JSON.stringify(p);
  let m = paints.get(key);
  if (!m) {
    const { type, color, emissive, emissiveIntensity, roughness, metalness, flatShading, ...rest } = p;
    m = type === 'MeshBasicMaterial' ? new THREE.MeshBasicMaterial(rest) : new THREE.MeshStandardMaterial({ ...rest, emissiveIntensity, roughness, metalness, flatShading, emissive: new THREE.Color(...emissive) });
    (m as THREE.MeshStandardMaterial).color.setRGB(...color);
    // Added light looks the same in any order, so back and front need not be separate draws.
    m.forceSinglePass = p.blending === THREE.AdditiveBlending;
    paints.set(key, m);
  }
  return m;
}

export function meshOf(b: Batch, surfaces: Record<SurfaceKind, THREE.Material>): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(b.arrays)) g.setAttribute(name, new THREE.BufferAttribute(a.data, a.size, a.normalized));
  if (b.index) g.setIndex(new THREE.BufferAttribute(b.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...b.center), b.radius);
  const m = new THREE.Mesh(g, b.kind !== 'other' ? surfaces[b.kind] : (b.paint as THREE.Material).isMaterial ? (b.paint as THREE.Material) : materialOf(b.paint as Paint));
  m.castShadow = b.cast;
  m.receiveShadow = b.kind !== 'glass';
  m.matrixAutoUpdate = false;
  m.userData.surface = b.kind;
  if (b.kind === 'glass') m.renderOrder = 5;
  return m;
}

const halos = new Map<number, THREE.SpriteMaterial>();
let haloMap: THREE.DataTexture | undefined;
/** Soft round glow in a colour. */
export function haloMaterial(c: THREE.Color): THREE.SpriteMaterial {
  if (!haloMap) {
    const n = 64, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 31.5, y - 31.5) / 31.5, v = Math.max(0, 1 - r);
      d.set([255, 255, 255, Math.round(255 * Math.min(1, v ** 3 * 0.75 + Math.max(0, 1 - r * 5) * 0.6))], (y * n + x) * 4);
    }
    haloMap = new THREE.DataTexture(d, n, n);
    haloMap.magFilter = haloMap.minFilter = THREE.LinearFilter;
    haloMap.needsUpdate = true;
  }
  const key = c.getHex();
  let m = halos.get(key);
  if (!m) { m = new THREE.SpriteMaterial({ map: haloMap, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }); halos.set(key, m); }
  return m;
}
