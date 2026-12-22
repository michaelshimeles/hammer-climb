import * as THREE from 'three';
import type { Level, Pose, SimEvent } from '../../shared/types.ts';
import { Baker, Solids, type Glow } from './bake.ts';
import { buildHeap } from './heap.ts';
import { createKit } from './kit.ts';
import { DECOR, PIECES } from './looks/index.ts';
import { createMood, moodAt } from './mood.ts';
import { Particles } from './particles.ts';
import { Sky } from './sky.ts';
import { createSurface, createUniforms, loadTextures, type SurfaceKind } from './surfaces.ts';
import { createWater } from './water.ts';

/** World height on screen at rest. 1080 pixels over this is 150 pixels a metre, which the cursor speed assumes. */
const VIEW_HEIGHT = 7.2;
/** Narrow screens back away until at least this much shows from side to side. */
const VIEW_WIDTH = 6.3;
const FOV = 26;
/** The camera looks down a little so that the tops of things show. */
const LIFT = 1.15;
/** Focus sits this far above the pot's centre. */
const HEADROOM = 0.9;
const REST_DISTANCE = VIEW_HEIGHT / 2 / Math.tan((FOV * Math.PI) / 360);

interface Tier { ratio: number; shadow: number; every: number; detail: boolean; lamps: number }
/** From best to cheapest. `every` is how many frames share one shadow map. */
const TIERS: Tier[] = [
  { ratio: 2, shadow: 2048, every: 1, detail: true, lamps: 2 },
  { ratio: 1.5, shadow: 2048, every: 1, detail: true, lamps: 2 },
  { ratio: 1, shadow: 1536, every: 2, detail: true, lamps: 2 },
  { ratio: 1, shadow: 1024, every: 2, detail: false, lamps: 0 },
  { ratio: 0.75, shadow: 1024, every: 3, detail: false, lamps: 0 },
];

