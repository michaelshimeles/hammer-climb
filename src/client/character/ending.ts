import * as THREE from 'three';
import type { Pose } from '../../shared/types.ts';
import { CALM, type Expression, type Face } from './face.ts';
import { LEG } from './gardener.ts';
import type { LookUniforms } from './material.ts';
import { SOIL_Y, clodGeometry, shardMeshes } from './pot.ts';
import { Spring, type Rig } from './rig.ts';
import { clamp, lerp, rand, smooth } from './sculpt.ts';

/** The pot's underside, which is where the ground is once it has settled. */
const GROUND = -0.42;
/** Cracks glow for this long before the pot gives way. It waits a little longer if he is still in the air. */
const GLOW = 1.35, LATEST = 3.2;
/** Seconds after the break when the show is over. He goes on standing there. */
const SHOW = 4.75;

interface Chunk {
  mesh: THREE.Mesh;
  centre: THREE.Vector3;
  at: THREE.Vector3;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  turn: THREE.Quaternion;
  /** Which way the piece faces, so it can come to rest flat. */
  out: THREE.Vector3;
  rest: number;
  landed: boolean;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** 0 before `from`, 1 after `to`. */
const span = (t: number, from: number, to: number) => smooth(from, to, t);

/**
 * The end of the climb: light in the cracks, the pot comes apart, and he finds
 * out he has legs. Runs on the time passed to `update`, so it pauses with the game.
 */
export class Ending {
  readonly done: Promise<void>;
  /** How startled he looks before the pot goes. */
  fright = 0;
  private readonly rig: Rig;
  private readonly look: LookUniforms;
  private readonly face: Face;
  private finish: () => void = () => {};
  private readonly extras = new THREE.Group();
  private readonly halo: THREE.Sprite;
  private readonly chunks: Chunk[] = [];
  private flakes: THREE.InstancedMesh | null = null;
  private readonly flakeSeeds: { a: number; r: number; up: number; y: number; z: number; w: number }[] = [];
  private t = 0;
  /** Time since the break, or -1 before it. */
  private s = -1;
  private last: Pose | null = null;
  private settled = 0;
  private base: Pose | null = null;
  /** The side his hammer ends up on: 1 is screen right. */
  private side = 1;
  private from: { steel: THREE.Vector3; axis: THREE.Vector3; gripL: THREE.Vector3; gripR: THREE.Vector3; hip: THREE.Euler; chest: THREE.Euler; angle: number } | null = null;
  private readonly sway = new Spring(0.95, 0.16);
  private readonly knees = new Spring(1.5, 0.3);

  constructor(rig: Rig, look: LookUniforms, face: Face) {
    this.rig = rig;
    this.look = look;
    this.face = face;
    this.done = new Promise((r) => { this.finish = r; });
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!, grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,214,130,1)');
    grad.addColorStop(0.35, 'rgba(255,178,80,0.4)');
    grad.addColorStop(1, 'rgba(255,160,60,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    this.halo.position.set(0, -0.02, 0.45);
    rig.root.add(this.extras);
    this.extras.add(this.halo);
  }

  /** Where the root goes. Follows the game until the pot breaks, then stays put. */
  place(p: Pose): Pose {
    const q = this.last;
    this.last = { ...p };
    if (this.base) {
      const k = span(this.s, 0, 0.5);
      return { ...p, x: this.base.x, y: this.base.y, a: this.base.a * (1 - k) };
    }
    this.settled = q && Math.hypot(p.x - q.x, p.y - q.y) < 0.004 && Math.abs(p.a) < 0.2 ? this.settled + 1 : 0;
    const shake = 0.006 * smooth(0.3, GLOW, this.t);
    return { ...p, x: p.x + shake * Math.sin(this.t * 71), a: p.a + shake * 1.5 * Math.sin(this.t * 53) };
  }

  /** Returns the expression to wear once he is out of the pot, null while the game still poses him. */
  update(dt: number): Expression | null {
    this.t += dt;
    if (this.s < 0) {
      const g = smooth(0, GLOW, this.t);
      this.look.uGlow.value = g * (2 + 0.7 * Math.sin(this.t * 19) + 0.5 * Math.sin(this.t * 7));
      this.halo.material.opacity = g * 0.5;
      this.halo.scale.setScalar(1.3 + 0.5 * g);
      this.fright = smooth(0.25, 0.8, this.t) * 0.85;
      if (this.t < GLOW || !this.last || (this.settled < 6 && this.t < LATEST)) return null;
      this.shatter();
    }
    this.s += dt;
    this.debris(dt);
    const e = this.stand(dt);
    if (this.s >= SHOW) this.finish();
    return e;
  }

