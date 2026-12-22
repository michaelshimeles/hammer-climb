import * as THREE from 'three';
import { FEEL } from '../../shared/config.ts';
import { POT_OUTLINE } from '../../shared/sim.ts';
import type { Pose, SimEvent } from '../../shared/types.ts';
import { Ending } from './ending.ts';
import { Face } from './face.ts';
import { HANDLE } from './gardener.ts';
import type { LookUniforms } from './material.ts';
import { Rig, Spring } from './rig.ts';
import { clamp, lerp, smooth } from './sculpt.ts';
import { NameTag } from './tag.ts';

export interface ClimberOptions {
  /** Index into GLAZES. */
  color: number;
  /** Friends get a name tag and a slightly faded look. */
  name?: string;
  remote?: boolean;
  /** Finished climbs so far; each one adds gold to the pot. */
  wins?: number;
}

/** Pot glaze colours, picked per player. */
export const GLAZES = ['#2f7f86', '#b4472f', '#d9a02b', '#4b5fa8', '#6f8f3a', '#8a4a86', '#e6e0d2', '#2e2f36'];
/** Hat wool that sets off each glaze. */
const HATS = ['#d8922a', '#2c6f78', '#a8402c', '#d4693a', '#7d3c60', '#7f9a4e', '#2f5488', '#bb3a2e'];

/** Friends stand this far behind the local player. */
const BEHIND = -0.5;
/** Handle distance in front of the shoulder pivot. */
const HOLD_Z = 0.385;

/** How far forward the gardener's front reaches at a point of his own silhouette, 0 outside it. */
function frontAt(x: number, y: number): number {
  const bulge = (half: number, deep: number) => (Math.abs(x) < half ? deep * Math.sqrt(1 - (x / half) ** 2) : 0);
  if (y < -0.42 || y > 1.22) return 0;
  if (y > 0.8) return bulge(0.18, 0.24);
  const chest = y > 0.3 ? Math.max(bulge(0.27, 0.25), y > 0.56 ? bulge(0.17, 0.27) : 0) : 0;
  if (y > 0.384) return chest;
  let r = 0;
  for (let i = 1; i < 6; i++) {
    const a = POT_OUTLINE[i]!, b = POT_OUTLINE[i + 1]!;
    if (y >= a[1] && y <= b[1]) r = lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1] || 1));
  }
  return Math.max(chest, bulge(r + 0.01, r + 0.01));
}

const ease = (x: number, to: number, rate: number, dt: number) => x + (to - x) * (1 - Math.exp(-rate * dt));

/** The person in the pot. Position it with `setPose`; it does its own animation. */
export class Climber {
  readonly group = new THREE.Group();
  private readonly rig: Rig;
  private readonly expression: Face;
  private readonly look: LookUniforms;
  private readonly tag: NameTag | null;
  private readonly remote: boolean;
  private ending: Ending | null = null;

  private last: Pose | null = null;
  private time = Math.random() * 20;
  private vx = 0;
  private vy = 0;
  /** 1 when his left hand (screen right) leads up the handle, -1 for the other. */
  private lead = 1;
  private leadTo = 1;
  private slope = 0;
  private headX = 0;
  private headY = 0;
  private grip = false;
  private grounded = true;
  private still = 0;
  private wince = 0;
  private gazeAt = 0;
  private gazeX = 0;
  private gazeY = 0;
  private readonly mood = { alarm: 0, strain: 0, wince: 0, calm: 0, reach: 0 };
  private readonly yaw = new Spring(3.2, 0.8);
  private readonly pitch = new Spring(3.2, 0.8);
  private readonly peek = new Spring(2.6, 0.9);
  private readonly twist = new Spring(2.8, 0.75);
  private readonly lean = new Spring(2.4, 0.7);
  private readonly bow = new Spring(2.6, 0.8);
  private readonly squash = new Spring(3.6, 0.38);

  constructor(o: ClimberOptions) {
    const i = ((o.color % GLAZES.length) + GLAZES.length) % GLAZES.length;
    this.remote = !!o.remote;
    this.look = {
      uGlaze: { value: new THREE.Color(GLAZES[i]) }, uHat: { value: new THREE.Color(HATS[i]) },
      uGild: { value: clamp((o.wins ?? 0) / 10) }, uGlow: { value: 0 }, uWash: { value: this.remote ? 0.2 : 0 },
    };
    this.rig = new Rig(this.look);
    this.expression = new Face(this.rig);
    this.group.add(this.rig.root);
    this.tag = o.name ? new NameTag(o.name, GLAZES[i]!) : null;
    if (this.tag) this.group.add(this.tag.sprite);
  }

