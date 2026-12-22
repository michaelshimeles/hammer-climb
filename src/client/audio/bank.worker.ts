import { make } from './recipes.ts';

self.onmessage = (e: MessageEvent<{ name: string; rate: number }>) => {
  const { data, rate } = make(e.data.name, e.data.rate);
  self.postMessage({ name: e.data.name, data, rate }, { transfer: [data.buffer as ArrayBuffer] });
};
