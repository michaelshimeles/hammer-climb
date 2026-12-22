import { Body, Chain, Circle, MotorJoint, Polygon, PrismaticJoint, RevoluteJoint, Settings, Vec2 as V2, World } from 'planck';
import type { Contact, Fixture } from 'planck';
import { DT, FEEL } from './config.ts';
import type { Piece, Pose, SimEvent, SimState, SurfaceId, Vec2 } from './types.ts';

Settings.maxPolygonVertices = 12;
Settings.linearSlop = 0.002;

const SURFACE_FRICTION: Record<SurfaceId, number> = {
  stone: 1,
  brick: 1,
  wood: 0.95,
  fabric: 1.15,
  metal: 0.7,
  glass: 0.45,
  ice: 0.2,
};

/** Pot outline relative to its centre. The renderer uses it too. */
export const POT_OUTLINE: Vec2[] = [
  [-0.17, -0.42], [0.17, -0.42], [0.33, -0.27], [0.395, -0.05], [0.34, 0.17], [0.27, 0.3],
  [0.31, 0.38], [-0.31, 0.38], [-0.27, 0.3], [-0.34, 0.17], [-0.395, -0.05], [-0.33, -0.27],
];
const TORSO: Vec2[] = [[-0.25, 0.36], [0.25, 0.36], [0.24, 0.72], [0.12, 0.8], [-0.12, 0.8], [-0.24, 0.72]];
/** Head circle relative to the pot centre: x, y, radius. */
export const HEAD_CIRCLE = [0, 0.97, 0.17] as const;

type Part = 'head' | 'pot' | 'body';
interface Tag { part?: Part; piece?: Piece }

/** Motor response: linear near zero, quadratic beyond, capped. */
const chase = (err: number, gain: number, curve: number, max: number) => clamp(err * (gain + curve * Math.abs(err)), -max, max);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (2 * Math.PI);
  return a < 0 ? a + Math.PI : a - Math.PI;
};

export interface SimOptions {
  pieces: Piece[];
  bellId?: string;
  spawn: Vec2;
  /** Skips continuous collision and events. Only for the bot's look-ahead, never for play. */
  draft?: boolean;
}

/**
 * One climber against a static mountain. The arms are a motor that swings the
 * handle about the shoulder plus a motorised slider along it, and both chase the
 * cursor. Every move in the game comes out of those two motors and contact.
 *
 * Deterministic: the same pieces, state and per-tick input give the same run.
 */
export class Sim {
  readonly events: SimEvent[] = [];
  tick = 0;
  private world!: World;
  private pot!: Body;
  private carrier!: Body;
  private hammer!: Body;
  private swing!: MotorJoint;
  private readonly ground: Body;
  private slider!: PrismaticJoint;
  private cx = 0.9;
  private cy = 0.5;
  private pendX = 0;
  private pendY = 0;
  private headContacts = 0;
  private readonly opts: SimOptions;

  constructor(opts: SimOptions) {
    this.opts = opts;
    this.world = new World({ gravity: V2(0, 0), allowSleep: false, continuousPhysics: !opts.draft });
    this.ground = this.world.createBody();
    for (const piece of opts.pieces) {
      const chain = new Chain(piece.pts.map((p) => V2(p[0], p[1])), true);
      this.ground.createFixture(chain, { userData: { piece } satisfies Tag, friction: 1, restitution: 0 });
    }
    this.world.on('pre-solve', (c) => this.preSolve(c));
    if (!opts.draft) this.world.on('begin-contact', (c) => this.beginContact(c));
    this.spawnBodies();
    this.setState(Sim.restState(opts.spawn[0], opts.spawn[1]));
  }

  static restState(x: number, y: number): SimState {
    return { x, y, a: 0, h: 0.6, r: 1.1, vx: 0, vy: 0, w: 0, hw: 0, rv: 0, cx: Math.cos(0.6) * 1.1, cy: Math.sin(0.6) * 1.1, tick: 0 };
  }

