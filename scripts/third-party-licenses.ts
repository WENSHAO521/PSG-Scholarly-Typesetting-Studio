import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Writes third-party-licenses.txt into the build: the licence of every package whose code or fonts the bundle contains.
 * The font (OFL) and library (MIT, Apache-2.0) licences require their text to accompany the copies we serve.
 */
export function thirdPartyLicenses(): Plugin {
  const folders = new Set<string>();
  const note = (id: string) => {
    const match = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/^\0/, ''));
    if (match) folders.add(match[1]!);
  };
  return {
    name: 'third-party-licenses',
    apply: 'build',
    transform: (_, id) => note(id),
    generateBundle() {
      // Fonts reach the bundle through CSS @import, which modules do not report.
      for (const file of readdirSync('src/fonts').filter((f) => f.endsWith('.css'))) {
        for (const [, name] of readFileSync(join('src/fonts', file), 'utf8').matchAll(/'(@fontsource\/[^/]+)\//g)) folders.add(join(process.cwd(), 'node_modules', name!));
      }
      const sections = [...folders].sort().map((folder) => {
        const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Record<string, string>;
        const own = readdirSync(folder).find((f) => /^(?:licen[cs]e|copying)/i.test(f));
        // Two packages by the author of citation.js declare the same MIT licence in package.json but leave its text out.
        const file = own ?? (license === 'MIT' && ['@citation-js/date', '@citation-js/name'].includes(name!) ? '../core/LICENSE.md' : undefined);
        if (!file) this.error(`${name} has no licence file: check its terms before shipping it`);
        const notice = join(folder, 'NOTICE');
        return [`${name} ${version} (${license})`, readFileSync(join(folder, file), 'utf8').trim(), existsSync(notice) ? readFileSync(notice, 'utf8').trim() : ''].filter(Boolean).join('\n\n');
      });
      // Files that do not come from a package bring their licences with them.
      const own = (folder: string, title: (file: string) => string) => readdirSync(folder).filter((f) => f.endsWith('.txt')).sort().map((f) => `${title(f)}\n\n${readFileSync(join(folder, f), 'utf8').trim()}`);
      sections.push(...own('src/fonts/files', (f) => (f.endsWith('-OFL.txt') ? `${f.replace('-OFL.txt', '')} (OFL-1.1)` : f.replace('.txt', ''))), ...own('src/typeset/engine', () => 'Typst and the Rust libraries it is built from'), `Citation styles and locales (CC-BY-SA-3.0)\n\n${readFileSync('src/citation/csl/NOTICE.md', 'utf8').trim()}`);
      this.emitFile({ type: 'asset', fileName: 'third-party-licenses.txt', source: `${sections.join(`\n\n${'='.repeat(78)}\n\n`)}\n` });
    },
  };
}
