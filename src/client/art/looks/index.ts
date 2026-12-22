import type { DecorBuilder, LookModule, PieceBuilder } from '../kit.ts';
import { looks as common } from './common.ts';
import { looks as l1 } from './01-allotment.ts';
import { looks as l2 } from './02-greenhouse.ts';
import { looks as l3 } from './03-flue.ts';
import { looks as l4 } from './04-rooftops.ts';
import { looks as l5 } from './05-orchestra.ts';
import { looks as l6 } from './06-crane.ts';
import { looks as l7 } from './07-clockwork.ts';
import { looks as l8 } from './08-falls.ts';
import { looks as l9 } from './09-belltower.ts';
import { scenery, solid } from './planes.ts';

const all: LookModule[] = [common, l1, l2, l3, l4, l5, l6, l7, l8, l9];
/** Every stretch shares one namespace, so say so when two stretches pick the same name. */
function merge<T>(kind: 'pieces' | 'decor'): Record<string, T> {
  const out: Record<string, T> = {};
  for (const m of all) for (const [name, build] of Object.entries(m[kind] ?? {})) {
    if (name in out) console.warn(`Two stretches define the ${kind} look "${name}"`);
    out[name] = build as T;
  }
  return out;
}

const wrap = <T>(all: Record<string, T>, f: (name: string, build: T) => T) => Object.fromEntries(Object.entries(all).map(([name, build]) => [name, f(name, build)]));
export const PIECES = wrap(merge<PieceBuilder>('pieces'), (_name, build) => solid(build));
export const DECOR = wrap(merge<DecorBuilder>('decor'), scenery);
