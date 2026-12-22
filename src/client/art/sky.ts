import * as THREE from 'three';
import type { Mood } from './mood.ts';
import { random } from './solid.ts';
import type { Uniforms } from './surfaces.ts';
import { SKY_GLSL } from './surfaces.ts';
import { fractal } from './textures.ts';

const TONE = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

/** The whole sky on one triangle behind everything, with clouds, stars and aurora. */
export class Sky {
  readonly group = new THREE.Group();
  private readonly banks: THREE.Mesh[];
  private readonly own = {
    uNoise: { value: null as THREE.Texture | null }, uCloud: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() }, uCover: { value: 0.5 },
    uStars: { value: 0 }, uAurora: { value: 0 }, uNight: { value: 0 }, uMoon: { value: 0 }, uDisc: { value: new THREE.Vector2() }, uClimb: { value: 0 }, uView: { value: new THREE.Vector2(1, 1) },
  };

  constructor(u: Uniforms) {
    const N = 256, f = fractal(N, 4, 4, 6, 31), g = fractal(N, 8, 8, 5, 32), d = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) { d[i * 4] = f[i]! * 255; d[i * 4 + 1] = g[i]! * 255; d[i * 4 + 3] = 255; }
    const noise = new THREE.DataTexture(d, N, N);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
    noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
    this.own.uNoise.value = noise;
    const uniforms = { ...u, ...this.own };

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3));
    const dome = new THREE.Mesh(tri, new THREE.ShaderMaterial({
      uniforms, depthWrite: false,
      vertexShader: 'varying vec2 vP; uniform vec2 uView; void main() { vP = vec2(position.x * uView.x, position.y * uView.y); gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: /* glsl */`
varying vec2 vP;
uniform sampler2D uNoise;
uniform vec3 uCloud, uCloudDark;
uniform float uCover, uStars, uAurora, uMoon, uClimb;
uniform vec2 uDisc;
${SKY_GLSL}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  // vP is 0 at the middle of the screen and 0.5 at its top edge.
  float h = vP.y + 0.42;
  vec3 c = skyColor(h * 0.72);
  vec2 toDisc = vP - (uDisc - vec2(0.0, 0.42));
  float r = length(toDisc);
  if (uStars > 0.01) {
    vec2 g = vP * 34.0 + 90.0, id = floor(g), q = fract(g) - 0.5;
    float k = hash(id), s = step(0.72, k) * smoothstep(0.09 * k, 0.0, length(q - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7));
    s *= 0.55 + 0.45 * sin(uTime * (1.0 + k * 3.0) + k * 40.0);
    c += s * uStars * smoothstep(0.1, 0.6, h) * vec3(0.9, 0.95, 1.0) * (0.35 + 1.6 * step(0.95, k));
  }
  if (uAurora > 0.01) {
    for (int i = 0; i < 2; i++) {
      float fi = float(i), w = texture2D(uNoise, vec2(vP.x * 0.22 + fi * 0.37 + uTime * 0.004, 0.2 + fi * 0.4 + uTime * 0.0025)).r;
      float base = 0.42 + fi * 0.17 + (w - 0.5) * 0.55, up = h - base;
      float ray = texture2D(uNoise, vec2(vP.x * 1.3 + w * 0.8 + fi * 0.3, uTime * 0.012 + fi * 0.5)).g;
      float glow = smoothstep(-0.03, 0.03, up) * exp(-max(up, 0.0) * 5.5) * (0.25 + 1.1 * ray * ray);
      c += mix(vec3(0.12, 0.95, 0.55), vec3(0.45, 0.25, 0.95), smoothstep(0.0, 0.38, up)) * glow * uAurora * (0.62 - 0.2 * fi);
    }
  }
  float disc = smoothstep(0.052, 0.047, r);
  vec3 sun = uSunCol;
  if (uMoon > 0.01) {
    float sea = texture2D(uNoise, toDisc * 2.2 + 0.3).r, shape = smoothstep(0.047, 0.043, r);
    c = mix(c, vec3(0.86, 0.92, 1.0) * (0.75 + 0.5 * sea), shape * uMoon);
  }
  c += sun * (exp(-r * 5.0) * 0.13 + exp(-r * 16.0) * 0.18) + sun * disc * (1.0 - uMoon) * 0.9;
  vec2 p = vec2(vP.x * 0.34 + uTime * 0.0016, vP.y * 0.95 + uClimb * 0.0035);
  float n = texture2D(uNoise, p).r * 0.62 + texture2D(uNoise, p * 2.3 + vec2(uTime * 0.0011, 0.4)).g * 0.38;
  float lit = texture2D(uNoise, p + vec2(-0.012, 0.03)).r;
  float cloud = smoothstep(uCover, uCover + 0.22, n) * smoothstep(0.2, 0.55, h);
  vec3 tone = mix(uCloud, uCloudDark, clamp((n - lit) * 2.6 + 0.16, 0.0, 1.0)) + sun * exp(-r * 4.0) * 0.16;
  c = mix(c, tone, cloud * 0.72);
  gl_FragColor = vec4(c, 1.0);
  ${TONE}
}`,
    }));
    dome.frustumCulled = false;
    dome.renderOrder = 50;
    dome.matrixAutoUpdate = false;
    this.group.add(dome);
    for (const l of backdrops()) this.group.add(this.layer(l, uniforms));
    this.banks = BANKS.map((b) => this.bank(b, uniforms));
    this.group.add(...this.banks);
  }

  /** A painted, already blurred silhouette standing at its true distance, so parallax comes free. */
  private layer(l: Backdrop, uniforms: Record<string, THREE.IUniform>) {
    // Each one carries on down into mist, or its cut edge shows from high up the climb.
    const skirt = l.skirt ?? 0, plane = new THREE.PlaneGeometry(l.w, l.h + skirt), uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) * (l.h + skirt) - skirt) / l.h);
    const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMap: { value: l.map }, uFar: { value: l.far }, uBase: { value: l.y }, uTall: { value: l.h } },
      transparent: true, depthWrite: false, premultipliedAlpha: true,
      vertexShader: 'varying vec2 vUv2; varying float vY; void main() { vUv2 = uv; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
varying vec2 vUv2; varying float vY;
uniform sampler2D uMap;
uniform float uFar, uNight, uBase, uTall;
${SKY_GLSL}
void main() {
  vec4 t = texture2D(uMap, vUv2);
  if (t.a < 0.004) discard;
  vec2 k = t.rg / t.a;
  t.a *= smoothstep(0.0, 0.06, vUv2.x) * smoothstep(1.0, 0.94, vUv2.x);
  vec3 air = mix(uSkyLow, uSkyMid, 0.6);
  vec3 c = mix(uShade * (0.5 + 1.1 * k.r), air * (0.7 + 0.42 * k.r), uFar);
  c += uSunCol * k.r * k.r * 0.16;
  // Mist pools at the foot.
  c = mix(c, air, (1.0 - smoothstep(0.0, 0.4, (vY - uBase) / uTall)) * 0.45);
  c = mix(c, air, smoothstep(0.0, 9.0, uBase - vY));
  c += vec3(1.0, 0.62, 0.25) * k.g * (0.1 + 1.7 * uNight);
  gl_FragColor = vec4(c, 1.0);
  ${TONE}
  gl_FragColor *= t.a;
}`,
    }));
    m.position.set(l.x, l.y + (l.h - skirt) / 2, l.z);
    m.renderOrder = -200 + l.z * 0.1;
    m.updateMatrixWorld();
    m.matrixAutoUpdate = false;
    return m;
  }

  /** A long soft strip of cloud. Seen from above, a stack of them is a sea. */
  private bank(b: Bank, uniforms: Record<string, THREE.IUniform>) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSeed: { value: b.z * 0.137 }, uDense: { value: b.dense }, uSize: { value: new THREE.Vector2(b.w, b.h) } },
      transparent: true, depthWrite: false, premultipliedAlpha: true,
      vertexShader: 'varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
