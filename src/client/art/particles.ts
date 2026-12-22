import * as THREE from 'three';
import type { SurfaceId } from '../../shared/types.ts';
import { random } from './solid.ts';

const MAX = 420;

interface Recipe { dust: string; chip: string; spark?: string }
const RECIPES: Record<SurfaceId, Recipe> = {
  stone: { dust: '#d9b48a', chip: '#a87a50' }, brick: { dust: '#cc8c70', chip: '#97432e' }, wood: { dust: '#d2b48c', chip: '#b98750' },
  metal: { dust: '#a39a90', chip: '#6b625a', spark: '#ffc46b' }, glass: { dust: '#d8ece8', chip: '#c8f0ea', spark: '#e8ffff' }, ice: { dust: '#e2f2ff', chip: '#c4e6ff', spark: '#d8f2ff' }, fabric: { dust: '#ddccae', chip: '#c9b48c' },
};

/** Short-lived bits: dust, chips and sparks. One draw call, fixed memory. */
export class Particles {
  readonly points: THREE.Points;
  readonly air: THREE.Points;
  /** Set each frame so sizes stay right at any window height: pixels per metre at one metre away. */
  readonly scale = { value: 1000 };
  private readonly airUniforms: Record<string, THREE.IUniform>;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 4);
  private readonly look = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 3);
  /** Age, life, gravity, drag, base size, grow, base alpha. */
  private readonly data = new Float32Array(MAX * 7);
  private next = 0;
  private live = 0;
  private readonly r = random(3);
  private readonly c = new THREE.Color();

  constructor(light: THREE.IUniform<THREE.Color>) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLook', new THREE.BufferAttribute(this.look, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uScale: this.scale, uLight: light }, transparent: true, depthWrite: false, premultipliedAlpha: true,
      vertexShader: /* glsl */`
attribute vec4 aColor; attribute vec3 aLook;
uniform float uScale;
varying vec4 vC; varying vec2 vL;
void main() { vC = aColor; vL = aLook.yz; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = aLook.x * uScale / -v.z; }`,
      // Kind 0 is soft dust, 1 is a chip, 2 is a spark that adds light.
      fragmentShader: /* glsl */`
varying vec4 vC; varying vec2 vL;
uniform vec3 uLight;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float s = sin(vL.y), c = cos(vL.y);
  p = mat2(c, -s, s, c) * p;
  float a, add = 0.0; vec3 col = vC.rgb * uLight;
  if (vL.x < 0.5) a = smoothstep(0.5, 0.05, length(p)) * 0.55;
  else if (vL.x < 1.5) { a = step(abs(p.x) * 1.2 + abs(p.y) * 1.7 + abs(p.x + p.y) * 0.5, 0.46); col *= 0.75 + p.y * -0.8; }
  else { a = smoothstep(0.5, 0.0, length(p * vec2(1.0, 5.0))); add = 1.0; col = vC.rgb * 2.2; }
  a *= vC.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;

    // Whatever drifts on the air. The shader wraps it round the camera, so it costs nothing here.
    const n = 170, seed = new Float32Array(n * 3), r = random(12);
    for (let i = 0; i < n * 3; i++) seed[i] = r();
    const a = new THREE.BufferGeometry();
    a.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    this.airUniforms = { uScale: this.scale, uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uLight: light, uLeaf: { value: 0 }, uMote: { value: 0 }, uSnow: { value: 0 }, uSpan: { value: new THREE.Vector2(18, 11) } };
    this.air = new THREE.Points(a, new THREE.ShaderMaterial({
      uniforms: this.airUniforms, transparent: true, depthWrite: false, premultipliedAlpha: true,
      vertexShader: /* glsl */`
