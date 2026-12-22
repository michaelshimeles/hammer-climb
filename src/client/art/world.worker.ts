import type { Level } from '../../shared/types.ts';
import { World, type Helping } from './world.ts';

const port = self as unknown as { postMessage(m: Helping | 'done', t?: Transferable[]): void; onmessage: ((e: MessageEvent<{ level: Level; from: number }>) => void) | null };
port.onmessage = (e) => {
  for (const h of new World(e.data.level, 'still').build(e.data.from)) port.postMessage(h, h.batches.flatMap((b) => [...Object.values(b.arrays).map((a) => a.data.buffer as ArrayBuffer), ...(b.index ? [b.index.buffer as ArrayBuffer] : [])]));
  port.postMessage('done');
};
