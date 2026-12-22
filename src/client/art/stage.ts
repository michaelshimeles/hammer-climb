import * as THREE from 'three';
import type { Level, Pose, SimEvent } from '../../shared/types.ts';
import { NameTag } from '../character/tag.ts';
import type { Baker, Glow } from './bake.ts';
import { haloMaterial, meshOf, type Batch, type SurfaceKind } from './batch.ts';
import { createMood, moodAt } from './mood.ts';
import { Pace } from './pace.ts';
import { Particles } from './particles.ts';
import { Sky } from './sky.ts';
import { createSurface, createUniforms, loadTextures } from './surfaces.ts';
import { createWater } from './water.ts';
import type { Helping } from './world.ts';

/** Test browsers get the whole mountain before the game starts, so a picture taken at any moment is complete. */
const whole = typeof navigator !== 'undefined' && navigator.webdriver ? await import('./world.ts') : null;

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

interface Tier {
  /** Most pixels drawn per CSS pixel each way, and most in all, in millions. */
  ratio: number; most: number;
  shadow: number;
  /** How many frames share one shadow map. */
  every: number;
  /** Relief, extra texture reads and lamplight. */
  detail: boolean;
}
/** From best to cheapest. Each is a real step down on an ordinary 1080p screen too, where the first two are equal. */
const TIERS: Tier[] = [
  { ratio: 2, most: 5.2, shadow: 2048, every: 1, detail: true },
  { ratio: 1.5, most: 3.2, shadow: 2048, every: 1, detail: true },
  { ratio: 1, most: 2.4, shadow: 1536, every: 2, detail: true },
  { ratio: 0.85, most: 1.7, shadow: 1536, every: 2, detail: true },
  { ratio: 1, most: 2.1, shadow: 1024, every: 2, detail: false },
  { ratio: 0.75, most: 1.2, shadow: 1024, every: 3, detail: false },
];
const HIGH = 0, NORMAL = 1, LOW = 4;
/** Lights reach this many lanterns at once. */
const LAMPS = 2;
type Surfaces = Record<SurfaceKind, THREE.MeshStandardMaterial>;