  private shatter() {
    const { rig } = this, b = rig.bones, col = (m: THREE.Matrix4, i: number) => new THREE.Vector3().setFromMatrixColumn(m, i);
    this.s = 0;
    this.fright = 0;
    this.base = { ...this.last! };
    this.from = {
      steel: col(b.steel.matrix, 3), axis: col(b.shaft.matrix, 0), gripL: col(b.handL.matrix, 3), gripR: col(b.handR.matrix, 3),
      hip: b.hip.rotation.clone(), chest: b.chest.rotation.clone(), angle: this.last!.h - this.last!.a,
    };
    this.side = this.from.steel.x >= 0 ? 1 : -1;
    this.sway.v = 1.5 * this.side;
    this.knees.v = -1.6;
    this.face.bobZ.v -= 5;
    this.face.beardZ.v += 3;
    rig.pot.visible = false;
    rig.showLegs();
    const rnd = rand(17);
    const add = (geometry: THREE.BufferGeometry, centre: THREE.Vector3, at: THREE.Vector3, rest: number, push: number) => {
      const mesh = new THREE.Mesh(geometry, rig.potMaterial), flat = V(centre.x, 0, centre.z).normalize();
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.extras.add(mesh);
      const out = centre.lengthSq() > 1e-6 ? V(flat.x, clamp(centre.y * 0.6, -0.5, 0.5), flat.z).normalize() : V(0, 1, 0);
      this.chunks.push({
        mesh, centre, at, rest, out, landed: false, turn: new THREE.Quaternion(),
        // Mostly sideways, so few pieces fly at the camera.
        v: V((out.x || rnd() - 0.5) * push * (0.9 + rnd() * 0.7), 0.7 + rnd() * 1.5 + Math.max(0, at.y) * 1.4, out.z * push * 0.45),
        spin: V((rnd() - 0.5) * 9, (rnd() - 0.5) * 6, (rnd() - 0.5) * 9),
      });
    };
    for (const s of shardMeshes()) add(s.geometry, s.centre, s.centre.clone(), 0.02, 1.6);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * 7, r = 0.05 + rnd() * 0.18, size = 0.018 + rnd() * 0.04, g = clodGeometry(i + 1);
      g.scale(size, size, size);
      add(g, V(0, 0, 0), V(Math.sin(a) * r, lerp(-0.2, SOIL_Y, rnd()), Math.cos(a) * r), size * 0.6, 0.9 + rnd());
    }
    // The heap the daisy lands in.
    const heap = new THREE.Mesh(clodGeometry(40), rig.potMaterial);
    heap.geometry.scale(0.14, 0.05, 0.1);
    heap.name = 'heap';
    heap.castShadow = heap.receiveShadow = true;
    this.extras.add(heap);

