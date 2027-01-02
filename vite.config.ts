import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };
import { thirdPartyLicenses } from './scripts/third-party-licenses.ts';

/**
 * Fontsource lists every interface font twice, as .woff2 and as .woff for old browsers; only the first is needed.
 * The slices the pages are set from are the exception: src/fonts/slices asks for them as .woff, which is unpacked with plain zlib.
 * Adapted from PSG Book Cover Studio, vite.config.ts (AGPL-3.0-only).
 */
function woff2Only(): Plugin {
  const woff = /,\s*url\([^)]+\.woff\)\s*format\(["']?woff["']?\)/g;
  const slice = /noto-(?:serif|sans)-(?:sc|tc|kr)-.+-(?:400|700)-normal-[^/]*\.woff$/;
  return {
    name: 'woff2-only',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'asset' && name.endsWith('.css') && typeof file.source === 'string') file.source = file.source.replace(woff, '');
        else if (name.endsWith('.woff') && !slice.test(name)) delete bundle[name];
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), woff2Only(), thirdPartyLicenses()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Inlined fonts or images would need data: URLs in the content security policy.
  build: { target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 800 },
  // Tests that set pages start the whole typesetting engine, which takes a while on a busy machine.
  test: { testTimeout: 30_000, environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'] },
});