  private spawnBodies() {
    const w = this.world;
    this.pot = w.createDynamicBody({ bullet: true, linearDamping: 0, angularDamping: 0 });
    this.pot.createFixture(new Polygon(POT_OUTLINE.map((p) => V2(p[0], p[1]))), { density: 1, userData: { part: 'pot' } satisfies Tag, filterGroupIndex: -1 });
    this.pot.createFixture(new Polygon(TORSO.map((p) => V2(p[0], p[1]))), { density: 1, userData: { part: 'body' } satisfies Tag, filterGroupIndex: -1 });
    this.pot.createFixture(new Circle(V2(HEAD_CIRCLE[0], HEAD_CIRCLE[1]), HEAD_CIRCLE[2]), { density: 1, userData: { part: 'body' } satisfies Tag, filterGroupIndex: -1 });
    this.pot.setMassData({ mass: FEEL.bodyMass, center: V2(0, 0), I: FEEL.bodyInertia });

    this.carrier = w.createDynamicBody({ linearDamping: 0, angularDamping: 0 });
    this.carrier.setMassData({ mass: FEEL.carrierMass, center: V2(0, 0), I: FEEL.carrierInertia });

    this.hammer = w.createDynamicBody({ bullet: true, linearDamping: 0, angularDamping: 0 });
    const a = FEEL.headAlong, c = FEEL.headAcross, b = 0.035;
    this.hammer.createFixture(
      new Polygon([V2(-a, -c + b), V2(-a + b, -c), V2(a - b, -c), V2(a, -c + b), V2(a, c - b), V2(a - b, c), V2(-a + b, c), V2(-a, c - b)]),
      { density: 1, userData: { part: 'head' } satisfies Tag, filterGroupIndex: -1 },
    );
    this.hammer.setMassData({ mass: FEEL.hammerMass, center: V2(0, 0), I: FEEL.hammerInertia });

    w.createJoint(new RevoluteJoint({
      bodyA: this.pot, bodyB: this.carrier, localAnchorA: V2(0, FEEL.shoulderY), localAnchorB: V2(0, 0),
      referenceAngle: 0, collideConnected: false,
    }));
    // The swing motor turns the arms against the world, not against the pot. If the
    // pot took the reaction it would wind up like a spring and throw the climber.
    this.swing = w.createJoint(new MotorJoint({
      bodyA: this.ground, bodyB: this.carrier, maxForce: 0, maxTorque: 1, correctionFactor: 1, collideConnected: true,
    }))!;
    this.slider = w.createJoint(new PrismaticJoint({
      bodyA: this.carrier, bodyB: this.hammer, localAnchorA: V2(0, 0), localAnchorB: V2(0, 0), localAxisA: V2(1, 0),
      referenceAngle: 0, enableMotor: true, maxMotorForce: FEEL.armForce, motorSpeed: 0,
      enableLimit: true, lowerTranslation: FEEL.reachMin, upperTranslation: FEEL.reachMax, collideConnected: false,
    }))!;
  }

  /** Teleports to a saved state. Bodies are rebuilt so no solver history leaks across. */
  setState(s: SimState) {
    this.world.destroyBody(this.hammer);
    this.world.destroyBody(this.carrier);
    this.world.destroyBody(this.pot);
    this.headContacts = 0;
    this.spawnBodies();
    const { x, y, a, h } = s;
    const r = clamp(s.r, FEEL.reachMin, FEEL.reachMax);
    this.pot.setTransform(V2(x, y), a);
    this.pot.setLinearVelocity(V2(s.vx, s.vy));
    this.pot.setAngularVelocity(s.w);
    const ox = -Math.sin(a) * FEEL.shoulderY, oy = Math.cos(a) * FEEL.shoulderY;
    const sx = x + ox, sy = y + oy;
    const svx = s.vx - s.w * oy, svy = s.vy + s.w * ox;
    this.carrier.setTransform(V2(sx, sy), h);
    this.carrier.setLinearVelocity(V2(svx, svy));
    this.carrier.setAngularVelocity(s.hw);
    const c = Math.cos(h), n = Math.sin(h);
    this.hammer.setTransform(V2(sx + c * r, sy + n * r), h);
    this.hammer.setLinearVelocity(V2(svx + c * s.rv - s.hw * n * r, svy + n * s.rv + s.hw * c * r));
    this.hammer.setAngularVelocity(s.hw);
    this.cx = s.cx;
    this.cy = s.cy;
    this.pendX = this.pendY = 0;
    this.tick = s.tick;
    this.events.length = 0;
  }

