import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';

function version(): string {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'yerel';
  }
}

// Yayındaki sürümü bildiren dosya: uygulama bununla yeni sürüm olup olmadığını anlar.
const versionFile = (): Plugin => ({
  name: 'version-file',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: version() }) });
  },
});

export default defineConfig({
  plugins: [versionFile()],
  base: '/piyano-takip/',
  define: { __APP_VERSION__: JSON.stringify(version()) },
  test: { include: ['src/**/*.test.ts', 'test/**/*.test.ts'], testTimeout: 120000 },
});
