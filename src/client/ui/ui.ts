import { GAME_TITLE } from '../../shared/config.ts';
import { heightOf } from '../../shared/level/index.ts';
import type { PlayerInfo } from '../../shared/protocol.ts';
import type { NetStatus } from '../net/net.ts';
import type { Save, Settings } from '../save.ts';
import { bell, lettering, pot } from './art.ts';
import { h, say } from './dom.ts';
import { markRunning, watchStart } from './fatal.ts';
import { metres, relockWait, roomCode, shareText, spell } from './format.ts';
import { FriendsPanel, copyText } from './friends.ts';
import { Hud, glaze } from './hud.ts';
import { SettingsPanel, nameField } from './settings.ts';

export { showFatal } from './fatal.ts';

// This file loads before the game builds its scene, so it can catch a failure there.
watchStart();

export interface HudData {
  height: number;
  best: number;
  time: number;
  /** Everyone in the room including this player, tallest first. Empty when solo. */
  climbers: { id: string; name: string; color: number; height: number; me: boolean; online: boolean; finished: boolean }[];
  net: NetStatus;
  room: string;
  /** Why the room ended by itself, if it did. */
  notice?: '' | 'replaced' | 'bad-room';
  /** False when the browser refuses to store the climb. */
  kept?: boolean;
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

type ScreenId = 'title' | 'invite' | 'pause' | 'settings' | 'friends' | 'confirm' | 'ending';
interface Screen { el: HTMLElement; first?: HTMLElement; open?: () => void; close?: () => void }

/** A garden label used as a button. The note is the handwritten part. */
function tag(name: string, act: () => void, o: { note?: string; look?: string; testid?: string } = {}) {
  const note = h('span', { class: 'tag-note' }, o.note), label = h('span', { class: 'tag-name' }, name);
  const el = h('button', { class: `tag ${o.look ?? ''}`, type: 'button', 'data-testid': o.testid, onclick: act }, label, note);
  return { el, label, note };
}

/** Title screen, pause menu, settings, room panel, HUD, subtitles, ending. */
export class UI {
  private readonly root: HTMLElement;
  private readonly actions: GameActions;
  private readonly state: UiState;
  private readonly hudView: Hud;
  private readonly friends: FriendsPanel;
  private readonly screens = new Map<ScreenId, Screen>();
  private readonly words = h('p', { class: 'subtitle' });
  private current: ScreenId | null = null;
  /** Where Back leads. */
  private home: 'title' | 'invite' | 'pause' = 'title';
  private releasedAt = -Infinity;
  private waiting = 0;
  private now: HudData | null = null;
  private readonly refresh: (() => void)[] = [];

