import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Poppler reads the file, so the tests do not judge the engine by its own account. */
export function readPdf(data: Uint8Array) {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-')), 'article.pdf');
  writeFileSync(file, data);
  const text = execFileSync('pdftotext', ['-enc', 'UTF-8', file, '-'], { encoding: 'utf8' });
  const fonts = execFileSync('pdffonts', [file], { encoding: 'utf8' }).trim().split('\n').slice(2).map((line) => {
    // The columns after the name are fixed words: encoding, embedded, subset, Unicode map, object.
    const [, name, embedded, subset, unicode] = /^(\S+)\s.*?\s(yes|no)\s+(yes|no)\s+(yes|no)\s+\d+\s+\d+$/.exec(line)!;
    return { name: name!, embedded: embedded === 'yes', subset: subset === 'yes', unicode: unicode === 'yes' };
  });
  const info = Object.fromEntries(execFileSync('pdfinfo', [file], { encoding: 'utf8' }).trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  return { file, text, pages: text.split('\f').slice(0, -1), fonts, info };
}