  getState(): SimState {
    const p = this.pose();
    const v = this.pot.getLinearVelocity();
    return {
      ...p, vx: v.x, vy: v.y, w: this.pot.getAngularVelocity(),
      hw: this.carrier.getAngularVelocity(), rv: this.slider.getJointSpeed(),
      cx: this.cx, cy: this.cy, tick: this.tick,
    };
  }

  pose(): Pose {
    const p = this.pot.getPosition(), a = this.pot.getAngle(), head = this.hammer.getPosition();
    // Measured to the head itself. The joints stretch for a tick in a hard hit, and
    // their own readings would then put the head inside the wall it is resting on.
    const dx = head.x - p.x + Math.sin(a) * FEEL.shoulderY, dy = head.y - p.y - Math.cos(a) * FEEL.shoulderY;
    return { x: p.x, y: p.y, a, h: Math.atan2(dy, dx), r: Math.hypot(dx, dy) };
  }

  /** Cursor offset from the shoulder, in metres. */
  cursor(): Vec2 {
    return [this.cx, this.cy];
  }

  velocity(): Vec2 {
    const v = this.pot.getLinearVelocity();
    return [v.x, v.y];
  }

  headTouching(): boolean {
    return this.headContacts > 0;
  }

  /** Advances one tick. `dx`, `dy` are mouse travel this tick in world metres, y up. */
  step(dx: number, dy: number) {
    this.events.length = 0;
    this.moveCursor(dx, dy);
    this.driveArms();
    this.applyBodyForces();
    const { x, y } = this.hammer.getPosition(), angle = this.hammer.getAngle();
    // A heavy body on a light hammer needs this many velocity passes. With 30 or fewer the
    // hook bounces on the ledge and the climber creeps off it with a still mouse.
    this.world.step(DT, 60, 3);
    this.keepHeadOutside(x, y, angle);
    this.tick++;
    this.reportScrape();
  }

  /**
   * The arms are strong enough to push the head through an outline when it is pinned at
   * full swing, and a head inside a solid never comes out. If its centre crossed one this
   * tick, put it back where it was, moving with the body.
   */
  private keepHeadOutside(x: number, y: number, angle: number) {
    const now = this.hammer.getPosition();
    if (now.x === x && now.y === y) return;
    let crossed = false;
    this.world.rayCast(V2(x, y), V2(now.x, now.y), (f) => {
      if (f.getBody() !== this.ground) return -1;
      crossed = true;
      return 0;
    });
    if (!crossed) return;
    this.hammer.setTransform(V2(x, y), angle);
    this.hammer.setLinearVelocity(this.pot.getLinearVelocity());
  }

  private moveCursor(dx: number, dy: number) {
    this.pendX += dx;
    this.pendY += dy;
    const k = FEEL.cursorSmoothing;
    this.cx += this.pendX * k;
    this.cy += this.pendY * k;
    this.pendX *= 1 - k;
    this.pendY *= 1 - k;

    const h = this.carrier.getAngle(), r = this.slider.getJointTranslation();
    const ex = Math.cos(h) * r - this.cx, ey = Math.sin(h) * r - this.cy;
    const d = Math.hypot(ex, ey);
    if (d > FEEL.leashSlack && this.headContacts > 0) {
      const pull = ((d - FEEL.leashSlack) / d) * FEEL.leashRate * DT;
      this.cx += ex * pull;
      this.cy += ey * pull;
    }
    const len = Math.hypot(this.cx, this.cy);
    if (len > FEEL.reachMax) {
      this.cx *= FEEL.reachMax / len;
      this.cy *= FEEL.reachMax / len;
    }
  }

