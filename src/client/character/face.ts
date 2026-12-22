import { Spring, type Rig } from './rig.ts';
import { clamp, lerp } from './sculpt.ts';

/** What the head and features are doing. Angles in radians, the rest 0 to 1. */
export interface Expression {
  yaw: number;
  pitch: number;
  roll: number;
  /** Head shift in metres. */
  dx: number;
  dy: number;
  /** Eyes on top of the head turn, -1 to 1. */
  eyeX: number;
  eyeY: number;
  shut: number;
  wide: number;
  squint: number;
  open: number;
  strain: number;
  smile: number;
}
export const CALM: Expression = { yaw: 0, pitch: 0, roll: 0, dx: 0, dy: 0, eyeX: 0, eyeY: 0, shut: 0, wide: 0, squint: 0, open: 0, strain: 0, smile: 0 };

/** Head, features and everything loose that hangs off them. */
export class Face {
  private readonly rig: Rig;
  private blink = 2;
  private time = 0;
  readonly beardX = new Spring(2.1, 0.28);
  readonly beardZ = new Spring(2.3, 0.3);
  readonly bobX = new Spring(3.0, 0.16);
  readonly bobZ = new Spring(3.2, 0.18);
  readonly stem = new Spring(2.4, 0.14);

  constructor(rig: Rig) { this.rig = rig; }

  reset() { for (const s of [this.beardX, this.beardZ, this.bobX, this.bobZ, this.stem]) s.set(0); }

  /** Beard, bobble and daisy lag behind. Speeds are in the pot's own frame, `tilt` is his total lean. */
  sway(vx: number, vy: number, tilt: number, dt: number) {
    this.time += dt;
    this.beardX.step(clamp(vx * 0.045 - tilt * 0.6, -0.4, 0.4), dt);
    this.beardZ.step(clamp(-vy * 0.055, -0.05, 0.75), dt);
    this.bobX.step(clamp(vx * 0.1 - tilt * 0.5, -0.8, 0.8), dt);
    this.bobZ.step(clamp(vy * 0.08, -0.9, 0.9), dt);
    this.stem.step(clamp(vx * 0.09 - tilt * 0.4 + 0.03 * Math.sin(this.time * 1.7), -0.6, 0.6), dt);
    this.rig.bones.sprout.rotation.set(clamp(vy * 0.05, -0.5, 0.5), 0, this.stem.x);
  }

  apply(e: Expression, dt: number) {
    const { rig } = this, b = rig.bones, t = this.time;
    rig.setHead(e);
    if ((this.blink -= dt) < -0.15) this.blink = Math.random() < 0.18 ? 0.12 : 1.8 + Math.random() * 3.6;
    const shut = Math.max(this.blink < 0 ? Math.sin(clamp(-this.blink / 0.15) * Math.PI) : 0, e.shut);
    for (const k of [1, -1]) {
      const L = k > 0;
      b[L ? 'lidL' : 'lidR'].rotation.x = lerp(lerp(-0.6, -1.05, e.wide) + e.squint * 0.18, 0.22, shut);
      b[L ? 'bagL' : 'bagR'].rotation.x = lerp(lerp(0.74, 0.95, e.wide) - e.squint * 0.4 - e.smile * 0.3, 0.2, shut);
      const eye = b[L ? 'eyeL' : 'eyeR'];
      eye.rotation.set(clamp(e.eyeY, -1, 1) * 0.3, clamp(e.eyeX, -1, 1) * 0.42, 0);
      eye.scale.setScalar(1 + 0.03 * e.wide);
      const brow = rig.nudge(L ? 'browL' : 'browR', -k * 0.004 * e.squint, 0.014 * e.wide - 0.011 * e.squint + 0.005 * e.smile, 0.004 * e.squint);
      brow.rotation.z = k * (0.3 * e.squint - 0.3 * e.wide - 0.12 * e.smile);
    }
    // Closed, the mouth sits back behind the moustache.
    const mouth = rig.nudge('mouth', 0, -0.012 * e.open, 0.016 * e.open - 0.022 * (1 - e.open));
    mouth.scale.set(1 + 0.2 * e.strain - 0.22 * e.wide + 0.25 * e.smile, 0.3 + 1.1 * e.open, 1);
    const tache = rig.nudge('tache', 0, 0.011 * e.open + 0.004 * e.strain + 0.004 * e.smile, 0.004 * e.open);
    tache.rotation.z = 0.03 * Math.sin(t * 23) * e.strain;
    tache.scale.set(1 + 0.05 * e.squint + 0.08 * e.smile, 1, 1);
    // The beard hangs, whatever the head does.
    const jaw = rig.nudge('beard', 0, -0.014 * e.open, 0);
    jaw.rotation.set(-this.beardZ.x * 0.45 - e.pitch * 0.3 + 0.08 * e.open, 0, this.beardX.x * 0.4);
    b.beardTip.rotation.set(-this.beardZ.x * 0.8 - e.pitch * 0.25, 0, this.beardX.x * 0.8 - e.yaw * 0.04);
    // In a long fall the wind gets under the hat and turns the beard up.
    const wind = clamp((this.beardZ.x - 0.35) / 0.4) * e.wide, flap = Math.sin(t * 27) * wind;
    rig.nudge('hat', 0, 0.06 * wind + 0.01 * flap, -0.01 * wind);
    jaw.rotation.x -= 0.04 * flap;
    b.beardTip.rotation.x -= 0.25 * wind + 0.12 * flap;
    b.hat.rotation.set(this.bobZ.x * 0.12, 0, this.bobX.x * 0.22 + 0.05 * flap);
    b.bobble.rotation.set(-this.bobZ.x * 0.55, 0, this.bobX.x * 0.7);
    rig.nudge('bobble', 0, -this.bobZ.x * 0.014, 0);
  }
}
