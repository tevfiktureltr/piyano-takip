import { defineConfig } from 'vite';

export default defineConfig({
  base: '/piyano-takip/',
  test: { include: ['src/**/*.test.ts', 'test/**/*.test.ts'], testTimeout: 120000 },
});
