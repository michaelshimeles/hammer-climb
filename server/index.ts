import { startServer } from './app.ts';

const app = await startServer({ port: Number(process.env.PORT ?? 4310), proxyHops: Number(process.env.PROXY_HOPS ?? 1) });
console.log(`listening on ${app.port}`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => { void app.close().then(() => process.exit(0)); });
}
