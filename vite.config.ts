import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';

import { readFileSync } from 'node:fs';

/** Kullanıcıya gösterilen sürüm (her yayında 0.01 artırılır). */
const appVersion: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).appVersion;

/** Derlemenin kimliği (git commit): yeni sürüm kontrolü bununla yapılır. */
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
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: appVersion, build: version() }) });
  },
});

export default defineConfig({
  plugins: [versionFile()],
  base: '/piyano-takip/',
  define: { __APP_VERSION__: JSON.stringify(appVersion), __APP_BUILD__: JSON.stringify(version()) },
  test: { include: ['src/**/*.test.ts', 'test/**/*.test.ts'], testTimeout: 120000 },
});