/** Owns the renderer, camera, lights, sky and mountain. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900);
  readonly renderer: THREE.WebGLRenderer;
  /** What has been built so far. For measuring. */
  readonly built = { triangles: 0, batches: 0, milliseconds: 0, done: false };
  /** Set to look at one spot whatever the climber does. For screenshots. */
  hold: { x: number; y: number; zoom?: number } | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly uniforms = createUniforms();
  private readonly mood = createMood();
  private readonly sun = new THREE.DirectionalLight('#ffffff', 3);
  private readonly fill = new THREE.HemisphereLight('#ffffff', '#888888', 1);
  private readonly lamps: { light: THREE.PointLight; on: Glow | null; level: number }[] = [];
  private sky: Sky | null = null;
  private water: THREE.Mesh | null = null;
  private particles: Particles | null = null;
  private readonly light: THREE.IUniform<THREE.Color> = { value: new THREE.Color() };
  private readonly surfaces: Record<'fine' | 'plain', Surfaces>;
  /** Which surfaces are on the mountain now. */
  private worn: 'fine' | 'plain' = 'fine';
  private readonly dressed: THREE.Mesh[] = [];
  private readonly bakers: Baker[] = [];
  private readonly glows: Glow[] = [];
  /** Batches the GPU has not seen yet. A few are drawn each frame, wherever they are, so none loads as it comes into view. */
  private fresh: THREE.Mesh[] = [];
  private readonly pushed: THREE.Mesh[] = [];
  /** False until there is a picture worth showing. */
  private shown = false;
  private placed = false;
  private readonly turns: (() => void)[] = [];
  private readonly kept = new WeakSet<object>();
  private programs = 0;
  private stopTextures = () => {};
  private stopWorld = () => {};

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
  private tier = NORMAL;
  private pace: Pace | null = null;
  private readonly scratch = { right: new THREE.Vector3(), up: new THREE.Vector3(), at: new THREE.Vector3(), color: new THREE.Color(), size: new THREE.Vector2() };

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

    const surfaces = (detail: boolean) => ({ solid: createSurface('solid', this.uniforms, detail), soft: createSurface('soft', this.uniforms, detail), glass: createSurface('glass', this.uniforms, detail) });
    this.surfaces = { fine: surfaces(true), plain: surfaces(false) };
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.2;
    this.scene.add(this.sun, this.sun.target, this.fill);
    for (let i = 0; i < LAMPS; i++) {
      const light = new THREE.PointLight('#ffb060', 0, 5, 1.6);
      this.lamps.push({ light, on: null, level: 0 });
      this.scene.add(light);
    }
    this.applyTier();
    window.addEventListener('resize', () => { this.pace?.pause(); this.resize(); });
    document.addEventListener('visibilitychange', () => this.pace?.pause());
    this.snap(level.spawn[0], level.spawn[1]);
    const textures = new Promise<void>((done) => { this.stopTextures = loadTextures(this.uniforms, Math.min(4, r.capabilities.getMaxAnisotropy()), done); });
    const finished = () => { this.built.milliseconds = performance.now() - t0; this.built.done = true; };
    if (whole) {
      this.addAir();
      this.addSky();
      const world = new whole.World(level, 'all', this.surfaces[this.worn]);
      this.adopt(world.bakers);
      for (const h of world.build(level.spawn[1])) this.take(h);
      this.dress(world.bakers.map((b) => b.group));
      this.fresh = [];
      this.renderer.compile(this.scene, this.camera);
      this.shown = true;
      finished();
    } else {
      canvas.style.opacity = '0';
      this.load(level, textures).then(finished, (e: unknown) => {
        // Show whatever there is, and let the page's own error handling hear about it.
        this.shown = true;
        canvas.style.opacity = '';
        reportError(e);
      });
    }
  }

  /**
   * Fills the scene while the menu is already up. The mountain comes from a worker, nearest stretch first. What has
   * to happen on this thread is cut into one piece per frame.
   */
  private async load(level: Level, textures: Promise<void>) {
    const turn = () => new Promise<void>((r) => { this.turns.push(r); });
    const inbox: Helping[] = [];
    const looks = import('./world.ts');
    let over = false, got = 0, from = 0, ask: () => void;
    // Without a worker the mountain is still built, in the same order, only less smoothly.
    const alone = async () => {
      let n = 0;
      for (const h of new (await looks).World(level, 'still').build(from)) if (n++ >= got) { inbox.push(h); await turn(); }
      over = true;
    };
    try {
      const w = new Worker(new URL('./world.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Helping | 'done'>) => { if (e.data === 'done') { over = true; w.terminate(); } else { got++; inbox.push(e.data); } };
      w.onerror = () => { w.terminate(); void alone(); };
      this.stopWorld = () => w.terminate();
      ask = () => w.postMessage({ level, from });
    } catch { ask = () => { void alone(); }; }
    // The first turn comes with the first pose, which says where on the mountain to begin. The second lets the menu paint.
    await turn();
    from = this.focus.y;
    ask();
    this.paintPage();
    await turn();
    await turn();
    this.addSky();
    await turn();
    this.addAir();
    const samples = this.samples();
    this.scene.add(samples.group);
    const compiled = this.renderer.compileAsync(this.scene, this.camera);
    const { World } = await looks;
    const world = new World(level, 'rest', this.surfaces[this.worn]);
    this.adopt(world.bakers);
    while (!over || inbox.length) {
      const h = inbox.shift();
      if (!h) { await turn(); continue; }
      const news = this.take(h);
      for (const id of h.rest) { await turn(); for (const b of world.finish(id, h.shapes)) news.push(this.put(b)); }
      this.dress(world.bakers.map((b) => b.group));
      // Looks with their own materials need their own shaders. They are far away still, so there is time.
      const group = new THREE.Group();
      group.children = [...news, ...world.bakers.flatMap((b) => b.group.children)];
      void this.renderer.compileAsync(group, this.camera, this.scene);
      await turn();
      if (!h.view) continue;
      await Promise.all([textures, compiled]);
      for (const map of [this.uniforms.uColorMap.value, this.uniforms.uNormalMap.value]) { await turn(); this.renderer.initTexture(map); }
      this.shown = true;
      await turn();
      await turn();
      samples.remove();
      this.canvas.style.opacity = '';
      this.canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
    }
  }

  /** False while the player would be looking at an empty page. Time should not pass until then. */
  get ready(): boolean { return this.shown; }

  setQuality(q: 'auto' | 'high' | 'low') {
    this.tier = q === 'high' ? HIGH : q === 'low' ? LOW : this.firstGuess();
    this.pace = q === 'auto' ? new Pace(TIERS.length, this.tier, (l) => this.work(TIERS[l]!)) : null;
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
      if (e.speed > 0.8) this.particles?.hit(e.x, e.y, e.speed, e.surface, e.part !== 'head');
      if (e.part !== 'head' && e.speed > 6) this.shake = Math.min(1, Math.max(this.shake, (e.speed - 5) / 14));
    } else if (e.type === 'scrape') this.particles?.scrape(e.x, e.y, e.speed, e.surface);
  }

  update(dt: number, me: Pose, _time: number) {
    this.time += dt;
    // Someone coming back to a saved climb starts there, not with a flight up from the garden.
    if (!this.placed) { this.placed = true; this.snap(me.x, me.y); }
    this.watch(dt);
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
    this.light.value.copy(m.sun).multiplyScalar(m.power * 0.2).add(this.scratch.color.copy(m.above).multiplyScalar(m.fill * 0.3));
    this.renderer.toneMappingExposure = m.exposure;
    this.aimSun();
    this.glow(dt, m.night);
    this.sky?.update(m, y, this.camera.aspect);
    if (this.water) this.water.visible = y < 34;
    const span = 2 * this.distance * Math.tan((FOV * Math.PI) / 360) * this.camera.aspect;
    if (this.particles) {
      this.particles.scale.value = this.renderer.getDrawingBufferSize(this.scratch.size).y / (2 * Math.tan((FOV * Math.PI) / 360));
      this.particles.update(dt, this.time, this.focus, span, y);
    }
    for (const b of this.bakers) for (const q of b.moving) {
      const near = Math.abs(q.at.x - this.focus.x) < span / 2 + q.radius + 3 && Math.abs(q.at.y - this.focus.y) < this.distance * 0.28 + q.radius + 3;
      q.object.visible = near;
      if (near) q.tick(this.time, dt);
    }
    for (const go of this.turns.splice(0)) go();
  }

  render() {
    if (this.lost || !this.shown) return;
    for (const m of this.pushed.splice(0)) m.frustumCulled = true;
    for (const m of this.fresh.splice(0, 3)) { m.frustumCulled = false; this.pushed.push(m); }
    this.renderer.shadowMap.needsUpdate = this.frames++ % TIERS[this.tier]!.every === 0;
    this.renderer.render(this.scene, this.camera);
    this.keepPrograms();
  }

  dispose() {
    this.stopTextures();
    this.stopWorld();
    this.renderer.dispose();
  }

  private addSky() {
    this.sky = new Sky(this.uniforms);
    this.sky.simple(!TIERS[this.tier]!.detail);
    this.scene.add(this.sky.group);
  }

  private addAir() {
    this.water = createWater(this.uniforms);
    this.particles = new Particles(this.light);
    this.scene.add(this.water, this.particles.points, this.particles.air, vignette());
  }

  /** Until the first picture is ready the page shows the colours of the sky behind the menu. */
  private paintPage() {
    moodAt(this.focus.y - HEADROOM, this.mood);
    const { top, mid, low, exposure } = this.mood, css = (c: THREE.Color) => this.scratch.color.copy(c).multiplyScalar(exposure).getStyle();
    document.body.style.background = `linear-gradient(${css(top)}, ${css(mid)} 60%, ${css(low)} 92%)`;
  }

  /** Puts a finished stretch into the scene. */
  private take(h: Helping): THREE.Mesh[] {
    for (const s of h.sparks) {
      const at = new THREE.Vector3(...s.at), color = new THREE.Color(...s.color);
      let halo: THREE.Sprite | undefined;
      if (s.halo) {
        halo = new THREE.Sprite(haloMaterial(color));
        halo.scale.setScalar(s.halo);
        halo.position.copy(at);
        halo.position.z += 0.12;
        this.scene.add(halo);
      }
      this.glows.push({ color, power: s.power, reach: s.reach, flicker: s.flicker, at, halo, phase: at.x * 3.7 + at.y * 1.3 });
    }
    return h.batches.map((b) => this.put(b));
  }

  private put(b: Batch): THREE.Mesh {
    const m = meshOf(b, this.surfaces[this.worn]);
    m.matrixWorldAutoUpdate = false;
    this.scene.add(m);
    this.dress([m]);
    this.fresh.push(m);
    this.built.batches++;
    this.built.triangles += (b.index?.length ?? b.arrays.position!.data.length / 3) / 3;
    return m;
  }

  private adopt(bakers: Baker[]) {
    this.bakers.push(...bakers);
    for (const b of bakers) this.scene.add(b.group);
  }

  /** Notes new meshes that wear a shared surface, and gives them the one in use. */
  private dress(roots: THREE.Object3D[]) {
    for (const root of roots) root.traverse((o) => {
      const m = o as THREE.Mesh, kind = m.userData.surface as SurfaceKind | 'other' | undefined;
      if (!m.isMesh || !kind || kind === 'other' || m.userData.dressed) return;
      m.userData.dressed = true;
      m.material = this.surfaces[this.worn][kind];
      this.dressed.push(m);
    });
  }

  /** Changes the surfaces on everything, once their shaders are ready. */
  private async wear(what: 'fine' | 'plain') {
    if (this.worn === what) return;
    this.worn = what;
    if (this.shown) {
      const group = new THREE.Group();
      for (const m of Object.values(this.surfaces[what])) group.add(new THREE.Mesh(NOTHING, m));
      await this.renderer.compileAsync(group, this.camera, this.scene);
      if (this.worn !== what) return;
    }
    for (const m of this.dressed) m.material = this.surfaces[what][m.userData.surface as SurfaceKind];
    this.pace?.pause();
  }

  /**
   * One invisible thing for each kind of shader that would otherwise first be needed in the middle of a climb: every
   * surface with its shadow, a lantern, a friend's name, and the gold flakes at the end.
   */
  private samples() {
    const group = new THREE.Group(), tag = new NameTag('friend', '#ffffff'), halo = new THREE.Sprite(haloMaterial(new THREE.Color('#ffb060'))), gold = new THREE.MeshBasicMaterial({ fog: false }), flakes: THREE.InstancedMesh[] = [];
    for (const m of [...Object.values(this.surfaces[this.worn]), new THREE.MeshBasicMaterial()]) {
      // Three picks a shadow shader afresh only when the kind of mesh changes, so a flake goes after each to make it look again.
      const flake = new THREE.InstancedMesh(NOTHING, gold, 1), s = new THREE.Mesh(NOTHING, m);
      flake.castShadow = s.castShadow = true;
      flakes.push(flake);
      group.add(s, flake);
    }
    group.add(halo, tag.sprite);
    for (const o of [tag.sprite, halo]) o.scale.setScalar(1e-6);
    group.traverse((o) => { o.frustumCulled = false; });
    return { group, remove: () => { group.removeFromParent(); tag.dispose(); for (const f of flakes) f.dispose(); } };
  }

  /** Three drops a shader when the last thing using it goes, and makes it again for the next friend. Hold on to them. */
  private keepPrograms() {
    const list = this.renderer.info.programs;
    if (!list || list.length === this.programs) return;
    this.programs = list.length;
    for (const p of list) if (!this.kept.has(p)) { this.kept.add(p); p.usedTimes++; }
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
    const { right, up, at } = this.scratch;
    right.set(0, 1, 0).cross(dir).normalize();
    up.crossVectors(dir, right);
    at.set(this.focus.x, this.focus.y - 0.3, -0.5);
    const tx = (2 * w) / sun.shadow.mapSize.x, ty = (2 * h) / sun.shadow.mapSize.y, a = at.dot(right), b = at.dot(up);
    at.addScaledVector(right, Math.round(a / tx) * tx - a).addScaledVector(up, Math.round(b / ty) * ty - b);
    sun.target.position.copy(at);
    sun.position.copy(at).addScaledVector(dir, 24);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  }

  /** Lends the few real point lights to whichever lanterns are nearest. */
  private glow(dt: number, night: number) {
    const strength = 0.22 + 0.78 * night;
    // The two nearest, which is as many as there are lamps.
    let first: Glow | null = null, second: Glow | null = null, d1 = 11, d2 = 11;
    for (const list of [this.glows, ...this.bakers.map((b) => b.glows)]) for (const g of list) {
      const d = Math.hypot(g.at.x - this.focus.x, g.at.y - this.focus.y);
      if (d >= 11) continue;
      if (d < d1) { second = first; d2 = d1; first = g; d1 = d; } else if (d < d2) { second = g; d2 = d; }
      if (g.halo) g.halo.material.opacity = strength * (g.flicker ? 0.92 + 0.08 * Math.sin(this.time * 9 + g.phase) * Math.sin(this.time * 5.3 + g.phase * 2) : 1);
    }
    const lit = TIERS[this.tier]!.detail, wanted = (g: Glow) => lit && (g === first || g === second), free = (g: Glow | null) => g && lit && !this.lamps.some((o) => o.on === g) ? g : null;
    for (const l of this.lamps) {
      if (l.on && !wanted(l.on)) { l.level -= dt * 4; if (l.level <= 0) l.on = null; }
      if (!l.on) { const g = free(first) ?? free(second); if (g) { l.on = g; l.level = 0; } }
      if (l.on) {
        if (wanted(l.on)) l.level = Math.min(1, l.level + dt * 4);
        const g = l.on, f = g.flicker ? 0.9 + 0.1 * Math.sin(this.time * 9 + g.phase) * Math.sin(this.time * 5.3 + g.phase * 2) : 1;
        l.light.color.copy(g.color); l.light.distance = g.reach * 1.6;
        l.light.position.set(g.at.x, g.at.y, g.at.z + 0.55);
        l.light.intensity = 6 * g.power * strength * Math.max(0, l.level) * f;
      } else l.light.intensity = 0;
    }
  }

  /** Lets the pace see each frame once the mountain is up. */
  private watch(dt: number) {
    // Test browsers draw in software. Dropping quality there would only spoil the picture.
    if (!this.pace || !this.built.done || dt <= 0 || document.hidden || navigator.webdriver) return;
    if (this.fresh.length || !this.pace.frame(dt)) return;
    this.tier = this.pace.level;
    this.applyTier();
    remember(this.tier);
  }

  /** What worked last time on this machine. Without that, weak graphics start one step down. */
  private firstGuess(): number {
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    const last = remembered();
    if (last !== null) return last;
    return /Intel.*(HD|UHD)|Mali|PowerVR|Adreno.* [3-6]\d\d|Basic Render|llvmpipe|SwiftShader/i.test(name) ? NORMAL + 1 : NORMAL;
  }

  /** Drawing work of a tier in this window, in millions of fully shaded pixels. */
  private work(t: Tier): number {
    const [w, h] = this.area();
    return ((w * h * this.ratio(t) ** 2) / 1e6) * (t.detail ? 1 : 0.6) + (0.3 * (t.shadow / 2048) ** 2) / t.every;
  }

  private area(): [number, number] { return [this.canvas.clientWidth || innerWidth, this.canvas.clientHeight || innerHeight]; }

  /** Big windows on dense screens hold too many pixels for a small GPU, so the total is capped as well. */
  private ratio(t: Tier): number {
    const [w, h] = this.area();
    return Math.min(devicePixelRatio * Math.min(1, t.ratio), t.ratio, Math.max(0.7, Math.sqrt((t.most * 1e6) / (w * h))));
  }

  private applyTier() {
    const t = TIERS[this.tier]!;
    void this.wear(t.detail ? 'fine' : 'plain');
    if (this.sun.shadow.mapSize.x !== t.shadow) {
      this.sun.shadow.mapSize.set(t.shadow, t.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.sky?.simple(!t.detail);
    this.resize();
  }

  private resize() {
    const [w, h] = this.area();
    this.renderer.setPixelRatio(this.ratio(TIERS[this.tier]!));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frames = 0;
  }
}

const TIER_KEY = 'hammer-climb.tier';
function remembered(): number | null {
  try { const v = Number(localStorage.getItem(TIER_KEY) ?? NaN); return v >= 0 && v < TIERS.length ? v : null; } catch { return null; }
}
function remember(tier: number) {
  try { localStorage.setItem(TIER_KEY, String(tier)); } catch { /* private window or full disk */ }
}

/** One triangle with no size that every surface shader accepts. */
const NOTHING = new THREE.BufferGeometry();
for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['aTint', 4], ['aSurf', 4]] as const) NOTHING.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * size), size));

/** Darkens the corners with one blended ring. The middle of the screen, where it would do nothing, is left out. */
function vignette(): THREE.Mesh {
  const g = new THREE.BufferGeometry(), N = 48, p = new Float32Array((N + 1) * 6), idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = Math.sqrt(0.3) * Math.cos(Math.PI / N), edge = 1 / Math.max(Math.abs(c), Math.abs(s));
    p.set([(c * r) / 0.62, (s * r) / 0.72, 0, c * edge, s * edge, 0], i * 6);
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(idx);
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