    const n = 46;
    this.flakes = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.011), new THREE.MeshBasicMaterial({ color: '#ffd98a', fog: false }), n);
    this.flakes.frustumCulled = false;
    for (let i = 0; i < n; i++) this.flakeSeeds.push({ a: rnd() * 7, r: 0.25 + rnd() * 0.75, up: 0.5 + rnd() * 1.5, y: rnd() * 0.7 - 0.35, z: rnd(), w: 3 + rnd() * 9 });
    this.extras.add(this.flakes);
  }

  private debris(dt: number) {
    const s = this.s, flash = Math.exp(-s * 2.6);
    this.look.uGlow.value = 4.5 * flash;
    this.halo.material.opacity = 0.95 * Math.exp(-s * 4);
    this.halo.scale.setScalar(1.8 + s * 2.4);
    this.halo.visible = s < 1.2;
    const q = new THREE.Quaternion(), up = V(0, 1, 0), n = new THREE.Vector3(), M = new THREE.Matrix4();
    for (const c of this.chunks) {
      for (let k = Math.ceil(dt / 0.012), h = dt / (k || 1); k > 0; k--) {
        c.v.y -= 11 * h;
        c.at.addScaledVector(c.v, h);
        const floor = GROUND + c.rest;
        // Past the edge of the little summit there is nothing to land on.
        if (c.at.y < floor && c.at.y > floor - 0.25 && Math.abs(c.at.x) < 1.6) {
          c.at.y = floor;
          c.v.y = c.v.y < -0.9 ? -c.v.y * 0.24 : 0;
          c.v.x *= 0.62;
          c.v.z *= 0.62;
          c.spin.multiplyScalar(0.55);
          c.landed = true;
        }
        const w = c.spin.length();
        if (w > 0.01) c.turn.premultiply(q.setFromAxisAngle(n.copy(c.spin).divideScalar(w), w * h));
        if (c.landed) {
          n.copy(c.out).applyQuaternion(c.turn);
          q.setFromUnitVectors(n, n.y < 0 ? up.clone().negate() : up);
          c.turn.premultiply(new THREE.Quaternion().slerp(q, 1 - Math.exp(-12 * h)));
        }
      }
      c.mesh.matrix.makeRotationFromQuaternion(c.turn).setPosition(c.at).multiply(M.makeTranslation(-c.centre.x, -c.centre.y, -c.centre.z));
      c.mesh.visible = c.at.y > -14;
    }
    if (this.flakes) {
      this.flakeSeeds.forEach((f, i) => {
        const go = 1 - Math.exp(-s * 2.2), size = Math.max(0, 1 - s / 3.2) * smooth(0, 0.08, s);
        M.makeRotationFromEuler(new THREE.Euler(s * f.w, s * f.w * 0.7, f.a)).scale(V(size, size, size)).setPosition(Math.sin(f.a) * (0.3 + f.r * go), f.y + f.up * go - 0.16 * s * s, Math.cos(f.a) * 0.4 + f.z * 0.4 * go);
        this.flakes!.setMatrixAt(i, M);
      });
      this.flakes.instanceMatrix.needsUpdate = true;
      this.flakes.visible = s < 3.2;
    }
    const heap = this.extras.getObjectByName('heap'), fall = Math.min(SOIL_Y - GROUND - 0.03, 5.5 * s * s), S = -this.side;
    // The daisy rides its clump of soil to the ground and stays upright.
    const k = smooth(0, 0.3, s);
    this.rig.nudge('sprout', S * 0.42 * k + 0.205 * k, -fall, 0.16 * k);
    heap?.position.set(-0.205 + S * 0.42 * k + 0.205 * k, SOIL_Y - fall - 0.02, 0.13 + 0.16 * k);
  }

  private stand(dt: number): Expression {
    const { rig, side: S } = this, s = this.s, b = rig.bones, f = this.from!;
    const up = span(s, 0.45, 1.25), wobble = 1 - span(s, 1.7, 2.5), stretch = span(s, 2.35, 2.9) * (1 - span(s, 3.45, 3.95)), view = span(s, 3.6, 4.5);
    const breath = Math.sin(this.t * 1.7), take = span(s, 0, 0.45);
    const sway = this.sway.step(0, dt) + wobble * up * 0.05 * Math.sin(s * 7.5), knee = this.knees.step(0, dt);

    // Hips: a drop as the pot goes, then up onto his own feet, then up on his toes.
    const toes = 0.045 * stretch, sink = 0.1 * span(s, 0, 0.3) * (1 - up) + 0.02 * wobble * up * (0.5 + 0.5 * Math.sin(s * 11));
    const turn = -S * (0.62 * view), arch = -0.16 * stretch - 0.04 * view;
    const hip = rig.nudge('hip', sway * 0.35, lerp(0, 0.056, up) - sink + knee * 0.12 + toes, 0);
    hip.rotation.set(lerp(f.hip.x, 0.1 * wobble + arch * 0.3, take), lerp(f.hip.y, turn * 0.6, take), lerp(f.hip.z, -sway * 0.7, take));
    const chest = rig.nudge('chest', 0, 0.022 * stretch + 0.003 * breath, 0);
    chest.rotation.set(lerp(f.chest.x, 0.16 * wobble * (1 - up * 0.5) + arch, take), lerp(f.chest.y, turn * 0.5, take), lerp(f.chest.z, sway * 1.3 + 0.1 * stretch * Math.sin(s * 3.2), take));
    chest.scale.set(1 + 0.01 * breath, 1 + 0.03 * stretch, 1 + 0.014 * breath);
    rig.settleTorso();

    // Feet stay under him; one of them tries a little step during the wobble.
    const step = Math.max(0, Math.sin((s - 1.35) * 6.2)) * span(s, 1.35, 1.5) * (1 - span(s, 2.2, 2.4)), wide = span(s, 0.1, 0.5);
    for (const k of [1, -1]) {
      const lift = (k === -S ? step * 0.07 : 0) + toes, yaw = k * 0.32 + turn * 0.55;
      const ankle = V(k * lerp(0.085, 0.125, wide), GROUND + LEG.ankle + lift, 0.015 - 0.05 * view * k * S);
      rig.setLeg(k, ankle, yaw, -k * 0.25 * (k === -S ? step : 0), V(k * lerp(0.35, 0.1, up), 0, 1).normalize());
    }

    // The hammer swings down round his fist and becomes a staff, standing on its own heavy head.
    const plant = span(s, 0.05, 0.85), start = S > 0 ? f.gripL : f.gripR, along0 = start.distanceTo(f.steel), HOLD = 1.02;
    const turnBy = Math.atan2(Math.sin(-Math.PI / 2 - f.angle), Math.cos(-Math.PI / 2 - f.angle)), angle = f.angle + turnBy * plant;
    const lean = V(-S * 0.035, -1, -0.02).normalize(), foot = V(S * 0.5, GROUND + 0.085, 0.16);
    const axis = V(Math.cos(angle), Math.sin(angle), lerp(f.axis.z, 0, plant)).lerp(lean, plant ** 3).normalize();
    const steel = start.clone().lerp(foot.clone().addScaledVector(lean, -HOLD), plant).addScaledVector(axis, lerp(along0, HOLD, plant));
    steel.y = Math.max(steel.y, foot.y);
    rig.setHammer(steel, angle, axis);

    // The near hand keeps the staff, lets go for the stretch and comes back. The other one flaps, stretches, and rests on his hip.
    const onStaff = (d: number) => steel.clone().addScaledVector(axis, -d);
    for (const k of [1, -1]) {
      const near = k === S;
      const flap = V(k * (0.56 + 0.03 * Math.sin(s * 9)), 0.5 + 0.13 * Math.sin(s * 8.3) * wobble - sway * k * 0.6, 0.14);
      const high = V(k * (0.3 + 0.02 * Math.sin(s * 5)), 1.23 + toes + 0.02 * breath, 0.02);
      const hipFist = V(k * 0.285, 0.41 + 0.004 * breath, 0.05).applyAxisAngle(V(0, 1, 0), turn * 0.8);
      const begin = near ? onStaff(lerp(along0, HOLD, plant)) : (k > 0 ? f.gripL : f.gripR).clone().lerp(flap, take);
      const g = begin.lerp(high, stretch).lerp(near ? onStaff(1.06) : hipFist, view * (1 - stretch));
      // Bow the path outward so fists never pass through his face or the beard.
      g.x += k * 0.16 * Math.sin(Math.PI * stretch);
      g.z += 0.1 * Math.sin(Math.PI * stretch);
      const x = near ? axis.clone() : f.axis.clone().lerp(V(-k * 0.2, 0.75, 0.6).normalize(), take).normalize();
      x.lerp(V(-k * 0.45, 0.35, 0.8).normalize(), stretch).normalize();
      if (!near) x.lerp(V(-k * 0.25, 0.1, 1).normalize(), view * (1 - stretch)).normalize();
      const pole = V(k * 0.9, lerp(-0.35, 0.1, stretch), lerp(-0.3, -0.15, stretch)).lerp(V(k, near ? -0.6 : 0.1, -0.45), view).normalize();
      const wrist = near ? undefined : rig.shoulder(k, new THREE.Vector3()).addScaledVector(pole, 0.2).lerp(V(g.x + k * 0.5, g.y + 0.22, g.z - 0.2), view * (1 - stretch));
      rig.setArm(k, g, x, pole, wrist);
    }

    // Shock, then his own feet, then a yawn, then the view.
    const shock = 1 - span(s, 0.7, 1.2), feet = span(s, 0.7, 1.05) * (1 - span(s, 2.2, 2.5));
    b.hat.rotation.y = 0;
    return {
      ...CALM,
      yaw: -S * 0.5 * view + feet * -S * 0.18 * Math.sin(s * 4.2), pitch: 0.5 * feet - 0.3 * stretch - 0.1 * view + 0.1 * shock,
      roll: -sway * 0.8 + 0.07 * stretch * S + 0.02 * view * breath, dx: 0, dy: 0,
      eyeX: -S * 0.5 * view, eyeY: 0.7 * feet - 0.35 * view,
      wide: Math.max(shock, 0.55 * feet), shut: span(stretch, 0.35, 0.8), squint: 0.8 * stretch, open: Math.max(0.8 * shock, 0.25 * feet, 1.05 * stretch), smile: Math.max(0.4 * feet, view),
    };
  }

  dispose() {
    this.finish();
    this.extras.removeFromParent();
    this.halo.material.map?.dispose();
    this.halo.material.dispose();
    for (const c of this.chunks) c.mesh.geometry.dispose();
    (this.extras.getObjectByName('heap') as THREE.Mesh | undefined)?.geometry.dispose();
    if (this.flakes) { this.flakes.geometry.dispose(); (this.flakes.material as THREE.Material).dispose(); this.flakes.dispose(); }
  }
}
