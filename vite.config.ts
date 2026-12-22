import { defineConfig, type Plugin } from 'vite';

const API = Number(process.env.PORT ?? 4310);

/** Asks for the mountain's builder along with the page. Otherwise the browser hears of it only once the game runs. */
const early = (): Plugin => ({
  name: 'early-world',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { bundle }) => Object.keys(bundle ?? {}).filter((f) => /world\.worker-[\w-]+\.js$/.test(f)).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', href: `/${f}`, fetchpriority: 'low' }, injectTo: 'head' })),
  },
});

export default defineConfig({
  plugins: [early()],
  server: { port: 4311, strictPort: true, host: true, proxy: { '/ws': { target: `ws://localhost:${API}`, ws: true } } },
  build: {
    target: 'es2023', chunkSizeWarningLimit: 1200,
    // Libraries change far less often than the game, so returning players keep them.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }, { name: 'planck', test: /node_modules[\\/]planck[\\/]/ }] } } },
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
} as Parameters<typeof defineConfig>[0]);