  setPose(p: Pose, dt: number) {
    const last = this.last, fresh = !last || Math.hypot(p.x - last.x, p.y - last.y) > 2.5;
    this.last = { ...p };
    this.time += dt;
    if (fresh) this.reset(p);
    else if (dt > 1e-4) this.track(p, last, dt);
    const at = this.ending ? this.ending.place(p) : p;
    this.rig.root.position.set(at.x, at.y, this.remote ? BEHIND : 0);
    this.rig.root.rotation.z = at.a;
    this.feel(p, dt, fresh);
    const held = this.ending?.update(dt);
    this.expression.sway(held ? 0 : this.vx * Math.cos(p.a) + this.vy * Math.sin(p.a), held ? 0 : this.vy * Math.cos(p.a) - this.vx * Math.sin(p.a), held ? held.roll : p.a + this.lean.x * 0.8, dt);
    if (held) { this.expression.apply(held, dt); return; }
    this.pose(p, dt, fresh);
    this.face(p, dt, fresh);
    this.tag?.place(p.x - Math.sin(p.a) * 0.9, p.y + 1.36 + 0.06 * Math.cos(p.a));
  }

  private reset(p: Pose) {
    this.vx = this.vy = this.wince = this.still = this.slope = 0;
    this.grip = false;
    this.grounded = true;
    this.lead = this.leadTo = Math.cos(p.h - p.a) >= 0 ? 1 : -1;
    this.squash.set(0);
    this.expression.reset();
  }

  /** Works out from motion alone what the body should be feeling. Friends have nothing else to go on. */
  private track(p: Pose, q: Pose, dt: number) {
    const vx = (p.x - q.x) / dt, vy = (p.y - q.y) / dt, was = this.vy;
    this.vx = ease(this.vx, vx, 22, dt);
    this.vy = ease(this.vy, vy, 22, dt);
    if (this.remote && was < -5 && vy > was * 0.35) { this.thud(-was); this.vy = vy; }
    const hx = p.x - Math.sin(p.a) * FEEL.shoulderY + Math.cos(p.h) * p.r, hy = p.y + Math.cos(p.a) * FEEL.shoulderY + Math.sin(p.h) * p.r;
    const headSpeed = Math.hypot(hx - this.headX, hy - this.headY) / dt, speed = Math.hypot(vx, vy);
    this.headX = hx;
    this.headY = hy;
    if (headSpeed > 1.6) this.grip = false;
    if (this.remote && headSpeed < 0.2 && speed > 0.4) this.grip = true;
    if (vy > 0.5 || vy < -2) this.grounded = false;
    this.still = speed < 0.12 && headSpeed < 0.15 ? this.still + dt : 0;
  }

  private thud(speed: number) {
    this.squash.v += clamp(speed * 0.22, 0, 2.6);
    this.grounded = true;
    if (speed > 5) this.wince = Math.max(this.wince, clamp(speed * 0.07, 0.35, 1.1));
  }

  /** Grunts, squash, hammer sparks: anything the body does in response to a hit. */
  react(e: SimEvent) {
    if (e.type === 'scrape') this.grip = true;
    if (e.type !== 'hit') return;
    if (e.part === 'head') {
      this.grip = true;
      this.squash.v += clamp(e.speed * 0.05, 0, 0.5);
    } else this.thud(e.speed);
  }

  private feel(p: Pose, dt: number, fresh: boolean) {
    const m = this.mood, k = fresh ? 1e3 : 1;
    const reachOut = smooth(0.7, 1.8, p.r), speed = Math.hypot(this.vx, this.vy);
    const hanging = this.grip && !this.grounded, pulling = this.grip && speed > 0.35 && speed < 5;
    this.wince = Math.max(0, this.wince - dt);
    const d = fresh ? 1 : dt;
    m.alarm = ease(m.alarm, Math.max(smooth(-4, -9, this.vy), this.ending?.fright ?? 0), this.vy < -4 ? 9 : 5, d * k);
    m.wince = ease(m.wince, this.wince > 0 ? 1 : 0, this.wince > 0 ? 40 : 7, d * k);
    m.strain = ease(m.strain, hanging || pulling ? 0.55 + 0.45 * reachOut : 0, 7, d * k);
    m.calm = ease(m.calm, smooth(4, 9, this.still), 1.5, d * k);
    m.reach = ease(m.reach, reachOut, 12, d * k);
  }

