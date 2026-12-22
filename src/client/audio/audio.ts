import type { SimEvent, SurfaceId } from '../../shared/types.ts';
import type { Settings } from '../save.ts';

/** What the narrator and music need to know each frame. */
export interface Moment {
  height: number;
  best: number;
  /** Metres below the last resting height; positive while falling and after a fall. */
  dropped: number;
  airborne: boolean;
  speed: number;
  sectionId: string;
  time: number;
  /** True while the pot is still and safe. */
  resting: boolean;
}

export type Story =
  | { type: 'start'; returning: boolean }
  | { type: 'section'; id: string; first: boolean }
  /** Fired once the body settles after losing `metres`. */
  | { type: 'fall'; metres: number; height: number; toStart: boolean }
  | { type: 'idle'; seconds: number }
  | { type: 'finish'; time: number };

/** All sound: effects, music, wind, and the narrator with subtitles. */
export class GameAudio {
  /** Shows a subtitle. An empty string clears it. */
  onSubtitle: (text: string) => void = () => {};

  /** Call from a click; browsers block sound before one. */
  async unlock(): Promise<void> {}
  apply(_s: Settings) {}
  sim(_e: SimEvent) {}
  update(_dt: number, _m: Moment, _surface?: SurfaceId) {}
  story(_s: Story) {}
  pause(_paused: boolean) {}
}
