import * as THREE from 'three';
import { ARM, BONE, BONES, HEAD_Y, LEG, gardenerGeometry, legsGeometry, type BoneName } from './gardener.ts';
import { climberMaterial, type LookUniforms } from './material.ts';
import { potGeometry } from './pot.ts';
import { clamp } from './sculpt.ts';

/** Damped spring. Substeps keep it stable at any frame rate. */
export class Spring {
  x = 0;
  v = 0;
  private readonly k: number;
  private readonly c: number;
  /** `hz` is how fast it swings, `damp` is 1 for no overshoot. */
  constructor(hz: number, damp: number) {
    const w = hz * Math.PI * 2;
    this.k = w * w;
    this.c = 2 * damp * w;
  }
  step(to: number, dt: number) {
    for (let n = Math.ceil(dt / 0.008), h = dt / (n || 1); n > 0; n--) {
      this.v += (this.k * (to - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  set(x: number) { this.x = x; this.v = 0; }
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), D = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), T = new THREE.Vector3();
const M = new THREE.Matrix4();

/**
 * Two-bone reach. Both bones share a bend plane that contains `pole`, with +y
 * pointing out of the bend, so skin across the joint never twists.
 */
function reach(root: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, l1: number, l2: number, a: THREE.Bone, b: THREE.Bone) {
  D.subVectors(target, root);
  const len = Math.max(D.length(), 0.02), dir = D.divideScalar(len), full = (l1 + l2) * 0.985, s = Math.max(1, len / full);
  l1 *= s; l2 *= s;
  P.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1);
  E.copy(root).addScaledVector(dir, l1 * c).addScaledVector(P, l1 * Math.sqrt(1 - c * c));
  const seg = (bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) => {
    X.subVectors(to, from).normalize();
    Y.copy(P).addScaledVector(X, -P.dot(X)).normalize();
    Z.crossVectors(X, Y);
    bone.matrix.makeBasis(X.multiplyScalar(s), Y, Z).setPosition(from);
  };
  seg(a, root, E);
  seg(b, E, target);
}

export interface Look { yaw: number; pitch: number; roll: number; dx: number; dy: number }

/** Skeleton, meshes and the maths that puts hands on handles. It knows nothing about the game. */
export class Rig {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<BoneName, THREE.Bone>;
  readonly pot: THREE.Mesh;
  readonly body: THREE.SkinnedMesh;
  readonly potMaterial: THREE.MeshStandardMaterial;
  private readonly bodyMaterial: THREE.MeshStandardMaterial;
  private readonly rest = {} as Record<BoneName, THREE.Vector3>;
  private readonly skeleton: THREE.Skeleton;
  private readonly chest = new THREE.Matrix4();
  private legs: THREE.SkinnedMesh | null = null;

  constructor(look: LookUniforms) {
    const list: THREE.Bone[] = [], inverses: THREE.Matrix4[] = [];
    for (const [name, parent, pivot] of BONES) {
      const b = new THREE.Bone(), from = parent ? BONES[BONE[parent as BoneName]]![2] : [0, 0, 0];
      b.position.set(pivot[0] - from[0]!, pivot[1] - from[1]!, pivot[2] - from[2]!);
      if (name === 'head') b.position.y = HEAD_Y - from[1]!;
      this.rest[name] = b.position.clone();
      this.bones[name] = b;
      (parent ? this.bones[parent as BoneName] : this.root).add(b);
      list.push(b);
      inverses.push(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
    }
    for (const n of ['upL', 'foreL', 'handL', 'upR', 'foreR', 'handR', 'shaft', 'steel', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const) this.bones[n].matrixAutoUpdate = false;
    this.skeleton = new THREE.Skeleton(list, inverses);
    // Two materials with one program: three.js would otherwise flip a shared one between skinned and rigid every frame.
    this.bodyMaterial = climberMaterial(look);
    this.potMaterial = climberMaterial(look);
    this.body = this.skinned(gardenerGeometry());
    this.pot = new THREE.Mesh(potGeometry(), this.potMaterial);
    this.pot.castShadow = this.pot.receiveShadow = true;
    this.root.add(this.pot);
  }

  private skinned(g: THREE.BufferGeometry) {
    const m = new THREE.SkinnedMesh(g, this.bodyMaterial);
    m.castShadow = m.receiveShadow = true;
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 2.7);
    this.root.add(m);
    m.bind(this.skeleton, new THREE.Matrix4());
    return m;
  }

  showLegs() { this.legs ??= this.skinned(legsGeometry()); }

  /** Moves a bone from its resting place. */
  nudge(name: BoneName, x: number, y: number, z: number) {
    const r = this.rest[name];
    this.bones[name].position.set(r.x + x, r.y + y, r.z + z);
    return this.bones[name];
  }

  /** Call after posing `hip` and `chest`; shoulders and head hang off the result. */
  settleTorso() {
    const { hip, chest } = this.bones;
    hip.updateMatrix();
    chest.updateMatrix();
    this.chest.multiplyMatrices(hip.matrix, chest.matrix);
  }

  setHead(l: Look) {
    const h = this.bones.head;
    h.rotation.set(l.pitch, l.yaw, l.roll, 'YXZ');
    // Turn about the neck, not the middle of the skull.
    T.set(0, 0.15, 0.015).applyEuler(h.rotation);
    const r = this.rest.head;
    h.position.set(r.x + T.x + l.dx, r.y - 0.15 + T.y + l.dy, r.z - 0.015 + T.z);
  }

  shoulder(side: number, out: THREE.Vector3) {
    const p = BONES[BONE.chest]![2];
    return out.set(side * ARM.shoulderX - p[0], ARM.shoulderY - p[1], ARM.shoulderZ - p[2]).applyMatrix4(this.chest);
  }

  /**
   * Puts the fist for `side` round a bar at `grip` running along `axis` (unit, toward the
   * thumb) and bends the arm to suit. `wrist` is a point the wrist should lean toward.
   */
  setArm(side: number, grip: THREE.Vector3, axis: THREE.Vector3, pole: THREE.Vector3, wrist?: THREE.Vector3) {
    const L = side > 0, from = this.shoulder(side, new THREE.Vector3());
    // The shoulder gives a little toward the hand.
    T.subVectors(grip, from);
    from.addScaledVector(T, 0.055 / Math.max(T.length(), 0.2) * clamp((T.length() - 0.42) / 0.2));
    const hand = this.bones[L ? 'handL' : 'handR'];
    X.copy(axis);
    if (wrist) T.copy(wrist).sub(grip); else T.copy(from).addScaledVector(pole, 0.2).sub(grip);
    Y.copy(T).addScaledVector(X, -T.dot(X)).normalize();
    Z.crossVectors(X, Y);
    hand.matrix.makeBasis(X, Y, Z).setPosition(grip);
    W.copy(grip).addScaledVector(Y, ARM.grip);
    reach(from, W, pole, ARM.upper, ARM.fore, this.bones[L ? 'upL' : 'upR'], this.bones[L ? 'foreL' : 'foreR']);
  }

  /** Foot flat at `ankle`, turned by `yaw` and rolled by `roll`. */
  setLeg(side: number, ankle: THREE.Vector3, yaw: number, roll: number, pole: THREE.Vector3) {
    const L = side > 0;
    W.set(side * LEG.hipX, 0.3 - BONES[BONE.hip]![2][1], 0).applyMatrix4(this.bones.hip.matrix);
    const from = W.clone();
    reach(from, ankle, pole, LEG.thigh, LEG.shin, this.bones[L ? 'thighL' : 'thighR'], this.bones[L ? 'shinL' : 'shinR']);
    this.bones[L ? 'footL' : 'footR'].matrix.makeRotationFromEuler(new THREE.Euler(0, yaw, roll, 'YXZ')).setPosition(ankle);
  }

  /** Steel at `at` turned by `angle` in the picture plane, handle running back along `axis`. */
  setHammer(at: THREE.Vector3, angle: number, axis: THREE.Vector3) {
    this.bones.steel.matrix.makeRotationZ(angle).setPosition(at);
    X.copy(axis);
    Y.set(-Math.sin(angle), Math.cos(angle), 0);
    Y.addScaledVector(X, -Y.dot(X)).normalize();
    Z.crossVectors(X, Y);
    this.bones.shaft.matrix.copy(M.makeBasis(X, Y, Z)).setPosition(at);
  }

  dispose() {
    this.skeleton.dispose();
    this.bodyMaterial.dispose();
    this.potMaterial.dispose();
    this.root.removeFromParent();
  }
}