  private pose(p: Pose, dt: number, fresh: boolean) {
    const { rig, mood } = this, h = p.h - p.a, c = Math.cos(h), n = Math.sin(h), r = p.r;
    const go = (s: Spring, to: number) => { if (fresh) s.set(to); else s.step(to, dt); return s.x; };

    // Swap which hand leads once the hammer is clearly on the other side.
    if (c * this.leadTo < -0.2) this.leadTo = -this.leadTo;
    this.lead = clamp(this.lead + Math.sign(this.leadTo - this.lead) * Math.min(Math.abs(this.leadTo - this.lead), dt * 11), -1, 1);

    const breath = Math.sin(this.time * lerp(2.1, 1.35, mood.calm)), up = Math.max(0, n), down = Math.max(0, -n);
    const tremor = mood.strain * 0.006 * Math.sin(this.time * 47) * Math.sin(this.time * 13);
    const twist = go(this.twist, c * lerp(0.22, 0.4, mood.reach)), lean = go(this.lean, clamp(-c * lerp(0.03, 0.09, mood.reach) * (1 - 0.5 * mood.strain) + this.vx * 0.012, -0.2, 0.2));
    const bow = go(this.bow, 0.03 + down * lerp(0.08, 0.26, mood.reach) - up * 0.07 * mood.reach + mood.wince * 0.1), sq = go(this.squash, 0);
    const hip = rig.nudge('hip', 0, -clamp(sq, -0.35, 0.6) * 0.09 + 0.035 * mood.alarm, 0), chest = rig.nudge('chest', 0, 0.003 * breath, 0);
    hip.rotation.set(bow * 0.4, twist * 0.35, lean * 0.45);
    chest.rotation.set(bow * 0.6, twist * 0.65, lean * 0.55 + tremor);
    const puff = 1 + 0.009 * breath + 0.05 * clamp(sq, -0.4, 0.6);
    chest.scale.set(puff, 1 - 0.05 * clamp(sq, -0.4, 0.6), 1 + (puff - 1) * 1.5);
    rig.settleTorso();

    // The handle is a straight line in front of him. It angles back so the steel sits
    // in the plane of the rock, as far as his own body and the pot allow.
    const z0 = HOLD_Z + 0.04 * down * down;
    let slope = Math.max((0.05 - z0) / Math.max(r, 0.3), -0.3);
    const cap = 0.13;
    for (let i = 1; i <= 12; i++) {
      const s = (i / 12) * (r - 0.08);
      if (s > 0.12) slope = Math.max(slope, (frontAt(c * s, FEEL.shoulderY + n * s) + 0.036 - z0) / s);
    }
    for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
      const s = r + u * FEEL.headAlong, w = v * FEEL.headAcross, f = frontAt(c * s - n * w, FEEL.shoulderY + n * s + c * w);
      if (f > 0) slope = Math.max(slope, (f + 0.094 - z0) / r);
    }
    // Same line on the butt side, which swings past his face at short reach.
    for (let i = 1; i <= 8; i++) {
      const s = (i / 8) * (HANDLE - r);
      if (s > 0.12) slope = Math.min(slope, Math.max(-(frontAt(-c * s, FEEL.shoulderY - n * s) + 0.034 - z0) / s, cap * 0.3));
    }
    this.slope = fresh ? slope : ease(this.slope, slope, 26, dt);
    slope = Math.min(this.slope, 0.45);
    const axis = new THREE.Vector3(c, n, slope).normalize();
    const along = (s: number) => new THREE.Vector3(c * s, FEEL.shoulderY + n * s, z0 + slope * s);
    rig.setHammer(along(r), h, axis);

