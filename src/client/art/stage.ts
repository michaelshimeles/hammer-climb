import * as THREE from 'three';
import type { Level, Pose, SimEvent } from '../../shared/types.ts';
import { createKit } from './kit.ts';
import { DECOR, PIECES } from './looks/index.ts';

/** Owns the renderer, camera, lights, sky and mountain. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.5, 400);
  readonly renderer: THREE.WebGLRenderer;
  private readonly focus = new THREE.Vector3();
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, level: Level) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.scene.background = new THREE.Color('#e7b48f');
    this.scene.add(new THREE.HemisphereLight('#ffe6cc', '#4b4a63', 1.2));
    const sun = new THREE.DirectionalLight('#fff0d8', 2.6);
    sun.position.set(-4, 9, 8);
    this.scene.add(sun);
    const kit = createKit();
    for (const p of level.pieces) this.scene.add((PIECES[p.look] ?? PIECES.rock!)(p, kit));
    for (const d of level.decor) {
      const o = DECOR[d.look]?.(d, kit);
      if (!o) { console.warn(`No decor look "${d.look}"`); continue; }
      o.position.set(d.x, d.y, d.z ?? -1.5);
      o.rotation.z = d.rot ?? 0;
      o.scale.setScalar(d.scale ?? 1);
      this.scene.add(o);
    }
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.snap(level.spawn[0], level.spawn[1]);
  }

  setQuality(_q: 'auto' | 'high' | 'low') {}

  /** Jumps the camera to a place without easing. */
  snap(x: number, y: number) {
    this.focus.set(x, y + 0.9, 0);
  }

  /** Dust, sparks, camera shake. */
  react(_e: SimEvent) {}

  update(dt: number, me: Pose, _time: number) {
    this.focus.lerp(new THREE.Vector3(me.x, me.y + 0.9, 0), 1 - Math.exp(-6 * dt));
    this.camera.position.set(this.focus.x, this.focus.y + 0.6, 15.6);
    this.camera.lookAt(this.focus);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  private resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