  constructor(root: HTMLElement, actions: GameActions, state: UiState) {
    this.root = root;
    this.actions = actions;
    this.state = state;
    document.title = GAME_TITLE;
    document.querySelector('#boot')?.remove();

    const change = (patch: Partial<Settings>) => {
      // The game compares old and new settings, so hand it a fresh copy.
      const next = { ...state.settings, ...patch };
      actions.settings(next);
      Object.assign(state.settings, next);
    };
    this.hudView = new Hud(() => actions.pause());
    this.friends = new FriendsPanel(actions, state.settings, change, () => this.refresh.forEach((f) => f()));
    root.append(this.hudView.el, h('div', { class: 'low' }, this.hudView.prompt, this.words));

    // Saves with no time on them come from opening the page and leaving again.
    const save = state.save && state.save.time > 1 ? state.save : null;
    const invite = roomCode(state.invite);
    this.buildTitle(save);
    this.buildPause();
    this.buildSettings(change);
    this.buildFriends();
    this.buildConfirm();
    if (invite) this.buildInvite(invite, save, change);
    this.home = invite ? 'invite' : 'title';
    this.show(this.home, !!invite);

    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) this.releasedAt = performance.now(); });
    window.addEventListener('keydown', (e) => this.key(e));
  }

  // Screens

  private add(id: ScreenId, screen: Screen) {
    screen.el.dataset.screen = id;
    screen.el.classList.add('screen', `screen-${id}`);
    screen.el.hidden = true;
    this.screens.get(id)?.el.remove();
    this.screens.set(id, screen);
    this.root.append(screen.el);
  }

  private show(id: ScreenId | null, focus = true) {
    clearTimeout(this.waiting);
    this.waiting = 0;
    this.root.querySelector('.tag.waiting')?.classList.remove('waiting');
    const old = this.current && this.screens.get(this.current);
    if (old) { old.close?.(); old.el.hidden = true; }
    this.current = id;
    this.root.dataset.mode = id ?? 'play';
    const s = id && this.screens.get(id);
    if (!s) { (document.activeElement as HTMLElement | null)?.blur(); return; }
    this.refresh.forEach((f) => f());
    s.el.hidden = false;
    s.open?.();
    if (focus) s.first?.focus({ preventScroll: true });
  }

  private packet(id: ScreenId, title: string, look: string, body: Node[], foot: Node[], art?: Node) {
    return h('section', { role: 'dialog', 'aria-label': title },
      h('div', { class: `packet ${look}` },
        h('header', { class: 'band' }, h('h1', { id: `${id}-title` }, title), art),
        h('div', { class: 'inside' }, ...body),
        foot.length ? h('footer', {}, ...foot) : ''));
  }

  private back = () => this.show(this.home);

  /** Hands control to the climb, waiting first if the browser would refuse to hold the mouse. */
  private play(from?: { el: HTMLElement }) {
    if (this.waiting) return;
    const go = () => {
      this.waiting = 0;
      this.show(null);
      this.hudView.setPlaying(true);
      this.actions.play();
    };
    const wait = matchMedia('(pointer: coarse)').matches ? 0 : relockWait(performance.now(), this.releasedAt);
    if (wait < 30) return go();
    from?.el.classList.add('waiting');
    this.waiting = window.setTimeout(go, wait);
  }

  private startOver() {
    this.actions.restart();
    this.play();
  }

  private buildTitle(save: Save | null) {
    const go = save
      ? tag('Continue', () => this.play(go), { note: `${metres(heightOf(save.state.y))} up, ${spell(save.time)}`.replaceAll(' ', '\u00a0').replace(',\u00a0', ', '), look: 'glazed', testid: 'play' })
      : tag('Start climbing', () => this.play(go), { look: 'glazed', testid: 'play' });
    const fresh = save && tag('New climb', () => this.confirm('Start a new climb?', `You are ${metres(heightOf(save.state.y))} up after ${spell(save.time)}. A new climb begins at the bottom and this one is gone.`), { look: 'mustard', testid: 'new' });
    const friends = this.friendsTag();
    this.add('title', {
      first: go.el,
      el: h('section', { 'aria-label': GAME_TITLE },
        h('div', { class: 'column' }, lettering(GAME_TITLE),
          h('nav', { class: 'menu', 'aria-label': 'Main menu' }, go.el, fresh && fresh.el, friends, tag('Settings', () => this.show('settings'), { look: 'cobalt', testid: 'settings' }).el))),
    });
  }

  private friendsTag() {
    const t = tag('Climb with friends', () => {
      const fresh = this.friends.code === null;
      this.show('friends');
      // Making the room inside this same click is what lets the browser copy the link.
      if (fresh) this.friends.makeRoom();
    }, { look: 'brick', testid: 'friends' });
    this.refresh.push(() => say(t.note, this.friends.code === null ? 'copies a link' : this.friends.others ? `${this.friends.others} here` : 'room is open'));
    return t.el;
  }

  private buildInvite(code: string, save: Save | null, change: (p: Partial<Settings>) => void) {
    const name = nameField(this.state.settings.name, change);
    const join = tag('Join the climb', () => { name.send(); this.friends.joinRoom(code); this.play(join); }, { look: 'glazed', testid: 'play' });
    name.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') join.el.click(); });
    this.add('invite', {
      first: this.state.settings.name ? join.el : name.input,
      el: h('section', { 'aria-label': 'Join your friends' },
        h('div', { class: 'column' }, lettering(GAME_TITLE),
          h('div', { class: 'packet small' },
            h('header', { class: 'band' }, h('h2', {}, 'Join your friends'), h('span', { class: 'pots-row' }, pot(glaze(1)), pot(glaze(2)))),
            h('div', { class: 'inside' },
              h('p', {}, save ? `You carry on from ${metres(heightOf(save.state.y))}, on the same mountain as them.` : 'Same mountain, same time. Nobody can knock you off it.'),
              name.el, join.el)))),
    });
  }

  private buildPause() {
    const title = h('h1', {}), sub = h('p', { class: 'pause-sub' }), lost = h('p', { class: 'pause-sub' }, 'This browser will not store your climb. If you close the page, it is gone.');
    const go = tag('Resume', () => this.play(go), { look: 'glazed', testid: 'resume' });
    const again = tag('Restart from the bottom', () => this.confirm('Back to the bottom?', `You are ${metres(this.now?.height ?? 0)} up. All of it goes, and there is no way to get it back.`), { look: 'mustard', testid: 'restart' });
    this.add('pause', {
      first: go.el,
      open: () => {
        lost.hidden = this.now?.kept !== false;
        say(title, `Resting at ${metres(this.now?.height ?? 0)}`);
        say(sub, `Best ${metres(this.now?.best ?? 0)}, ${spell(this.now?.time ?? 0)} so far`);
      },
      el: h('section', { 'aria-label': 'Paused' },
        h('div', { class: 'column' }, h('div', { class: 'pause-head' }, title, sub, lost),
          h('nav', { class: 'menu', 'aria-label': 'Pause menu' }, go.el, tag('Settings', () => this.show('settings'), { look: 'cobalt', testid: 'settings' }).el, this.friendsTag(), again.el),
          h('p', { class: 'reminder' }, h('span', { class: 'for-mouse' }, 'Move the mouse to swing the hammer. Esc to rest.'), h('span', { class: 'for-touch' }, 'Drag anywhere to swing the hammer.')))),
    });
  }

  private buildSettings(change: (p: Partial<Settings>) => void) {
    const panel = new SettingsPanel(this.state.settings, change);
    const done = tag('Done', this.back, { look: 'glazed', testid: 'back' });
    this.add('settings', { first: done.el, open: () => panel.open(this.state.settings), close: () => panel.close(), el: this.packet('settings', 'Settings', 'wide cobalt', [panel.el], [done.el], pot('#d9a02b')) });
  }

  private buildFriends() {
    const back = tag('Back', this.back, { testid: 'back' });
    const go = tag('Start climbing', () => this.play(go), { look: 'glazed', testid: 'friends-play' });
    this.add('friends', {
      first: go.el,
      open: () => { this.friends.open(this.state.settings); say(go.label, this.home === 'pause' ? 'Resume' : 'Start climbing'); },
      el: this.packet('friends', 'Climb with friends', 'brick', [this.friends.el], [this.friends.leave, back.el, go.el], h('span', { class: 'pots-row' }, pot(glaze(0)), pot(glaze(2)), pot(glaze(6)))),
    });
  }

  private readonly ask = { title: h('h1', {}), text: h('p', { class: 'lead', id: 'ask' }) };
  private buildConfirm() {
    const keep = tag('Keep my climb', this.back, { look: 'glazed', testid: 'keep' });
    const go = tag('Start again', () => this.startOver(), { look: 'mustard', testid: 'confirm' });
    this.add('confirm', {
      first: keep.el,
      el: h('section', { role: 'alertdialog', 'aria-label': 'Are you sure?', 'aria-describedby': 'ask' },
        h('div', { class: 'packet small mustard' }, h('header', { class: 'band' }, this.ask.title), h('div', { class: 'inside' }, this.ask.text, keep.el, go.el))),
    });
  }

  private confirm(title: string, text: string) {
    say(this.ask.title, title);
    say(this.ask.text, text);
    this.show('confirm');
  }

  private key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (this.current === 'settings' || this.current === 'friends' || this.current === 'confirm') this.back();
      // With the mouse held, the browser handles Escape itself and the game pauses from that.
      else if (!this.current && !document.pointerLockElement) this.actions.pause();
      return;
    }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const menu = step && (document.activeElement as HTMLElement | null)?.closest('.menu');
    if (!menu) return;
    const all = [...menu.querySelectorAll('button')];
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]!.focus();
    e.preventDefault();
  }

  // What the game calls

  hud(d: HudData) {
    if (!this.now) markRunning();
    this.now = d;
    this.hudView.update(d);
    this.friends.update(d, this.current === 'friends');
  }

  /** Announces a stretch the first time the player reaches it. */
  announce(title: string) { this.hudView.announce(title); }

  subtitle(text: string) {
    this.words.replaceChildren(text ? h('span', {}, h('mark', {}, text)) : '');
  }

  /** The pointer was released or the tab lost focus. */
  paused(isPaused: boolean) {
    this.hudView.setPlaying(!isPaused);
    if (isPaused) this.home = 'pause';
    this.show(isPaused ? 'pause' : null);
  }

  players(list: PlayerInfo[], _status: NetStatus) {
    for (const p of list) this.friends.best(p.id, p.best);
  }

  ending(d: { time: number; fallen: number; biggestFall: number; wins: number }) {
    this.hudView.setPlaying(false);
    const text = shareText(GAME_TITLE, d, location.origin + location.pathname);
    const box = h('textarea', { class: 'write', readonly: true, rows: 4, 'aria-label': 'Words to share' }, text);
    box.addEventListener('focus', () => box.select());
    const copy = h('button', { class: 'chip strong', type: 'button', 'data-testid': 'copy-share' }, 'Copy');
    copy.addEventListener('click', () => void copyText(text, box).then((ok) => { say(copy, ok ? 'Copied' : 'Press Ctrl+C'); if (!ok) box.select(); }));
    const again = tag('Climb again', () => this.startOver(), { look: 'glazed', testid: 'again' });
    const row = (k: string, v: string) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
    this.add('ending', {
      first: again.el,
      el: h('section', { 'aria-label': 'You reached the top' },
        h('div', { class: 'column' },
          h('div', { class: 'packet prize' },
            h('header', { class: 'band' }, h('h1', {}, 'You rang the bell'), bell()),
            h('div', { class: 'inside' },
              h('p', { class: 'lead' }, d.wins > 1 ? `That makes ${d.wins}. You knew how far down it goes and you came back anyway.` : 'The pot gave way in the end. You never did. Go and stretch your legs.'),
              h('dl', {}, row('Time', spell(d.time)), row('Fell in total', metres(d.fallen)), row('Biggest fall', metres(d.biggestFall)), row('Times at the top', String(d.wins))),
              h('div', { class: 'share' }, box, copy), again.el)))),
    });
    this.show('ending');
  }

  get element() { return this.root; }
}
