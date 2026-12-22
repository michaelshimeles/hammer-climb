import type { PlayerInfo } from '../../shared/protocol.ts';
import type { NetStatus } from '../net/net.ts';
import type { Save, Settings } from '../save.ts';

export interface HudData {
  height: number;
  best: number;
  time: number;
  /** Everyone in the room including this player, tallest first. Empty when solo. */
  climbers: { id: string; name: string; color: number; height: number; me: boolean; online: boolean; finished: boolean }[];
  net: NetStatus;
  room: string;
}

/** What the menus can ask the game to do. */
export interface GameActions {
  /** Starts or resumes play. Called from a click, so it may lock the pointer and start sound. */
  play(): void;
  /** Throws away the current climb and starts from the bottom. */
  restart(): void;
  pause(): void;
  /** Makes a room, joins it, and returns the link to share. */
  createRoom(): string;
  joinRoom(code: string): void;
  leaveRoom(): void;
  /** Saves settings and applies them at once. */
  settings(s: Settings): void;
}

export interface UiState {
  save: Save | null;
  settings: Settings;
  /** Room code from the link, if the page was opened from one. */
  invite: string | null;
}

/** Title screen, pause menu, settings, room panel, HUD, subtitles, ending. */
export class UI {
  private readonly root: HTMLElement;
  constructor(root: HTMLElement, actions: GameActions, _state: UiState) {
    this.root = root;
    const b = document.createElement('button');
    b.textContent = 'Play';
    b.dataset.testid = 'play';
    b.onclick = () => { b.hidden = true; actions.play(); };
    root.append(b);
  }
  hud(_d: HudData) {}
  /** Announces a stretch the first time the player reaches it. */
  announce(_title: string) {}
  subtitle(_text: string) {}
  /** The pointer was released or the tab lost focus. */
  paused(_isPaused: boolean) {}
  players(_list: PlayerInfo[], _status: NetStatus) {}
  ending(_d: { time: number; fallen: number; biggestFall: number; wins: number }) {}
  get element() { return this.root; }
}
