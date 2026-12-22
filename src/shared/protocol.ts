import type { Pose } from './types.ts';

export const MAX_PLAYERS = 12;
/** How often each client sends its pose. */
export const SEND_HZ = 20;

export interface PlayerInfo {
  /** Short public id, unique in the room for the life of the player's session. */
  id: string;
  name: string;
  /** Index into the pot glaze palette. */
  color: number;
  /** Best height this player has reported, metres above the start. */
  best: number;
  finished: boolean;
  online: boolean;
}

/** Pose packed for the wire: [x, y, a, h, r] rounded to 3 decimals. */
export type WirePose = [number, number, number, number, number];
export const packPose = (p: Pose): WirePose => [p.x, p.y, p.a, p.h, p.r].map((v) => Math.round(v * 1000) / 1000) as WirePose;
export const unpackPose = (w: WirePose): Pose => ({ x: w[0], y: w[1], a: w[2], h: w[3], r: w[4] });

export type ClientMessage =
  /** `key` is a private random token kept by the browser, so a rejoin gets its old seat back. */
  | { t: 'join'; room: string; key: string; name: string; color: number; best: number }
  /** `ms` is the sender's own clock, used for smooth playback. */
  | { t: 'pose'; ms: number; p: WirePose }
  | { t: 'best'; best: number; finished: boolean }
  | { t: 'rename'; name: string; color: number }
  | { t: 'ping'; ms: number };

export type ServerMessage =
  | { t: 'joined'; id: string; room: string; players: PlayerInfo[] }
  | { t: 'player'; player: PlayerInfo }
  | { t: 'left'; id: string }
  | { t: 'poses'; list: [id: string, ms: number, p: WirePose][] }
  | { t: 'pong'; ms: number }
  | { t: 'error'; code: 'full' | 'bad-room' | 'bad-message'; message: string };
