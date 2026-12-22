import { METRES_PER_PIXEL } from '../../src/shared/config.ts';
import { LEVEL } from '../../src/shared/level/index.ts';
import { Sim } from '../../src/shared/sim.ts';
import type { SimState } from '../../src/shared/types.ts';
import type { Tape } from './pilot.ts';

/**
 * Runs inside the browser, next to the game. Plays everything sent so far plus some new moves in a private copy of the
 * physics and says where that ends. Same engine and same history, so the game itself will do exactly the same.
 */
export interface Rehearsal { try(tape: Tape): { end: SimState; rang: boolean }; keep(tape: Tape): void }

const sent: Tape[] = [];
const rehearsal: Rehearsal = {
  try(tape) {
    const sim = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });
    let rang = false;
    for (const part of [...sent, tape]) for (const [x, y] of part) { sim.step(x * METRES_PER_PIXEL, -y * METRES_PER_PIXEL); rang ||= sim.events.some((e) => e.type === 'bell'); }
    return { end: sim.getState(), rang };
  },
  keep: (tape) => { sent.push(tape); },
};
(globalThis as unknown as { __rehearsal: Rehearsal }).__rehearsal = rehearsal;