    // Pointing up, the fists stay below his eyes until he really has to stretch.
    const far = lerp(0.2, 0.6 - 0.18 * up * up - 0.24 * down * down, smooth(lerp(0.45, 1.05, up * up), 1.8, r));
    const front = Math.min(r - 0.17, far), rear = Math.max(front - (0.27 - 0.07 * down), r - HANDLE + 0.06);
    const f = smooth(-1, 1, this.lead), hop = Math.sin(Math.PI * f) * 0.075;
    for (const side of [1, -1]) {
      const mine = side > 0 ? f : 1 - f, g = along(lerp(rear, front, mine));
      // Mid swap, the hand coming forward passes over the one going back.
      if (this.leadTo === side) g.z += hop;
      rig.setArm(side, g, axis, this.pole(side, g, mine));
    }
  }

  /**
   * Where the elbow wants to be: out to the side, down and a little behind, but lifted clear of the rim when the
   * hand is low. An arm reaching across the chest would point straight away from that and flick over, so there the
   * elbow comes round in front of him instead.
   */
  private pole(side: number, g: THREE.Vector3, mine: number) {
    const low = smooth(0.95, 0.4, g.y), cross = smooth(-0.08, 0.3, -side * g.x);
    return new THREE.Vector3(side * lerp(0.85, 0.3, cross), lerp(lerp(-0.6, 0.12, low) + 0.17 * (1 - mine), -0.45, cross), lerp(-0.36, 0.6, cross)).normalize();
  }

  private face(p: Pose, dt: number, fresh: boolean) {
    const { mood: m } = this, h = p.h - p.a, c = Math.cos(h), n = Math.sin(h), t = this.time;
    const go = (s: Spring, to: number) => { if (fresh) s.set(to); else s.step(to, dt); return s.x; };
    // Look at the steel, unless nothing has happened for a while.
    const dx = c * p.r, dy = n * p.r + FEEL.shoulderY - 0.97;
    let yaw = clamp(Math.atan2(dx, 0.85) * 0.78, -0.82, 0.82), pitch = clamp(-Math.atan2(dy, Math.hypot(dx, 0.95)) * 0.62, -0.42, 0.46);
    if ((this.gazeAt -= dt) < 0) {
      this.gazeAt = 1.6 + Math.random() * 3;
      this.gazeX = Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 1.3;
      this.gazeY = (Math.random() - 0.6) * 0.3;
    }
    yaw = lerp(yaw, this.gazeX, m.calm);
    pitch = lerp(pitch, this.gazeY, m.calm);
    yaw *= 1 - 0.4 * m.alarm;
    pitch = lerp(pitch, 0.34, m.alarm * 0.7) + m.wince * 0.16 + m.strain * -0.03;
    // Duck aside when the handle would cross his face.
    const across = Math.exp(-((c / 0.42) ** 2)) * (n > 0 ? 1 : smooth(0.25, 0.6, HANDLE - p.r));
    const peek = go(this.peek, -this.leadTo * across);
    const y0 = go(this.yaw, yaw), p0 = go(this.pitch, pitch), sq = clamp(this.squash.x, -0.35, 0.6);
    const squint = Math.max(m.strain * 0.8, m.wince, m.calm * 0.12);
    this.expression.apply({
      yaw: y0 - this.twist.x * 0.6 - peek * 0.18, pitch: p0 - this.bow.x * 0.7, dx: peek * 0.065, dy: -sq * 0.025 - 0.006 * m.strain - 0.012 * m.wince,
      roll: -this.lean.x * 0.7 - peek * 0.13 + 0.03 * Math.sin(t * 0.6) * m.calm + m.strain * 0.02 * Math.sin(t * 31),
      eyeX: ((yaw - y0) * 0.8 + yaw * 0.34) / 0.42, eyeY: (pitch - p0 * 0.75) / 0.3,
      shut: Math.max(smooth(0.2, 0.9, m.wince), m.calm * 0.32), wide: m.alarm, squint, open: Math.max(m.alarm, m.wince * 0.35, m.strain * 0.38), strain: m.strain, smile: m.calm * 0.4,
    }, dt);

  }

  /** Ending: the pot breaks and the climber stands up. Resolves when the animation is over. */
  breakPot(): Promise<void> {
    this.ending ??= new Ending(this.rig, this.look, this.expression);
    return this.ending.done;
  }

  dispose() {
    this.ending?.dispose();
    this.tag?.dispose();
    this.rig.dispose();
    this.group.removeFromParent();
  }
}
