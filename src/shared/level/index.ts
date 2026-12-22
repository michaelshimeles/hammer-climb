import type { Level, Section } from '../types.ts';
import { JOINTS } from './joints.ts';
import { section as allotment } from './sections/01-allotment.ts';
import { section as greenhouse } from './sections/02-greenhouse.ts';
import { section as flue } from './sections/03-flue.ts';
import { section as rooftops } from './sections/04-rooftops.ts';
import { section as orchestra } from './sections/05-orchestra.ts';
import { section as crane } from './sections/06-crane.ts';
import { section as clockwork } from './sections/07-clockwork.ts';
import { section as falls } from './sections/08-falls.ts';
import { section as belltower } from './sections/09-belltower.ts';

const sections: Section[] = [allotment, greenhouse, flue, rooftops, orchestra, crane, clockwork, falls, belltower];

/** The whole mountain. One object, loaded once, no streaming. */
export const LEVEL: Level = {
  sections,
  pieces: sections.flatMap((s) => s.pieces),
  decor: sections.flatMap((s) => s.decor),
  route: sections.flatMap((s, i) => (i === 0 ? s.route : s.route.slice(1))),
  spawn: JOINTS[0]!,
  bellId: 'bell',
  baseY: JOINTS[0]![1],
  summitY: JOINTS[JOINTS.length - 1]![1],
};

/** Height shown to players, in metres above the start. */
export const heightOf = (y: number) => Math.max(0, y - LEVEL.baseY);

export function sectionAt(y: number): Section {
  let s = sections[0]!;
  for (const c of sections) if (y >= c.fromY - 0.3) s = c;
  return s;
}
