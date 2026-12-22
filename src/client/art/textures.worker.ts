import { paintTextures } from './textures.ts';

const port = self as unknown as { postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: MessageEvent<number>) => void) | null };
port.onmessage = (e) => {
  const t = paintTextures(e.data);
  port.postMessage(t, [t.color.buffer, t.normal.buffer]);
};