  private driveArms() {
    const h = this.carrier.getAngle(), r = this.slider.getJointTranslation();
    const len = Math.hypot(this.cx, this.cy);
    // Within a hair of the shoulder the direction means nothing, so hold the current angle.
    const err = len > 0.04 ? wrapAngle(Math.atan2(this.cy, this.cx) - h) : 0;
    const swing = chase(err, FEEL.swingGain, FEEL.swingCurve, FEEL.swingMax);
    this.swing.setAngularOffset(h + swing * DT);
    this.swing.setMaxTorque(FEEL.armForce * Math.max(r, 0.5));
    // Pull the head in while it swings past the far side, so it takes the short way round.
    const want = Math.max(FEEL.reachMin, len * Math.max(0.25, Math.cos(clamp(err, -1.4, 1.4))));
    this.slider.setMotorSpeed(chase(want - r, FEEL.thrustGain, FEEL.thrustCurve, FEEL.thrustMax));
  }

  private applyBodyForces() {
    const g = FEEL.gravity;
    for (const b of [this.pot, this.carrier, this.hammer]) {
      b.applyForceToCenter(V2(0, -g * b.getMass()), true);
    }
    const v = this.pot.getLinearVelocity();
    const drag = -FEEL.airDrag * Math.hypot(v.x, v.y) * FEEL.bodyMass;
    this.pot.applyForceToCenter(V2(v.x * drag, v.y * drag), true);

    const a = this.pot.getAngle(), w = this.pot.getAngularVelocity();
    const k = FEEL.uprightStiffness, c = FEEL.uprightDamping;
    const torque = -(k * (a + DT * w) + c * w) / (1 + (DT * (c + DT * k)) / FEEL.bodyInertia);
    this.pot.applyTorque(torque, true);
  }

  private static split(c: Contact): { part: Part; piece: Piece; flip: boolean } | null {
    const a = c.getFixtureA().getUserData() as Tag, b = c.getFixtureB().getUserData() as Tag;
    if (a.part && b.piece) return { part: a.part, piece: b.piece, flip: false };
    if (b.part && a.piece) return { part: b.part, piece: a.piece, flip: true };
    return null;
  }

  private preSolve(c: Contact) {
    const s = Sim.split(c);
    if (!s) return;
    let mu: number;
    if (s.part === 'head') {
      const v = this.hammer.getLinearVelocity();
      mu = Math.hypot(v.x, v.y) < FEEL.headGripSpeed ? FEEL.headStatic : FEEL.headSliding;
    } else mu = s.part === 'pot' ? FEEL.potFriction : FEEL.bodyFriction;
    c.setFriction(mu * SURFACE_FRICTION[s.piece.surface]);
  }

  private beginContact(c: Contact) {
    const s = Sim.split(c);
    if (!s) return;
    const m = c.getWorldManifold(null);
    if (!m || c.getManifold().pointCount === 0) return;
    const p = m.points[0]!, n = m.normal;
    const mover: Fixture = s.flip ? c.getFixtureB() : c.getFixtureA();
    const v = mover.getBody().getLinearVelocityFromWorldPoint(p);
    const speed = Math.abs(v.x * n.x + v.y * n.y);
    this.events.push({ type: 'hit', part: s.part, speed, x: p.x, y: p.y, surface: s.piece.surface, pieceId: s.piece.id });
    if (s.part === 'head' && s.piece.id === this.opts.bellId && speed > 1) this.events.push({ type: 'bell', speed });
  }

  private reportScrape() {
    this.headContacts = 0;
    for (let ce = this.hammer.getContactList(); ce; ce = ce.next!) {
      if (!ce.contact.isTouching()) continue;
      this.headContacts++;
      const s = Sim.split(ce.contact);
      const m = s && ce.contact.getWorldManifold(null);
      if (!s || !m || this.headContacts > 1 || this.opts.draft) continue;
      const v = this.hammer.getLinearVelocityFromWorldPoint(m.points[0]!);
      const speed = Math.abs(v.x * m.normal.y - v.y * m.normal.x);
      if (speed > 0.4) this.events.push({ type: 'scrape', speed, x: m.points[0]!.x, y: m.points[0]!.y, surface: s.piece.surface });
    }
  }
}
