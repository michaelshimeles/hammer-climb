import type { Vec2 } from '../types.ts';

/**
 * Where stretches hand over, as pot-centre rest positions. JOINTS[i] starts
 * stretch i and ends stretch i - 1. The stretch that ENDS at a joint owns the
 * platform there: flat, top at y - 0.42, reaching at least 0.9 m each side.
 */
export const JOINTS: Vec2[] = [
  [0, 0.42],
  [14, 9.42],
  [20, 21.42],
  [19, 34.42],
  [2, 46.42],
  [4, 60.42],
  [18, 73.42],
  [12, 86.42],
  [4, 100.42],
  [0, 114.42],
];
