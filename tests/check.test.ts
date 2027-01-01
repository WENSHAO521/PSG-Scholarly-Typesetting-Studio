// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { article, master, paragraph, set } from './typesetting';
import { check, isReady, type CheckKey } from '../src/checks/check';
import type { Article, Block } from '../src/document/model';
import { sampleArticle } from '../src/document/sample';
import { imageResource } from '../src/resources/resource';
import { saveResource } from '../src/storage/db';
import { png } from './docx-writer';

const findings = async (a: Article, options: Parameters<typeof set>[1] = {}) => {
  const { project, produced } = await set(a, options);
  return check(project, produced);
};
const keys = (list: { key: CheckKey }[]) => list.map((f) => f.key);

describe('checks before publication', () => {
  it('finds no error in the samples', async () => {
    for (const language of ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const) {
      for (const id of ['builtin:classic', 'builtin:two-column'] as const) {
        const found = await findings(sampleArticle(language), { master: master(id) });
        expect(found.filter((f) => f.level !== 'info' && f.key !== 'no-journal'), `${language} ${id}`).toEqual([]);
        expect(isReady(found)).toBe(true);
      }
    }
  }, 60_000);

  it('refuses an article without a title, with lost references, formulas and pictures', async () => {
    const body: Block[] = [
      { id: 'a', type: 'paragraph', content: [{ text: 'See ' }, { cite: ['gone'] }, { text: ' and ' }, { math: '\\mystery{x}' }] },
      { id: 'f', type: 'figure', images: [{ resource: 'a'.repeat(64), width: 100, height: 100, alt: '' }], caption: [] },
    ];
    const found = await findings({ ...article(body), title: [] });
    expect(keys(found.filter((f) => f.level === 'error')).sort()).toEqual(['broken-reference', 'formula', 'image-missing', 'no-title']);
    expect(isReady(found)).toBe(false);
    expect(found.find((f) => f.key === 'image-missing')).toMatchObject({ part: { block: 'f' } });
  });

  it('names characters no font has', async () => {
    const found = await findings(article([{ id: 'p', type: 'paragraph', content: [{ text: 'Cuneiform \u{12000} here' }] }]));
    expect(found.find((f) => f.key === 'missing-glyph')).toMatchObject({ level: 'error', part: { block: 'p' }, values: { chars: '\u{12000} U+12000' } });
  });

  it('reckons the resolution of a picture from its size on the page', async () => {
    const bytes = png(300, 200);
    const resource = (await imageResource(bytes as Uint8Array<ArrayBuffer>))!;
    await saveResource(resource);
    const figure: Block = { id: 'f', type: 'figure', images: [{ resource: resource.id, width: 300, height: 200, alt: 'Bars' }], caption: [{ text: 'Bars' }] };
    const wide = (await findings(article([figure]), { adjustments: { f: { width: 120 } } })).find((f) => f.key === 'low-resolution');
    expect(wide?.values?.dpi).toBe(Math.round(300 / (120 / 25.4)));
    expect(keys(await findings(article([figure]), { adjustments: { f: { width: 20 } } }))).not.toContain('low-resolution');
  });

  it('notices a table that is wider than its column', async () => {
    const long = 'Unbreakablewordwithoutanyhyphenationpossible0123456789012345678901234567890123456789';
    const table: Block = { id: 't', type: 'table', caption: [], notes: [], headerRows: 0, columns: [1, 1, 1, 1], rows: [[1, 2, 3, 4].map(() => ({ content: [{ text: long }] }))] };
    const found = await findings(article([paragraph('p', 30), table]), { master: master('builtin:two-column') });
    expect(found.some((f) => f.key === 'table-wide' || f.key === 'overlap' || f.key === 'beside-column')).toBe(true);
  });

  it('checks identifiers and says what was left empty', async () => {
    const a = article([paragraph('p', 20)]);
    const m = master('builtin:classic');
    m.journal.issn = '1234-5678';
    const found = await findings({ ...a, publication: { ...a.publication, doi: 'not a doi' } }, { master: m });
    expect(keys(found)).toEqual(expect.arrayContaining(['issn-invalid', 'doi-invalid', 'no-author', 'no-license', 'no-published']));
    expect(isReady(found)).toBe(true);
  });

  it('asks for the fonts a master names and this computer lacks', async () => {
    const found = await findings(article([paragraph('p', 20)]), { master: master('builtin:classic', { fonts: { body: 'local:Nowhere Serif' } }) });
    expect(found.find((f) => f.key === 'font-missing')).toMatchObject({ level: 'error', values: { font: 'Nowhere Serif' } });
  });
});
