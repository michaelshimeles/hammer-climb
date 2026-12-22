import { randomInt } from 'node:crypto';
import { MAX_PLAYERS, type PlayerInfo, type ServerMessage, type WirePose } from '../src/shared/protocol.ts';

/** One connected player's socket, as the rooms see it. */
export interface Link {
  /** `droppable` messages may be skipped when the player's connection is slow. */
  send(text: string, droppable?: boolean): void;
  close(code: number, reason: string): void;
}

/** Close code sent to a tab whose seat was taken by a newer tab with the same key. */
export const CLOSE_REPLACED = 4001;
/** Poses kept per player between flushes, so a burst after a stall still plays back. */
const MAX_QUEUE = 6;
/** Departed players a room remembers, so coming back restores id and best. */
const MAX_REMEMBERED = 50;

export interface RoomOptions {
  /** How long a dropped player stays listed as offline. */
  graceMs: number;
  /** How long a room with nobody connected is kept. */
  roomIdleMs: number;
  maxRooms: number;
}

export interface Seat {
  /** Private. Must never be put in a message or a log. */
  readonly key: string;
  readonly room: Room;
  info: PlayerInfo;
  link: Link | null;
  /** False once the player left or the grace period ran out. The seat is then free but remembered. */
  listed: boolean;
  offlineAt: number;
  /** Poses waiting for the next flush, already encoded. */
  queue: string[];
  last: string;
}

export interface Room {
  readonly code: string;
  readonly seats: Map<string, Seat>;
  /** When the last connection went away, or 0 while anyone is connected. */
  emptyAt: number;
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const newId = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const encode = (m: ServerMessage) => JSON.stringify(m);

export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly dirty = new Set<Room>();
  private readonly opts: RoomOptions;

  constructor(opts: RoomOptions) {
    this.opts = opts;
  }

  /** Seats the player and tells everyone. Returns null if there is no space. */
  join(link: Link, m: { room: string; key: string; name: string; color: number; best: number }, now: number): Seat | null {
    const room = this.rooms.get(m.room) ?? this.create(m.room, now);
    if (!room) return null;
    let seat = room.seats.get(m.key);
    const listed = this.listed(room);
    if (!seat?.listed && listed.length >= MAX_PLAYERS) return null;
    const name = m.name || seat?.info.name || this.fallbackName(listed);
    if (!seat) {
      let id = newId();
      while ([...room.seats.values()].some((s) => s.info.id === id)) id = newId();
      seat = { key: m.key, room, info: { id, name, color: m.color, best: m.best, finished: false, online: true }, link, listed: true, offlineAt: 0, queue: [], last: '' };
      room.seats.set(m.key, seat);
    }
    const old = seat.link;
    Object.assign(seat, { link, listed: true, queue: [] });
    Object.assign(seat.info, { name, color: m.color, best: Math.max(seat.info.best, m.best), online: true });
    room.emptyAt = 0;
    if (old && old !== link) old.close(CLOSE_REPLACED, 'replaced');
    link.send(encode({ t: 'joined', id: seat.info.id, room: room.code, players: this.listed(room).map((s) => s.info) }));
    const poses = this.listed(room).filter((s) => s !== seat && s.last).map((s) => s.last);
    if (poses.length) link.send(posesMessage(poses));
    this.tell(seat);
    return seat;
  }

  /** `onPurpose` frees the seat at once. Otherwise the player shows as offline for the grace period. */
  leave(seat: Seat, link: Link, onPurpose: boolean, now: number) {
    if (seat.link !== link) return; // a newer tab owns this seat
    const { room, info } = seat;
    seat.link = null;
    seat.queue = [];
    seat.offlineAt = now;
    info.online = false;
    if (![...room.seats.values()].some((s) => s.link)) room.emptyAt = now;
    if (onPurpose) this.unlist(seat);
    else this.tell(seat);
  }

  pose(seat: Seat, ms: number, p: WirePose) {
    seat.last = JSON.stringify([seat.info.id, ms, p]);
    if (seat.queue.push(seat.last) > MAX_QUEUE) seat.queue.shift();
    this.dirty.add(seat.room);
  }

  /** Best and finished only ever go up, so restarting a climb does not erase what friends saw. */
  best(seat: Seat, best: number, finished: boolean) {
    const i = seat.info;
    if (best <= i.best && (i.finished || !finished)) return;
    i.best = Math.max(i.best, best);
    i.finished ||= finished;
    this.tell(seat, true);
  }

  rename(seat: Seat, name: string, color: number) {
    const i = seat.info, next = name || this.fallbackName(this.listed(seat.room).filter((s) => s !== seat));
    if (next === i.name && color === i.color) return;
    i.name = next;
    i.color = color;
    this.tell(seat, true);
  }

  /** Sends each player the poses that arrived from the others since the last flush. */
  flush() {
    for (const room of this.dirty) {
      const moved = [...room.seats.values()].filter((s) => s.queue.length);
      for (const to of room.seats.values()) {
        if (!to.link) continue;
        const list = moved.flatMap((s) => (s === to ? [] : s.queue));
        if (list.length) to.link.send(posesMessage(list), true);
      }
      for (const s of moved) s.queue = [];
    }
    this.dirty.clear();
  }

  /** Drops players whose grace period ran out and rooms nobody came back to. */
  sweep(now: number) {
    for (const room of this.rooms.values()) {
      for (const s of room.seats.values()) if (s.listed && !s.link && now - s.offlineAt >= this.opts.graceMs) this.unlist(s);
      if (room.emptyAt && now - room.emptyAt >= this.opts.roomIdleMs) this.rooms.delete(room.code);
    }
  }

  counts() {
    let players = 0;
    for (const r of this.rooms.values()) for (const s of r.seats.values()) if (s.link) players++;
    return { rooms: this.rooms.size, players };
  }

  private create(code: string, now: number): Room | null {
    if (this.rooms.size >= this.opts.maxRooms) {
      let oldest: Room | null = null;
      for (const r of this.rooms.values()) if (r.emptyAt && (!oldest || r.emptyAt < oldest.emptyAt)) oldest = r;
      if (!oldest) return null;
      this.rooms.delete(oldest.code);
    }
    const room: Room = { code, seats: new Map(), emptyAt: now };
    this.rooms.set(code, room);
    return room;
  }

  private listed(room: Room) {
    return [...room.seats.values()].filter((s) => s.listed);
  }

  private fallbackName(others: Seat[]) {
    const taken = new Set(others.map((s) => s.info.name));
    let n = 1;
    while (taken.has(`Climber ${n}`)) n++;
    return `Climber ${n}`;
  }

  private tell(about: Seat, includeSelf = false) {
    const text = encode({ t: 'player', player: about.info });
    for (const s of about.room.seats.values()) if (includeSelf || s !== about) s.link?.send(text);
  }

  private unlist(seat: Seat) {
    const { room } = seat;
    seat.listed = false;
    seat.last = '';
    const text = encode({ t: 'left', id: seat.info.id });
    for (const s of room.seats.values()) s.link?.send(text);
    // Re-insert so the map stays ordered by who left first, then forget the oldest.
    room.seats.delete(seat.key);
    room.seats.set(seat.key, seat);
    const gone = [...room.seats.values()].filter((s) => !s.listed);
    if (gone.length > MAX_REMEMBERED) room.seats.delete(gone[0]!.key);
  }
}

const posesMessage = (list: string[]) => `{"t":"poses","list":[${list.join(',')}]}`;