uniform float uScale, uTime, uLeaf, uMote, uSnow; uniform vec3 uEye; uniform vec2 uSpan;
varying float vKind, vA, vTurn, vSeed;
void main() {
  float id = fract(position.x * 7.31 + position.y * 3.17 + position.z);
  float pick = fract(id * 17.0);
  vKind = uSnow > pick ? 2.0 : (uLeaf * 0.32 > pick ? 1.0 : 0.0);
  vA = vKind == 2.0 ? 0.9 : vKind == 1.0 ? 1.0 : uMote * 0.5;
  float fall = vKind == 2.0 ? 0.75 + id * 0.5 : vKind == 1.0 ? 0.42 + id * 0.25 : -0.05;
  float push = vKind == 2.0 ? 0.5 : vKind == 1.0 ? 0.55 : 0.12;
  vec3 box = vec3(uSpan, 7.0), p = position * box;
  p.y -= uTime * fall; p.x += uTime * push * (0.7 + id * 0.6) + sin(uTime * (0.8 + id) + id * 30.0) * (vKind == 1.0 ? 0.55 : 0.22);
  vec3 c = vec3(uEye.xy, 0.0);
  p = mod(p - c, box) - box * 0.5 + c;
  p.z += 0.6;
  vTurn = uTime * (1.0 + id * 2.0) + id * 20.0; vSeed = id;
  vec4 v = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  float size = vKind == 2.0 ? 0.035 + id * 0.05 : vKind == 1.0 ? 0.13 + id * 0.06 : 0.03 + id * 0.03;
  gl_PointSize = max(1.5, size * uScale / -v.z);
}`,
      fragmentShader: /* glsl */`
