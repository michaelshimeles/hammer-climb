import { defineConfig } from 'vite';

const API = Number(process.env.PORT ?? 4310);

export default defineConfig({
  server: { port: 4311, strictPort: true, host: true, proxy: { '/ws': { target: `ws://localhost:${API}`, ws: true } } },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
} as Parameters<typeof defineConfig>[0]);
