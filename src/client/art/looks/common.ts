import type { LookModule } from '../kit.ts';

/** Looks any stretch can use. */
export const looks: LookModule = {
  pieces: {
    rock: (p, k) => k.extrude(p.pts, 'sandstone', { depth: p.depth ?? 2.4, crag: 1, seed: p.seed }),
    granite: (p, k) => k.extrude(p.pts, 'granite', { depth: p.depth ?? 2.4, crag: 1, seed: p.seed }),
    plank: (p, k) => k.extrude(p.pts, 'wood', { depth: p.depth ?? 0.5, seed: p.seed }),
    pipe: (p, k) => k.extrude(p.pts, 'iron', { depth: p.depth ?? 0.2, seed: p.seed }),
    brick: (p, k) => k.extrude(p.pts, 'brick', { depth: p.depth ?? 1.6, seed: p.seed }),
  },
  decor: {},
};
