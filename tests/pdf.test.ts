// @vitest-environment node
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyAuthor, newId, type Article, type Block } from '../src/document/model';
import { sampleArticle } from '../src/document/sample';
import { emptyJournal } from '../src/master/journal';
import { PRESETS } from '../src/master/presets';
import { instantiate } from '../src/master/template';
import { article, master, paragraph, PLACEHOLDERS, producePdf, produce, project, set, words } from './typesetting';
import { readPdf } from './poppler';

const ALL = { watermark: null, pages: [], standards: [] };
const squash = (text: string) => text.replace(/[\s\u00ad\u2010-]/g, '');

/** An invented article with one of everything. */
const rich = (): Article => {
  const s = sampleArticle('en');
  return {
    ...s,
    authors: [{ ...emptyAuthor(), familyName: 'Example', givenName: 'Ada', corresponding: true, email: 'ada@example.org', orcid: '0000-0002-1825-0097' }],
    publication: { ...s.publication, doi: '10.5555/12345678', volume: '3', issue: '1', year: '2026', firstPage: 41, license: 'cc-by', copyright: '© 2026 The Author' },
    body: [...s.body, ...Array.from({ length: 6 }, (_, i) => paragraph(newId(), 200 + i))],
  };
};

describe('PDF files', () => {
  it('hold selectable text in embedded subsets, and every word of the article', async () => {
    for (const language of ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const) {
      const a = sampleArticle(language);
      const { project: p, produced, text } = await set(a, { master: master('builtin:two-column') });
      const { data, matches } = await producePdf(p, produced, ALL);
      expect(matches).toBe(true);
      const pdf = readPdf(data);
      expect(pdf.fonts.length).toBeGreaterThan(1);
      for (const font of pdf.fonts) expect(font).toMatchObject({ embedded: true, subset: true, unicode: true });
      const found = squash(pdf.text);
      for (const block of a.body) if ('content' in block) for (const run of block.content) if ('text' in run && run.text && !('cite' in run)) expect(found, language).toContain(squash(run.text).slice(0, 12));
      expect(pdf.pages).toHaveLength(text.length);
      // Poppler finds on each page what the preview shows there.
      pdf.pages.forEach((page, i) => {
        const shown = [...squash(words([text[i]!]))].sort().join('');
        expect([...squash(page)].sort().join('').length / shown.length).toBeCloseTo(1, 1);
      });
    }
  }, 60_000);

  it('carry the article’s details, links, bookmarks and printed page numbers', async () => {
    const a = rich();
    const { project: p, produced } = await set(a);
    const { data } = await producePdf(p, produced, ALL);
    const { info, file } = readPdf(data);
    expect(info.Title).toContain('The Measure of a Page');
    expect(info.Author).toContain('Example');
    expect(info.Keywords).toContain('line length');
    expect(info.Tagged).toBe('yes');
    expect(info['Page size']).toContain('A4');
    const raw = new TextDecoder('latin1').decode(data);
    expect(raw).toContain('/Outlines');
    expect(raw).toContain('https://doi.org/10.5555/12345678');
    expect(raw).toContain('/PageLabels');
    expect(file).toBeTruthy();
  });

  it('are the same, byte for byte, for the same project', async () => {
    const p = project(rich(), { master: master('builtin:two-column') });
    const make = async () => producePdf(p, (await produce(p, PLACEHOLDERS))!, ALL);
    const first = (await make()).data;
    // Another article in between must leave no trace.
    await set(sampleArticle('zh-Hans'));
    expect(Buffer.from((await make()).data).equals(Buffer.from(first))).toBe(true);
  }, 30_000);

  it('print a watermark only on proofs, without moving the text', async () => {
    const { project: p, produced } = await set(rich());
    const proof = await producePdf(p, produced, { ...ALL, watermark: 'PROOF' });
    expect(proof.matches).toBe(true);
    for (const page of readPdf(proof.data).pages) expect(squash(page)).toContain('PROOF');
    expect(readPdf((await producePdf(p, produced, ALL)).data).text).not.toContain('PROOF');
  });

  it('hold only the pages asked for', async () => {
    const { project: p, produced } = await set(rich());
    const whole = readPdf((await producePdf(p, produced, ALL)).data);
    expect(whole.pages.length).toBeGreaterThan(3);
    const some = readPdf((await producePdf(p, produced, { ...ALL, pages: [[2, 3]] })).data);
    expect(some.pages).toHaveLength(2);
    expect(some.pages[0]).toBe(whole.pages[1]);
  });

  it('never print placeholders', async () => {
    const a = { ...article([paragraph('p', 20), { id: 'f', type: 'figure', images: [], caption: [{ text: 'No picture yet' }] } as Block]), title: [] };
    const { project: p, produced } = await set(a);
    const { text } = readPdf((await producePdf(p, produced, ALL)).data);
    expect(text).not.toContain(PLACEHOLDERS.image);
    expect(text).not.toMatch(/^Title$/m);
  });

  it('can be written to the rules of PDF/A-2a and PDF/UA-1', async () => {
    const { project: p, produced } = await set(rich());
    const { data } = await producePdf(p, produced, { ...ALL, standards: ['a-2a', 'ua-1'] });
    expect(readPdf(data).info.Tagged).toBe('yes');
  });

  // Files for people to look at, and for the validator in CI.
  it.runIf(process.env.PDF_SAMPLES)('writes samples', async () => {
    const folder = process.env.PDF_SAMPLES!;
    mkdirSync(folder, { recursive: true });
    for (const language of ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const) {
      for (const id of ['two-column', 'classic', 'modern', 'east-asian'] as const) {
        const a = language === 'en' ? rich() : sampleArticle(language);
        const { project: p, produced } = await set(a, { master: master(`builtin:${id}`) });
        writeFileSync(`${folder}/${language}-${id}.pdf`, (await producePdf(p, produced, ALL)).data);
        writeFileSync(`${folder}/${language}-${id}-archive.pdf`, (await producePdf(p, produced, { ...ALL, standards: ['a-2a', 'ua-1'] })).data);
      }
    }
    // Every built-in master, with something in each place it prints.
    for (const preset of PRESETS) {
      for (const language of ['en', 'zh-Hant'] as const) {
        const a = language === 'en' ? rich() : sampleArticle(language);
        const journal = { ...emptyJournal(), title: 'Journal of Invented Studies', abbreviation: 'J. Invent. Stud.', publisher: 'Invented Press', issn: '0000-0019' };
        const { project: p, produced } = await set(a, { master: instantiate(preset, undefined, { journal, logo: null, publisherLogo: null }) });
        const name = `${folder}/${language}-${preset.id.slice(8)}`;
        writeFileSync(`${name}.pdf`, (await producePdf(p, produced, ALL)).data);
        writeFileSync(`${name}-archive.pdf`, (await producePdf(p, produced, { ...ALL, standards: ['a-2a', 'ua-1'] })).data);
      }
    }
  }, 240_000);
});
