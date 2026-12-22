import { GAME_TITLE } from '../../shared/config.ts';
import { MAX_PLAYERS } from '../../shared/protocol.ts';
import type { NetStatus } from '../net/net.ts';
import type { Settings } from '../save.ts';
import { bell, pot } from './art.ts';
import { h, say } from './dom.ts';
import { metres, roomLink, roomWords } from './format.ts';
import { glaze, shownName } from './hud.ts';
import { nameField, type Change } from './settings.ts';
import type { GameActions, HudData } from './ui.ts';

/** Copies text with whichever method the browser allows. Resolves false if it allows none. */
export async function copyText(text: string, field?: HTMLInputElement | HTMLTextAreaElement): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* blocked, or not a secure page */ }
  if (!field) return false;
  field.focus({ preventScroll: true });
  field.select();
  try { return document.execCommand('copy'); } catch { return false; }
}

const copyKeys = () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? 'Cmd+C' : 'Ctrl+C');

/** Room, link and who is here. Opened from the title and from pause. */
export class FriendsPanel {
  readonly el: HTMLElement;
  /** Null when climbing alone. */
  code: string | null = null;
  /** Players here besides this one. */
  others = 0;
  private readonly actions: GameActions;
  private readonly title = h('h2', {});
  private readonly detail = h('p', {});
  private readonly status = h('div', { class: 'room-state', role: 'status' }, this.title, this.detail);
  private readonly link = h('input', { class: 'write link', type: 'text', readonly: true, id: 'room-link', 'data-testid': 'room-link' });
  private readonly copied = h('p', { class: 'copied', role: 'status' });
  private readonly linkBox: HTMLElement;
  private readonly list = h('ul', { class: 'here' });
  private readonly make: HTMLButtonElement;
  /** Sits with the panel's other buttons, outside the part that scrolls. */
  readonly leave: HTMLButtonElement;
  private readonly name: ReturnType<typeof nameField>;
  private bestOf = new Map<string, number>();
  private net: NetStatus = 'solo';
  /** True once the connection has started, so a later "solo" means the room ended by itself. */
  private begun = false;
  private ended = '';
  private lastGood = performance.now();
  private drawn = '';
  private readonly onChange: () => void;

  constructor(actions: GameActions, settings: Settings, change: Change, onChange: () => void) {
    this.actions = actions;
    this.onChange = onChange;
    this.link.addEventListener('focus', () => this.link.select());
    const share = h('button', { class: 'chip', type: 'button', 'data-testid': 'share', onclick: () => { void navigator.share({ title: GAME_TITLE, text: 'Come and climb with me.', url: this.link.value }).catch(() => {}); } }, 'Share');
    share.hidden = typeof navigator.share !== 'function';
    this.linkBox = h('div', { class: 'field link-box' },
      h('label', { for: 'room-link' }, 'Send this link to your friends'),
      h('div', { class: 'link-row' }, this.link, h('button', { class: 'chip strong', type: 'button', 'data-testid': 'copy', onclick: () => void this.copy() }, 'Copy'), share),
      this.copied);
    this.make = h('button', { class: 'chip strong wide', type: 'button', 'data-testid': 'make-room', onclick: () => this.makeRoom() }, 'Make a room and copy the link');
    this.leave = h('button', { class: 'chip', type: 'button', 'data-testid': 'leave', onclick: () => this.leaveRoom() }, 'Leave room');
    this.name = nameField(settings.name, change, 'Your name');
    this.el = h('div', { class: 'friends' }, this.status, this.make, this.linkBox, this.list, this.name.el);
    this.draw();
  }

  open(settings: Settings) {
    this.name.input.value = settings.name;
    this.drawn = '';
  }

  makeRoom() {
    const link = this.actions.createRoom();
    this.enter(new URL(link).searchParams.get('room') ?? '', link);
    void this.copy();
  }

  joinRoom(code: string) {
    this.actions.joinRoom(code);
    this.enter(code, roomLink(location.origin, location.pathname, code));
  }

  leaveRoom() {
    this.actions.leaveRoom();
    this.ended = '';
    this.drop();
    this.make.focus({ preventScroll: true });
  }

  private drop() {
    this.code = null;
    this.begun = false;
    this.others = 0;
    this.bestOf.clear();
    this.draw();
    this.onChange();
  }

  private enter(code: string, link: string) {
    this.code = code;
    this.begun = false;
    this.ended = '';
    this.link.value = link;
    this.lastGood = performance.now();
    say(this.copied, '');
    this.draw();
    this.onChange();
  }

  private async copy() {
    say(this.copied, '');
    const ok = await copyText(this.link.value, this.link);
    say(this.copied, ok ? 'Copied. Paste it to your friends.' : `Your browser would not copy it. The link is selected, so press ${copyKeys()}.`);
    this.copied.classList.toggle('bad', !ok);
    if (!ok) { this.link.focus({ preventScroll: true }); this.link.select(); }
  }

  best(id: string, m: number) { this.bestOf.set(id, m); }

  /** Called every frame while open, and cheaply otherwise. */
  update(d: HudData, open: boolean) {
    this.net = d.net;
    if (this.code && d.net !== 'solo') this.begun = true;
    else if (this.code && this.begun) { this.ended = d.notice ?? ''; this.drop(); }
    if (d.net === 'online' || !this.code) this.lastGood = performance.now();
    let others = 0;
    for (const c of d.climbers) if (!c.me && c.online) others++;
    if (others !== this.others) { this.others = others; this.onChange(); }
    if (open) this.draw(d.climbers);
  }

  private draw(climbers: HudData['climbers'] = []) {
    const inRoom = this.code !== null, status = inRoom && this.net === 'solo' ? 'connecting' : inRoom ? this.net : 'solo';
    const w = roomWords({ status, onLine: navigator.onLine, friends: this.others, waited: (performance.now() - this.lastGood) / 1000, ended: this.ended });
    say(this.title, w.title);
    say(this.detail, w.detail);
    if (this.status.dataset.tone !== w.tone) this.status.dataset.tone = w.tone;
    this.make.hidden = inRoom && status !== 'full';
    this.linkBox.hidden = !inRoom || status === 'full';
    this.leave.hidden = !inRoom;
    const sign = climbers.map((c) => `${c.id}|${c.name}|${c.color}|${c.online}|${c.finished}|${metres(c.height)}`).join();
    if (sign === this.drawn) return;
    this.drawn = sign;
    this.list.hidden = !inRoom || climbers.length < 2;
    this.list.setAttribute('aria-label', `In this room, ${climbers.length} of ${MAX_PLAYERS}`);
    this.list.replaceChildren(...climbers.map((c) => h('li', { class: c.online || c.me ? '' : 'away' }, pot(glaze(c.color)),
      h('span', { class: 'who' }, c.me ? `${shownName(c.name)} (you)` : shownName(c.name)),
      c.finished && bell(),
      h('span', { class: 'at' }, c.online || c.me ? metres(c.height) : `away, best ${metres(this.bestOf.get(c.id) ?? 0)}`))));
  }
}