varying vec2 vQ;
uniform sampler2D uNoise;
uniform vec3 uCloud, uCloudDark;
uniform float uSeed, uDense;
uniform vec2 uSize;
${SKY_GLSL}
void main() {
  vec2 p = vec2(vQ.x * uSize.x / uSize.y, vQ.y) * 0.21 + vec2(uSeed + uTime * 0.0014, uSeed * 1.7);
  float big = texture2D(uNoise, p).r, puff = big * 0.62 + texture2D(uNoise, p * 2.7 + 0.3).g * 0.38;
  float body = 1.0 - smoothstep(0.12, 0.62, abs(vQ.y - 0.36) + 0.06), top = 0.75;
  float a = smoothstep(0.5, 0.95, puff * 0.72 + body * 0.72) * smoothstep(0.0, 0.16, vQ.y) * smoothstep(1.0, 0.8, vQ.y) * uDense;
  a *= smoothstep(0.0, 0.08, vQ.x) * smoothstep(1.0, 0.92, vQ.x);
  if (a < 0.004) discard;
  vec3 c = mix(uCloudDark, uCloud, smoothstep(0.15, 0.8, vQ.y / top + (puff - 0.5) * 1.1));
  gl_FragColor = vec4(mix(c, uSkyLow, 0.25), 1.0);
  ${TONE}
  gl_FragColor *= a;
}`,
    }));
    m.position.set(b.x, b.y, b.z);
    m.renderOrder = -200 + b.z * 0.1;
    m.updateMatrixWorld();
    m.matrixAutoUpdate = false;
    return m;
  }

  /** Thins out the cloud banks, which cost the most where the sky is open. */
  simple(on: boolean) { this.banks.forEach((b, i) => { b.visible = !on || i % 2 === 1; }); }

  update(mood: Mood, climb: number, aspect: number) {
    const o = this.own;
    o.uCloud.value.copy(mood.cloud); o.uCloudDark.value.copy(mood.cloudDark); o.uCover.value = mood.cover;
    o.uStars.value = mood.stars; o.uAurora.value = mood.aurora; o.uMoon.value = mood.moon; o.uNight.value = mood.night;
    o.uDisc.value.set(mood.discX, mood.discY); o.uClimb.value = climb; o.uView.value.set(aspect * 0.5, 0.5);
  }
}

interface Bank { x: number; y: number; z: number; w: number; h: number; dense: number }
const BANKS: Bank[] = [
  // Mist over the pond.
  { x: -14, y: 1.1, z: -50, w: 150, h: 3.4, dense: 0.5 }, { x: -20, y: 5, z: -84, w: 230, h: 11, dense: 0.55 },
  // Drifting past the rooftops.
  { x: -30, y: 37, z: -62, w: 170, h: 13, dense: 0.45 }, { x: 20, y: 50, z: -120, w: 330, h: 26, dense: 0.6 },
  // The cloud sea below the clock and the ice.
  { x: 0, y: 63, z: -46, w: 170, h: 13, dense: 0.6 }, { x: 0, y: 66, z: -80, w: 260, h: 20, dense: 0.85 }, { x: 0, y: 70, z: -135, w: 380, h: 28, dense: 0.95 }, { x: 0, y: 76, z: -215, w: 560, h: 40, dense: 1 },
];

interface Backdrop { map: THREE.Texture; x: number; y: number; z: number; w: number; h: number; far: number; skirt?: number }

/** Red is shading, green is lamplight, alpha is the shape. */
type Pen = CanvasRenderingContext2D;
const ink = (v: number) => `rgb(${Math.round(v * 255)},0,0)`;
const LAMP = 'rgb(130,255,0)';

function picture(w: number, h: number, blur: number, draw: (c: Pen) => void): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  draw(c);
  const src = c.getImageData(0, 0, w, h).data, a = new Float32Array(w * h * 3), b = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) { const k = src[i * 4 + 3]! / 255; a[i * 3] = src[i * 4]! * k; a[i * 3 + 1] = src[i * 4 + 1]! * k; a[i * 3 + 2] = k * 255; }
  // Two box blurs each way are close enough to a lens.
  const pass = (from: Float32Array, to: Float32Array, n: number, m: number, sn: number, sm: number) => {
    const r = Math.max(1, Math.round(blur)), size = r * 2 + 1;
    for (let j = 0; j < m; j++) for (let ch = 0; ch < 3; ch++) {
      const at = (i: number) => (j * sm + Math.max(0, Math.min(n - 1, i)) * sn) * 3 + ch;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += from[at(i)]!;
      for (let i = 0; i < n; i++) { to[at(i)] = sum / size; sum += from[at(i + r + 1)]! - from[at(i - r)]!; }
    }
  };
  if (blur > 0) for (let k = 0; k < 2; k++) { pass(a, b, w, h, 1, w); pass(b, a, h, w, w, 1); }
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3, o = ((h - 1 - y) * w + x) * 4;
    out[o] = a[i]!; out[o + 1] = a[i + 1]!; out[o + 3] = a[i + 2]!;
  }
  const t = new THREE.DataTexture(out, w, h);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Peaks as [across, height, half width], all 0 to 1. Slopes facing left catch the light and the tops hold snow. */
function range(c: Pen, w: number, h: number, seed: number, base: number, snow: number, peaks: [number, number, number][]) {
  const N = 512, rough = fractal(N, 5, 5, 7, seed, 0.55), fold = fractal(N, 9, 4, 6, seed + 1, 0.55), img = c.createImageData(w, h), d = img.data;
  const at = (f: Float32Array, x: number, y: number) => f[(Math.floor(y) & (N - 1)) * N + (Math.floor(x) & (N - 1))]!;
  for (let x = 0; x < w; x++) {
    let top = base + (at(rough, x * 0.5, 40) - 0.5) * 0.12;
    for (const [px, ph, pw] of peaks) { const k = Math.abs(x / w - px) / pw; top = Math.max(top, ph * (1 - k * (0.72 + 0.28 * k)) + (at(rough, x * 0.9, ph * 400) - 0.5) * 0.16 * Math.min(1, k * 3 + 0.25) * ph); }
    for (let y = 0; y < h; y++) {
      const v = 1 - y / h;
      if (v > top) continue;
      const deep = top - v, sx = x * 0.8 + (at(rough, x * 0.4, y * 0.4) - 0.5) * 70, sy = y * 0.55, lit = (at(fold, sx + 5, sy) - at(fold, sx - 5, sy)) * 4.5;
      const cap = Math.max(0, Math.min(1, (v - snow + (at(rough, x, y) - 0.5) * 0.34) * 7)), o = (y * w + x) * 4;
      d[o] = 255 * Math.max(0, Math.min(1, 0.36 + lit * (0.4 + cap * 0.35) + cap * 0.42 - deep * 0.18)); d[o + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
}

function backdrops(): Backdrop[] {
  const out: Backdrop[] = [];
  // Far bank of the pond: reeds, firs and a boat shed.
  out.push({ x: -10, y: -0.6, z: -58, w: 120, h: 10.5, far: 0.18, map: picture(1024, 128, 1.2, (c) => {
    const r = random(5);
    c.fillStyle = ink(0.35); c.beginPath(); c.moveTo(0, 128);
    for (let x = 0; x <= 1024; x += 16) c.lineTo(x, 112 - 9 * Math.sin(x * 0.011) - 5 * r());
    c.lineTo(1024, 128); c.fill();
    for (let i = 0; i < 95; i++) {
      const x = r() * 1024, t = 24 + r() ** 2 * 62, b = 116, wide = t * 0.17;
      c.fillStyle = ink(0.22 + r() * 0.25);
      for (let k = 0; k < 4; k++) { const y = b - t * (0.12 + k * 0.22), q = wide * (1 - k * 0.2); c.beginPath(); c.moveTo(x - q, y); c.lineTo(x, y - t * 0.36); c.lineTo(x + q, y); c.fill(); }
      c.fillRect(x - 1, b - t * 0.15, 2, t * 0.15);
    }
    c.fillStyle = ink(0.55); c.fillRect(300, 92, 40, 24); c.fillStyle = ink(0.3); c.beginPath(); c.moveTo(294, 93); c.lineTo(320, 76); c.lineTo(346, 93); c.fill();
    c.fillStyle = LAMP; c.fillRect(314, 100, 6, 7);
  }) });
  // The heap itself, seen small across the valley, with everything still to come standing on it.
  out.push({ x: -31, y: -4, z: -112, w: 58, h: 70, far: 0.3, skirt: 45, map: picture(768, 820, 1.5, (c) => { c.translate(-170, 0); landmarks(c); }) });
  // Low enough that the start still has sky, far enough that they sink slowly through the whole climb.
  out.push({ x: 82, y: -8, z: -126, w: 150, h: 46, far: 0.4, skirt: 45, map: picture(512, 200, 1.6, (c) => range(c, 512, 200, 8, 0.2, 1.2, [[0.3, 0.6, 0.3], [0.66, 0.95, 0.36], [0.95, 0.6, 0.3]])) });
  out.push({ x: 0, y: -26, z: -235, w: 460, h: 88, far: 0.5, skirt: 70, map: picture(1024, 256, 1.6, (c) => range(c, 1024, 256, 17, 0.36, 0.9, [[0.08, 0.72, 0.16], [0.24, 0.6, 0.18], [0.4, 0.86, 0.16], [0.56, 0.62, 0.14], [0.7, 0.8, 0.17], [0.9, 0.95, 0.2]])) });
  out.push({ x: 0, y: -70, z: -610, w: 1250, h: 182, far: 0.66, skirt: 70, map: picture(1024, 256, 1.5, (c) => range(c, 1024, 256, 23, 0.42, 0.6, [[0.05, 0.78, 0.13], [0.2, 0.7, 0.13], [0.335, 0.97, 0.15], [0.45, 0.74, 0.1], [0.575, 0.86, 0.13], [0.72, 0.72, 0.13], [0.88, 0.92, 0.15]])) });
  return out;
}

/** 1024 by 820: a heap with a greenhouse, chimney, roofs, crane, clock tower and bell tower. */
function landmarks(c: Pen) {
  const r = random(41), H = 820;
  // The pile: hundreds of slabs, narrower toward the top.
  for (let i = 0; i < 620; i++) {
    const t = r(), y = H - t * 700, half = 250 * (1 - t) ** 0.85 + 40 + 24 * Math.sin(t * 17), x = 560 + 40 * Math.sin(t * 9) + (r() - 0.5) * 2 * half, s = 16 + r() * 38 * (1.15 - t);
    c.save(); c.translate(x, y); c.rotate((r() - 0.5) * 1.2); c.fillStyle = ink(0.3 + 0.16 * (540 - x) / 300 + r() * 0.13);
    c.beginPath(); c.moveTo(-s, s * 0.5); c.lineTo(-s * 0.7, -s * 0.4); c.lineTo(s * 0.1, -s * 0.62); c.lineTo(s, -s * 0.2); c.lineTo(s * 0.8, s * 0.6); c.fill(); c.restore();
  }
  const poly = (v: number | string, ...p: number[]) => { c.fillStyle = typeof v === 'number' ? ink(v) : v; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.closePath(); c.fill(); };
  const line = (v: number, w: number, ...p: number[]) => { c.strokeStyle = ink(v); c.lineWidth = w; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.stroke(); };
  // Greenhouse.
  c.strokeStyle = ink(0.75); c.lineWidth = 4;
  c.beginPath(); c.arc(262, 640, 62, Math.PI, 0); c.lineTo(324, 690); c.lineTo(200, 690); c.closePath(); c.stroke();
  for (let i = 1; i < 6; i++) { line(0.7, 2.5, 200 + i * 20.7, 690, 200 + i * 20.7, 640 - Math.sqrt(Math.max(0, 62 * 62 - (i * 20.7 - 62) ** 2))); }
  line(0.7, 2.5, 200, 662, 324, 662); line(0.7, 2.5, 202, 620, 322, 620);
  // Chimney.
  poly(0.42, 792, 640, 800, 470, 836, 470, 846, 640); poly(0.6, 794, 474, 794, 458, 842, 458, 842, 474); poly(0.6, 798, 530, 838, 530, 839, 540, 797, 540);
  // Roofs.
  for (const [x, y, w, h] of [[640, 470, 96, 60], [700, 500, 80, 44], [408, 500, 90, 56]] as const) { poly(0.38, x, y, x + w, y, x + w, y + h, x, y + h); poly(0.62, x - 8, y + 2, x + w * 0.5, y - 36, x + w + 8, y + 2); poly(LAMP, x + 16, y + 16, x + 26, y + 16, x + 26, y + 30, x + 16, y + 30); poly(LAMP, x + w - 30, y + 14, x + w - 20, y + 14, x + w - 20, y + 28, x + w - 30, y + 28); }
  // Crane.
  line(0.35, 5, 452, 420, 452, 236); line(0.35, 5, 474, 420, 474, 236);
  for (let y = 236; y < 420; y += 22) { line(0.35, 2.5, 452, y, 474, y + 22); line(0.35, 2.5, 474, y, 452, y + 22); }
  line(0.4, 6, 300, 238, 540, 238); line(0.4, 4, 300, 238, 462, 206, 540, 238); line(0.4, 4, 462, 236, 462, 196);
  for (let x = 300; x < 530; x += 20) line(0.35, 2, x, 238, x + 10, 238 - 14 * (1 - Math.abs(x - 462) / 170), x + 20, 238);
  line(0.35, 2, 330, 238, 330, 300); poly(0.45, 318, 300, 342, 300, 342, 318, 318, 318); poly(0.5, 512, 240, 540, 240, 540, 264, 512, 264);
  // Clock tower, light on.
  poly(0.4, 634, 400, 638, 232, 698, 232, 702, 400); poly(0.6, 628, 234, 668, 168, 708, 234); c.fillStyle = LAMP; c.beginPath(); c.arc(668, 268, 19, 0, 7); c.fill(); line(0.1, 3, 668, 268, 668, 254); line(0.1, 3, 668, 268, 678, 273);
  // Bell tower on the peak.
  poly(0.42, 540, 170, 545, 74, 554, 74, 554, 170); poly(0.42, 586, 170, 586, 74, 595, 74, 600, 170); poly(0.5, 540, 124, 600, 124, 600, 134, 540, 134); poly(0.62, 534, 76, 570, 34, 606, 76); poly(0.7, 562, 98, 578, 98, 583, 116, 557, 116); line(0.6, 3, 570, 34, 570, 14);
}
