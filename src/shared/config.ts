/** Display name. Change it here and it changes everywhere. */
export const GAME_TITLE = 'Hammer Climb';

/** Physics runs at a fixed rate on every machine. Rendering interpolates. */
export const TICK_HZ = 120;
export const DT = 1 / TICK_HZ;

/**
 * Feel constants. Lengths are metres: the figure in the pot is about 1.6 m tall
 * and the camera shows about 7 m of mountain. Changing anything here changes
 * the recorded climb, so rerun `npm run climb` afterwards.
 */
export const FEEL = {
  gravity: 16,
  /** Quadratic air drag. Sets terminal fall speed to sqrt(gravity / drag), about 28 m/s. */
  airDrag: 0.02,

  bodyMass: 10,
  bodyInertia: 1.5,
  hammerMass: 0.7,
  hammerInertia: 0.05,
  carrierMass: 0.3,
  carrierInertia: 0.05,

  /** Shoulder pivot above the pot's centre. */
  shoulderY: 0.6,
  reachMin: 0.32,
  reachMax: 1.87,

  /** Hammer head half size: `along` the handle, and `across` it. Only the head collides. */
  headAlong: 0.085,
  headAcross: 0.19,

  /**
   * Arm motors: speed = gain * error + curve * error². Gentle close to the cursor so
   * a planted hammer lifts smoothly, stiff far from it so a flick still throws.
   */
  swingGain: 9,
  swingCurve: 80,
  swingMax: 14,
  thrustGain: 10,
  thrustCurve: 45,
  thrustMax: 14,
  /** Strongest force the arms can put on the head, in newtons. Body weight is about 176. */
  armForce: 560,

  /** The body resists tipping like a sprung doll. */
  uprightStiffness: 900,
  uprightDamping: 60,

  /** Fraction of pending mouse travel applied per tick. Gives the arms a little lag. */
  cursorSmoothing: 0.4,
  /** When the head is jammed, the cursor drifts back toward it past this distance. */
  leashSlack: 0.55,
  leashRate: 3.5,

  /** Friction. The head grips when it is planted and slides once it is moving. */
  headStatic: 1.35,
  headSliding: 0.55,
  headGripSpeed: 0.9,
  potFriction: 0.5,
  bodyFriction: 0.12,
} as const;

/** World metres the cursor moves per CSS pixel of mouse travel at sensitivity 1. */
export const METRES_PER_PIXEL = 1 / 150;