uniform vec3 uLight; varying float vKind, vA, vTurn, vSeed;
void main() {
  vec2 p = gl_PointCoord - 0.5; float a; vec3 col;
  if (vKind == 1.0) {
    float s = sin(vTurn), c = cos(vTurn); p = mat2(c, -s, s, c) * p; p.y /= 0.35 + 0.65 * abs(cos(vTurn * 0.7));
    a = step(length(p * vec2(1.0, 2.3)) + abs(p.x) * 0.25, 0.42);
    col = mix(vec3(0.75, 0.3, 0.08), vec3(0.8, 0.6, 0.16), vSeed) * (0.75 + 0.4 * step(0.0, p.y));
  } else { a = smoothstep(0.5, 0.1, length(p)); col = vKind == 2.0 ? vec3(0.95, 0.98, 1.0) : vec3(1.0, 0.85, 0.6); }
  a *= vA; if (a < 0.01) discard;
  gl_FragColor = vec4(col * uLight, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor *= a;
}`,
    }));
    this.air.frustumCulled = false;
    this.air.renderOrder = 21;
  }

  private spawn(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, gravity: number, drag: number, color: string, alpha: number) {
    const i = this.next;
    this.next = (i + 1) % MAX;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.c.set(color).multiplyScalar(0.85 + this.r() * 0.3);
    this.col.set([this.c.r, this.c.g, this.c.b, alpha], i * 4);
    this.look.set([size, kind, kind === 2 ? -Math.atan2(vy, vx) : this.r() * 6.28], i * 3);
    this.data.set([0, life, gravity, drag, size, grow, alpha], i * 7);
    this.live = Math.max(this.live, life);
  }

  hit(x: number, y: number, speed: number, surface: SurfaceId, heavy: boolean) {
    const k = RECIPES[surface], r = this.r, e = Math.min(1, speed / 9), n = Math.round((heavy ? 7 : 3) + e * (heavy ? 14 : 8));
    for (let i = 0; i < n; i++) this.spawn(0, x + (r() - 0.5) * (heavy ? 0.7 : 0.16), y + r() * 0.05, 0.25 + r() * 0.35, (r() - 0.5) * (1 + e * (heavy ? 3.4 : 1.8)), 0.15 + r() * (0.5 + e), 0.3 * r(), 0.45 + r() * 0.6, 0.1 + r() * 0.12, 1.6 + e, -0.25, 3, k.dust, 0.35 + 0.4 * e);
    for (let i = 0; i < e * (heavy ? 8 : 9); i++) this.spawn(1, x, y + 0.03, 0.3 + r() * 0.2, (r() - 0.5) * 4 * (0.5 + e), 1 + r() * 3 * (0.4 + e), r() * 0.8, 0.5 + r() * 0.4, 0.025 + r() * 0.035, 0, 11, 0.5, k.chip, 1);
    if (k.spark && speed > 1.5) for (let i = 0; i < 4 + e * 14; i++) this.spawn(2, x, y + 0.02, 0.35, (r() - 0.5) * 8 * (0.4 + e), 0.5 + r() * 5 * (0.4 + e), r(), 0.14 + r() * 0.26, 0.09 + r() * 0.08, -0.5, 9, 1, k.spark, 1);
  }

  scrape(x: number, y: number, speed: number, surface: SurfaceId) {
    const k = RECIPES[surface], r = this.r;
    if (r() > Math.min(0.5, speed * 0.09)) return;
    this.spawn(0, x, y + 0.02, 0.35, (r() - 0.5) * 0.7, 0.2 + r() * 0.4, 0.2, 0.35 + r() * 0.35, 0.07 + r() * 0.06, 1.4, -0.2, 3, k.dust, 0.4);
    if (k.spark && speed > 1.2) for (let i = 0; i < 3; i++) this.spawn(2, x, y + 0.02, 0.36, (r() - 0.5) * 4, 0.6 + r() * 2.6, r(), 0.12 + r() * 0.2, 0.08, -0.5, 9, 1, k.spark, 1);
    else if (r() < 0.4) this.spawn(1, x, y + 0.02, 0.35, (r() - 0.5) * 2, 0.8 + r() * 1.4, 0.3, 0.45, 0.02 + r() * 0.02, 0, 11, 0.5, k.chip, 1);
  }

  update(dt: number, time: number, eye: THREE.Vector3, span: number, height: number) {
    const u = this.airUniforms;
    u.uTime!.value = time; (u.uEye!.value as THREE.Vector3).copy(eye);
    (u.uSpan!.value as THREE.Vector2).set(Math.max(12, span + 4), 12);
    u.uLeaf!.value = height < 60 ? Math.max(0.25, 1 - Math.max(0, height - 24) / 30) : 0;
    u.uSnow!.value = Math.max(0, Math.min(1, (height - 82) / 6)) * Math.max(0.12, Math.min(1, (110 - height) / 8));
    u.uMote!.value = height < 86 ? 1 : 0;
    this.points.visible = this.live > 0;
    if (this.live <= 0) return;
    this.live -= dt;
    const { pos, vel, col, look, data } = this;
    for (let i = 0; i < MAX; i++) {
      const o = i * 7, life = data[o + 1]!;
      if (life <= 0) { look[i * 3] = 0; continue; }
      const age = (data[o]! += dt), t = age / life;
      if (t >= 1) { data[o + 1] = 0; look[i * 3] = 0; continue; }
      const drag = Math.exp(-data[o + 3]! * dt), j = i * 3;
      vel[j]! *= drag; vel[j + 1] = (vel[j + 1]! - data[o + 2]! * dt) * drag; vel[j + 2]! *= drag;
      pos[j]! += vel[j]! * dt; pos[j + 1]! += vel[j + 1]! * dt; pos[j + 2]! += vel[j + 2]! * dt;
      look[j] = data[o + 4]! * Math.max(0.1, 1 + data[o + 5]! * t);
      if (look[j + 1] === 2) look[j + 2] = -Math.atan2(vel[j + 1]!, vel[j]!); else look[j + 2]! += dt * vel[j]! * 1.5;
      col[i * 4 + 3] = data[o + 6]! * (1 - t) * Math.min(1, age * 30);
    }
    for (const a of ['position', 'aColor', 'aLook']) (this.points.geometry.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }
}
