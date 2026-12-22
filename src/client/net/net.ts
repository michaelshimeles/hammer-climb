import type { PlayerInfo } from '../../shared/protocol.ts';
import type { Pose } from '../../shared/types.ts';

export type NetStatus = 'solo' | 'connecting' | 'online' | 'reconnecting' | 'full';

/** Room connection. Losing it never affects the local climb. */
export class Net {
  status: NetStatus = 'solo';
  room = '';
  myId = '';
  readonly players = new Map<string, PlayerInfo>();
  onChange: () => void = () => {};

  static newRoomCode(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  }

  join(_room: string, _me: { key: string; name: string; color: number; best: number }) {}
  leave() {}
  /** Call every frame; it throttles itself. */
  sendPose(_p: Pose, _now: number) {}
  sendBest(_best: number, _finished: boolean) {}
  rename(_name: string, _color: number) {}
  /** Smoothed pose of a friend for drawing at time `now`, or null if there is nothing yet. */
  poseOf(_id: string, _now: number): Pose | null { return null; }
}
