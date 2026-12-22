export type Vec2 = readonly [number, number];

/** Physical surface. Friction multiplies the friction of whatever touches it. */
export type SurfaceId = 'stone' | 'wood' | 'metal' | 'glass' | 'ice' | 'fabric' | 'brick';

/**
 * One solid object. `pts` is the exact collision outline in world metres, as a
 * simple closed polygon wound counter-clockwise. The renderer must keep the
 * object's silhouette at z = 0 on this outline so what you see is what you hit.
 */
export interface Piece {
  /** Unique across the level. */
  id: string;
  pts: Vec2[];
  surface: SurfaceId;
  /** Picks the mesh builder and material, e.g. 'rock', 'plank', 'pipe'. */
  look: string;
  /** Front-to-back thickness in metres. */
  depth?: number;
  /** Stable seed for visual variation. */
  seed?: number;
  /** Extra data for the mesh builder. */
  opts?: Record<string, number | string | boolean>;
}

/** Scenery with no collision. */
export interface Decor {
  look: string;
  x: number;
  y: number;
  z?: number;
  scale?: number;
  rot?: number;
  seed?: number;
  opts?: Record<string, number | string | boolean>;
}

/** Places the pot passes through, in order, as pot-centre positions. Used by the climbing bot. */
export interface Waypoint {
  x: number;
  y: number;
  /** How close counts as reached. Default 0.6. */
  r?: number;
  /** True where the pot can sit still. */
  rest?: boolean;
}

export interface Section {
  id: string;
  /** Shown when the player first arrives. */
  name: string;
  /** Pot-centre height where this stretch begins. */
  fromY: number;
  pieces: Piece[];
  decor: Decor[];
  route: Waypoint[];
}

export interface Level {
  sections: Section[];
  pieces: Piece[];
  decor: Decor[];
  route: Waypoint[];
  /** Pot-centre spawn position. */
  spawn: Vec2;
  /** Striking this piece with the hammer ends the game. */
  bellId: string;
  /** Pot-centre height that displays as 0 m. */
  baseY: number;
  /** Pot-centre height of the summit rest spot. */
  summitY: number;
}

/** Everything needed to draw a climber. Also what goes over the network. */
export interface Pose {
  x: number;
  y: number;
  /** Pot tilt, radians, counter-clockwise. */
  a: number;
  /** World angle of the hammer handle from the shoulder, radians. */
  h: number;
  /** Distance from the shoulder to the hammer head centre, metres. */
  r: number;
}

/** Full physics state. Saved to disk on leave and restored on load. */
export interface SimState extends Pose {
  vx: number;
  vy: number;
  w: number;
  /** Hammer swing speed (rad/s) and thrust speed (m/s). */
  hw: number;
  rv: number;
  /** Cursor offset from the shoulder, metres. */
  cx: number;
  cy: number;
  tick: number;
}

export type SimEvent =
  /** Head or pot struck something. `speed` is the closing speed in m/s. */
  | { type: 'hit'; part: 'head' | 'pot' | 'body'; speed: number; x: number; y: number; surface: SurfaceId; pieceId: string }
  /** Head is dragging along a surface. */
  | { type: 'scrape'; speed: number; x: number; y: number; surface: SurfaceId }
  | { type: 'bell'; speed: number };
