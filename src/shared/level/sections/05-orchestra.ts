import type { Section } from '../../types.ts';
import { JOINTS } from '../joints.ts';
import { box, rest } from '../shapes.ts';

const A = JOINTS[4]!, B = JOINTS[5]!;

/** Placeholder stretch: a staircase between the two joints. */
const STEPS = Math.ceil((B[1] - A[1]) / 1.5);
const step = (i: number) => [A[0] + ((B[0] - A[0]) * i) / STEPS + (i === STEPS ? 0 : (i % 2) * 3.4 - 1.7), A[1] + ((B[1] - A[1]) * i) / STEPS] as const;

export const section: Section = {
  id: 'orchestra',
  name: 'The Orchestra Pit',
  fromY: A[1],
  pieces: [

    ...Array.from({ length: STEPS }, (_, i) => box(`orchestra-step${i + 1}`, step(i + 1)[0], step(i + 1)[1] - 0.57, 1.8, 0.3)),
  ],
  decor: [],
  route: Array.from({ length: STEPS + 1 }, (_, i) => rest(step(i)[0], step(i)[1])),
};
section.route[0] = rest(A[0], A[1]);
