import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

function version(): string {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'yerel';
  }
}

export default defineConfig({
  base: '/piyano-takip/',
  define: { __APP_VERSION__: JSON.stringify(version()) },
  test: { include: ['src/**/*.test.ts', 'test/**/*.test.ts'], testTimeout: 120000 },
});