/** Owns the renderer, camera, lights, sky and mountain. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900);
  readonly renderer: THREE.WebGLRenderer;
  /** Triangles and batches built at load. For measuring. */
  readonly built = { triangles: 0, batches: 0, milliseconds: 0 };
  /** Set to look at one spot whatever the climber does. For screenshots. */
  hold: { x: number; y: number; zoom?: number } | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly uniforms = createUniforms();
  private readonly mood = createMood();
  private readonly sun = new THREE.DirectionalLight('#ffffff', 3);
  private readonly fill = new THREE.HemisphereLight('#ffffff', '#888888', 1);
  private readonly lamps: { light: THREE.PointLight; on: Glow | null; level: number }[] = [];
  private readonly sky: Sky;
  private readonly water: THREE.Mesh;
  private readonly particles: Particles;
  private readonly light: THREE.IUniform<THREE.Color> = { value: new THREE.Color() };
  private readonly baker: Baker;
  private readonly surfaces: Record<SurfaceKind, THREE.MeshStandardMaterial>[];
  private readonly stopTextures: () => void;

  private readonly focus = new THREE.Vector3();
  private readonly last = new THREE.Vector2();
  private readonly speed = new THREE.Vector2();
  private readonly ahead = new THREE.Vector2();
  private zoom = 1;
  private shake = 0;
  private distance = REST_DISTANCE;
  private time = 0;
  private frames = 0;
  private lost = false;
  private tier = 1;
  private auto = true;
  private slow = 0;
  private quick = 0;
  private average = 1 / 60;
  private trial: { was: number; left: number } | null = null;

  constructor(canvas: HTMLCanvasElement, level: Level) {
    this.canvas = canvas;
    const t0 = performance.now();
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      throw new Error('This game needs WebGL 2, and the browser could not start it. Turn on hardware acceleration or try another browser.', { cause: e });
    }
    const r = this.renderer;
    r.toneMapping = THREE.CustomToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.frames = 0; });

    this.surfaces = [true, false].map((detail) => ({ solid: createSurface('solid', this.uniforms, detail), soft: createSurface('soft', this.uniforms, detail), glass: createSurface('glass', this.uniforms, detail) }));
    this.stopTextures = loadTextures(this.uniforms, Math.min(4, r.capabilities.getMaxAnisotropy()), () => {});

    const kit = createKit(), solids = new Solids(level.pieces);
    this.baker = new Baker(solids, this.surfaces[0]!);
    const safely = (what: string, build: () => THREE.Object3D | undefined) => {
      // One broken look should not take the whole mountain down with it.
      try { return build(); } catch (e) { console.error(`Look "${what}" failed`, e); return undefined; }
    };
    const missing = new Set<string>(), built: THREE.Object3D[] = [];
    level.pieces.forEach((p, i) => {
      const plain = PIECES[{ stone: 'rock', wood: 'plank', metal: 'metal', glass: 'glass', ice: 'ice', fabric: 'cloth', brick: 'brick' }[p.surface]]!;
      if (!PIECES[p.look]) missing.add(p.look);
      const o = safely(p.look, () => (PIECES[p.look] ?? plain)(p, kit)) ?? plain(p, kit);
      let front = 0, slope = 0;
      o.traverse((c) => { if ((c.userData.front ?? 0) > front) { front = c.userData.front as number; slope = c.userData.slope as number; } });
      if (front) solids.shape(i + 1, front, slope);
      built.push(o);
    });
    built.forEach((o, i) => this.baker.add(o, i + 1));
    for (const d of level.decor) {
      if (!DECOR[d.look]) { missing.add(d.look); continue; }
      const o = safely(d.look, () => DECOR[d.look]!(d, kit));
      if (!o) continue;
      const holder = new THREE.Group(), z = d.z ?? -1.5;
      holder.position.set(d.x, solids.settle(d.x, d.y, z), z);
      holder.rotation.z = d.rot ?? 0;
      holder.scale.setScalar(d.scale ?? 1);
      holder.add(o);
      this.baker.add(holder, 0, z > -6);
    }
    if (missing.size) console.warn(`No builder for looks: ${[...missing].join(', ')}`);
    this.baker.finish();
    buildHeap(level, kit, this.baker, DECOR);
    this.baker.finish(16, 11);
    this.scene.add(this.baker.group);
    this.baker.group.updateMatrixWorld(true);
    this.baker.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.surface) o.matrixWorldAutoUpdate = false; });

    this.sky = new Sky(this.uniforms);
    this.water = createWater(this.uniforms);
    this.particles = new Particles(this.light);
    this.scene.add(this.sky.group, this.water, this.particles.points, this.particles.air, vignette());

    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.2;
    this.scene.add(this.sun, this.sun.target, this.fill);
    for (let i = 0; i < 2; i++) {
      const light = new THREE.PointLight('#ffb060', 0, 5, 1.6);
      this.lamps.push({ light, on: null, level: 0 });
      this.scene.add(light);
    }

    this.baker.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      this.built.batches++;
      this.built.triangles += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;
    });
    this.applyTier();
    window.addEventListener('resize', () => this.resize());
    this.snap(level.spawn[0], level.spawn[1]);
    // Everything compiles now, so no stretch of the climb stutters when its materials first appear.
    this.renderer.compile(this.scene, this.camera);
    this.built.milliseconds = performance.now() - t0;
  }

  setQuality(q: 'auto' | 'high' | 'low') {
    this.auto = q === 'auto';
    this.tier = q === 'high' ? 0 : q === 'low' ? 3 : 1;
    this.slow = this.quick = 0;
    this.trial = null;
    this.applyTier();
  }

  /** Jumps the camera to a place without easing. */
  snap(x: number, y: number) {
    this.focus.set(x, y + HEADROOM, 0);
    this.last.set(x, y);
    this.speed.set(0, 0);
    this.ahead.set(0, 0);
    this.zoom = 1;
    this.shake = 0;
    this.frames = 0;
  }

  /** Dust, sparks, camera shake. */
  react(e: SimEvent) {
    if (e.type === 'hit') {
      if (e.speed > 0.8) this.particles.hit(e.x, e.y, e.speed, e.surface, e.part !== 'head');
      if (e.part !== 'head' && e.speed > 6) this.shake = Math.min(1, Math.max(this.shake, (e.speed - 5) / 14));
    } else if (e.type === 'scrape') this.particles.scrape(e.x, e.y, e.speed, e.surface);
  }

  update(dt: number, me: Pose, _time: number) {
    this.time += dt;
    this.pace(dt);
    this.follow(dt, me);
    const y = this.focus.y - HEADROOM, u = this.uniforms, m = this.mood;
    moodAt(y, m);
    u.uTime.value = this.time;
    u.uSkyTop.value.copy(m.top); u.uSkyMid.value.copy(m.mid); u.uSkyLow.value.copy(m.low); u.uShade.value.copy(m.shade).multiplyScalar(0.72); u.uGround.value.copy(m.below).multiplyScalar(0.5);
    u.uHaze.value = m.haze;
    u.uWind.value = 0.8 + 0.5 * Math.sin(this.time * 0.31) + Math.max(0, y - 60) * 0.008;
    const a = (m.turn * Math.PI) / 180, l = (m.lift * Math.PI) / 180;
    u.uSunDir.value.set(Math.cos(l) * Math.sin(a), Math.sin(l), Math.cos(l) * Math.cos(a));
    u.uSunCol.value.copy(m.sun);
    this.sun.color.copy(m.sun); this.sun.intensity = m.power;
    this.fill.color.copy(m.above); this.fill.groundColor.copy(m.below); this.fill.intensity = m.fill;
    this.light.value.copy(m.sun).multiplyScalar(m.power * 0.2).add(new THREE.Color().copy(m.above).multiplyScalar(m.fill * 0.3));
    this.renderer.toneMappingExposure = m.exposure;
    this.aimSun();
    this.glow(dt, m.night);
    this.sky.update(m, y, this.camera.aspect);
    this.water.visible = y < 34;
    const span = 2 * this.distance * Math.tan((FOV * Math.PI) / 360) * this.camera.aspect;
    this.particles.scale.value = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan((FOV * Math.PI) / 360));
    this.particles.update(dt, this.time, this.focus, span, y);
    for (const q of this.baker.moving) {
      const near = Math.abs(q.at.x - this.focus.x) < span / 2 + q.radius + 3 && Math.abs(q.at.y - this.focus.y) < this.distance * 0.28 + q.radius + 3;
      q.object.visible = near;
      if (near) q.tick(this.time, dt);
    }
  }

  render() {
    if (this.lost) return;
    this.renderer.shadowMap.needsUpdate = this.frames++ % TIERS[this.tier]!.every === 0;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.stopTextures();
    this.renderer.dispose();
  }

  private follow(dt: number, me: Pose) {
    const step = Math.max(dt, 1 / 240), vx = (me.x - this.last.x) / step, vy = (me.y - this.last.y) / step;
    this.last.set(me.x, me.y);
    const ease = (r: number) => 1 - Math.exp(-r * dt);
    // Teleports are not speed.
    if (Math.hypot(vx, vy) < 60) { this.speed.x += (vx - this.speed.x) * ease(12); this.speed.y += (vy - this.speed.y) * ease(12); }
    const v = Math.hypot(this.speed.x, this.speed.y), drop = Math.max(0, -this.speed.y - 5);
    this.ahead.x += (Math.max(-0.7, Math.min(0.7, this.speed.x * 0.05)) - this.ahead.x) * ease(3);
    this.ahead.y += (-Math.min(1.9, drop * 0.13) - this.ahead.y) * ease(4);
    this.zoom += (1 + Math.min(0.14, Math.max(0, v - 6) * 0.011) - this.zoom) * ease(2.5);
    // Follow what the eye would, tight enough that the hammer never feels detached.
    const k = ease(9 + v * 0.55);
    if (this.hold) { this.focus.set(this.hold.x, this.hold.y + HEADROOM, 0); this.zoom = this.hold.zoom ?? 1; this.ahead.set(0, 0); } else {
      this.focus.x += (me.x + this.ahead.x - this.focus.x) * k;
      this.focus.y += (me.y + HEADROOM + this.ahead.y - this.focus.y) * k;
    }
    this.shake *= Math.exp(-7 * dt);
    const t = this.time * 47, s = this.shake * 0.075, sx = Math.sin(t) * s, sy = Math.sin(t * 1.37 + 1) * s;
    const d = (this.distance = REST_DISTANCE * Math.max(1, VIEW_WIDTH / (VIEW_HEIGHT * this.camera.aspect)) * this.zoom), tilt = Math.asin(LIFT / REST_DISTANCE);
    this.camera.position.set(this.focus.x + sx, this.focus.y + sy + Math.sin(tilt) * d, Math.cos(tilt) * d);
    this.camera.rotation.set(-tilt, 0, 0);
  }

  /** Keeps the shadow map centred on the view, moving in whole texels so edges do not crawl. */
  private aimSun() {
    const sun = this.sun, cam = sun.shadow.camera, half = Math.tan((FOV * Math.PI) / 360) * this.distance, w = Math.min(11, half * this.camera.aspect + 1.6), h = Math.min(11, half + 2.4), dir = this.uniforms.uSunDir.value;
    if (cam.right !== w || cam.top !== h) { cam.left = -w; cam.right = w; cam.top = h; cam.bottom = -h; cam.near = 1; cam.far = 52; cam.updateProjectionMatrix(); }
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right), at = new THREE.Vector3(this.focus.x, this.focus.y - 0.3, -0.5);
    const tx = (2 * w) / sun.shadow.mapSize.x, ty = (2 * h) / sun.shadow.mapSize.y, a = at.dot(right), b = at.dot(up);
    at.addScaledVector(right, Math.round(a / tx) * tx - a).addScaledVector(up, Math.round(b / ty) * ty - b);
    sun.target.position.copy(at);
    sun.position.copy(at).addScaledVector(dir, 24);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  }

  /** Lends the few real point lights to whichever lanterns are nearest. */
  private glow(dt: number, night: number) {
    const near = this.baker.glows.map((g) => ({ g, d: Math.hypot(g.at.x - this.focus.x, g.at.y - this.focus.y) })).filter((q) => q.d < 11).sort((a, b) => a.d - b.d), strength = 0.22 + 0.78 * night;
    for (const { g } of near) if (g.halo) {
      const f = g.flicker ? 0.92 + 0.08 * Math.sin(this.time * 9 + g.phase) * Math.sin(this.time * 5.3 + g.phase * 2) : 1;
      g.halo.material.opacity = strength * f;
    }
    const want = near.slice(0, this.lamps.length).map((q) => q.g);
    for (const l of this.lamps) {
      if (l.on && !want.includes(l.on)) { l.level -= dt * 4; if (l.level <= 0) l.on = null; }
      if (!l.on) { const g = want.find((q) => !this.lamps.some((o) => o.on === q)); if (g) { l.on = g; l.level = 0; } }
      if (l.on) {
        if (want.includes(l.on)) l.level = Math.min(1, l.level + dt * 4);
        const g = l.on, f = g.flicker ? 0.9 + 0.1 * Math.sin(this.time * 9 + g.phase) * Math.sin(this.time * 5.3 + g.phase * 2) : 1;
        l.light.color.copy(g.color); l.light.distance = g.reach * 1.6;
        l.light.position.set(g.at.x, g.at.y, g.at.z + 0.55);
        l.light.intensity = 6 * g.power * strength * Math.max(0, l.level) * f;
      } else l.light.intensity = 0;
    }
  }

  /** In auto, long frames step quality down. If a step buys nothing, the screen or the CPU is the limit, so it is undone for good. */
  private pace(dt: number) {
    if (!this.auto || dt <= 0 || document.hidden) return;
    // Test browsers draw in software. Dropping quality there would only spoil the picture.
    if (navigator.webdriver) return;
    this.average += (dt - this.average) * 0.05;
    this.slow = this.average > 1 / 50 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
    this.quick = this.average < 1 / 58 ? this.quick + dt : 0;
    if (this.trial) {
      this.trial.left -= dt;
      if (this.trial.left > 0) return;
      const useless = this.average > this.trial.was * 0.94;
      this.trial = null;
      this.slow = 0;
      if (useless) { this.tier--; this.auto = false; this.applyTier(); }
    } else if (this.slow > 1.5 && this.tier < TIERS.length - 1) { this.trial = { was: this.average, left: 2.5 }; this.tier++; this.quick = -1e9; this.applyTier(); }
    else if (this.quick > 20 && this.tier === 1) { this.tier = 0; this.quick = -1e9; this.applyTier(); }
  }

  private applyTier() {
    const t = TIERS[this.tier]!, set = this.surfaces[t.detail ? 0 : 1]!;
    this.baker.group.traverse((o) => {
      const m = o as THREE.Mesh, kind = (m.material as THREE.Material | undefined)?.name?.match(/^surface:(\w+)/)?.[1] as SurfaceKind | undefined;
      if (m.isMesh && kind) m.material = set[kind];
    });
    if (this.sun.shadow.mapSize.x !== t.shadow) {
      this.sun.shadow.mapSize.set(t.shadow, t.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.lamps.forEach((l, i) => { l.light.visible = i < t.lamps; });
    this.sky.simple(!t.detail);
    this.resize();
  }

  private resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight, t = TIERS[this.tier]!;
    // Big windows on dense screens hold too many pixels for a small GPU, so cap the total too.
    const budget = this.tier === 0 ? 5.2e6 : 3.2e6, ratio = Math.min(devicePixelRatio, t.ratio, Math.max(0.7, Math.sqrt(budget / (w * h))));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frames = 0;
  }
}

/** Darkens the corners with one blended quad instead of a pass over the whole picture. */
function vignette(): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'varying vec2 vP; void main() { float r = dot(vP * vec2(0.62, 0.72), vP * vec2(0.62, 0.72)); gl_FragColor = vec4(0.04, 0.02, 0.05, smoothstep(0.3, 1.25, r) * 0.3); }',
  }));
  m.frustumCulled = false;
  m.renderOrder = 100;
  m.matrixAutoUpdate = false;
  return m;
}
