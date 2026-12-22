import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { runRoute, type RunOptions, type RunResult } from './pilot.ts';

/** Worker count. Never more than half the machine; set BOT_WORKERS to change it. */
export const POOL_SIZE = Math.max(1, Math.min(Number(process.env.BOT_WORKERS ?? 6), Math.floor(availableParallelism() / 2)));

export type Job = Omit<RunOptions, 'onProgress'>;

function start(job: Job): { done: Promise<RunResult>; stop: () => void } {
  const w = new Worker(new URL(import.meta.url), { workerData: job });
  const done = new Promise<RunResult>((resolve, reject) => {
    w.once('message', resolve);
    w.once('error', reject);
  });
  return { done, stop: () => void w.terminate() };
}

/**
 * Runs groups of jobs through one shared pool. Jobs in a group are different
 * seeds of the same climb: the first success cancels its siblings. Returns one
 * result per group, the success if there was one, else the furthest attempt.
 */
export async function runGroups(groups: Job[][], size = POOL_SIZE, onDone?: (group: number, r: RunResult) => void, budgetMs = Infinity): Promise<(RunResult | undefined)[]> {
  const t0 = performance.now();
  const best: (RunResult | undefined)[] = groups.map(() => undefined);
  const running: Set<() => void>[] = groups.map(() => new Set());
  // All first seeds before any second seeds, so easy legs finish on their first try.
  const queue: [number, Job][] = [];
  for (let k = 0; k < Math.max(...groups.map((g) => g.length)); k++) groups.forEach((g, i) => g[k] && queue.push([i, g[k]!]));
  const lane = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const [g, job] = item;
      const left = budgetMs - (performance.now() - t0);
      if (best[g]?.ok || left < 1500) continue;
      job.wallLimit = Math.min(job.wallLimit ?? 50, left / 1000 - 0.5);
      const run = start(job);
      let cancelled = false;
      const cancel = Promise.withResolvers<null>();
      const stop = () => { cancelled = true; run.stop(); cancel.resolve(null); };
      running[g]!.add(stop);
      const r = await Promise.race([run.done, cancel.promise]);
      running[g]!.delete(stop);
      if (!r || cancelled) continue;
      if (r.ok || !best[g] || r.next > best[g]!.next) best[g] = r;
      if (r.ok) { for (const s of running[g]!) s(); onDone?.(g, r); }
    }
  };
  await Promise.all(Array.from({ length: size }, lane));
  return best;
}

if (!isMainThread && parentPort) parentPort.postMessage(runRoute(workerData as Job));
