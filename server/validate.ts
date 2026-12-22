import { isIPv6 } from 'node:net';
import { packPose, unpackPose, type ClientMessage, type WirePose } from '../src/shared/protocol.ts';

/** Anything longer than this is not from our client. */
export const MAX_MESSAGE_BYTES = 1024;
export const NAME_LENGTH = 16;

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Far wider than the mountain, so level edits never trip it. Limits for x, y, a, h, r. */
const POSE_RANGE = [[-500, 500], [-100, 300], [-100, 100], [-3.2, 3.2], [0, 3]] as const;

const cleanPose = (p: unknown): WirePose | null =>
  Array.isArray(p) && p.length === 5 && POSE_RANGE.every(([lo, hi], i) => num(p[i], lo, hi)) ? packPose(unpackPose(p as WirePose)) : null;

export const isRoomCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{4,12}$/.test(v);

/** Strips control, invisible and direction-changing characters. Returns '' if nothing readable is left. */
export function cleanName(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.toWellFormed().normalize('NFC').replace(/\s+/gu, ' ').replace(/(?!\u200d)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim();
  const cut = Array.from(s).slice(0, NAME_LENGTH).join('').trim();
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(cut) ? cut : '';
}

const cleanColor = (v: unknown) => (Number.isInteger(v) && num(v, 0, 31) ? v : 0);
const cleanBest = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(clamp(v, 0, 200) * 100) / 100 : null);

export type Parsed = { ok: ClientMessage } | { bad: 'bad-room' | 'bad-message' };
const BAD: Parsed = { bad: 'bad-message' };

/** Turns raw text into a message built only from checked fields. */
export function parseMessage(text: string): Parsed {
  let m: Record<string, unknown>;
  try { m = JSON.parse(text) as Record<string, unknown>; } catch { return BAD; }
  if (typeof m !== 'object' || m === null) return BAD;
  switch (m.t) {
    case 'pose': {
      const p = cleanPose(m.p);
      return p && num(m.ms, 0, 1e13) ? { ok: { t: 'pose', ms: Math.round(m.ms * 10) / 10, p } } : BAD;
    }
    case 'join': {
      if (!isRoomCode(m.room)) return { bad: 'bad-room' };
      const best = cleanBest(m.best);
      if (typeof m.key !== 'string' || !/^[\x21-\x7e]{8,100}$/.test(m.key) || best === null) return BAD;
      return { ok: { t: 'join', room: m.room, key: m.key, name: cleanName(m.name), color: cleanColor(m.color), best } };
    }
    case 'best': {
      const best = cleanBest(m.best);
      return best !== null && typeof m.finished === 'boolean' ? { ok: { t: 'best', best, finished: m.finished } } : BAD;
    }
    case 'rename':
      return { ok: { t: 'rename', name: cleanName(m.name), color: cleanColor(m.color) } };
    case 'ping':
      return num(m.ms, 0, 1e13) ? { ok: { t: 'ping', ms: m.ms } } : BAD;
    default:
      return BAD;
  }
}

/** Token bucket. `take` returns false once the sender is over its rate. */
export class Bucket {
  private left: number;
  private at = 0;
  private readonly size: number;
  private readonly perSecond: number;
  constructor(size: number, perSecond: number) {
    this.left = this.size = size;
    this.perSecond = perSecond;
  }
  take(now: number): boolean {
    this.left = Math.min(this.size, this.left + ((now - (this.at || now)) / 1000) * this.perSecond);
    this.at = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}

const PRIVATE = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd]|fe[89ab])/i;
const plainIp = (ip = '') => ip.trim().replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');

/**
 * Address used for the connection cap. X-Forwarded-For counts only when the
 * direct peer is on a private network, which is what a reverse proxy looks like.
 * `hops` is how many proxies sit in front. IPv6 is grouped by /64, one household.
 */
export function clientIp(remote: string | undefined, forwarded: string | undefined, hops = 1): string {
  let ip = plainIp(remote);
  if (forwarded && PRIVATE.test(ip)) {
    const chain = forwarded.split(',').map(plainIp).filter(Boolean);
    ip = chain.at(-hops) ?? chain[0] ?? ip;
  }
  if (!isIPv6(ip)) return ip;
  const [left = '', right] = ip.split('::');
  const a = left ? left.split(':') : [], b = right ? right.split(':') : [];
  return `${[...a, ...Array<string>(right === undefined ? 0 : Math.max(0, 8 - a.length - b.length)).fill('0'), ...b].slice(0, 4).join(':')}::/64`;
}
