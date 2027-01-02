// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readProjectFile } from '../src/project/file';
import digests from './fixtures/v3-digests.json';
import { article, paragraph, PLACEHOLDERS, produce, producePdf, readPages, words } from './typesetting';
import { check } from '../src/checks/check';
import { newId, paragraph as block, plain, type Article, type ArticleLanguage } from '../src/document/model';
import { sampleArticle } from '../src/document/sample';
import { emptyJournal, type Journal } from '../src/master/journal';
import type { LayoutStyle } from '../src/master/model';
import { PRESETS } from '../src/master/presets';
import { instantiate, NO_IDENTITY, type Overrides } from '../src/master/template';
import { createProject } from '../src/project/model';
import { formatDate, identifier, issueWording, readDate } from '../src/typeset/imprint';

describe('projects made before masters had levels', () => {
  it.each(Object.entries(digests))('sets %s exactly as Phase 03 did', async (language, pages) => {
    const { project } = await readProjectFile(new Uint8Array(readFileSync(`tests/fixtures/v3-${language}.psgsts`)));
    const made = (await produce(project, PLACEHOLDERS))!;
    expect(made.inspection.pages.map((p) => p.digest)).toEqual(pages);
  });
});

const JOURNAL: Journal = { ...emptyJournal(), title: 'Journal of Invented Studies', abbreviation: 'J. Invent. Stud.', publisher: 'Invented Press', issn: '0000-0019' };
/** Set with a built-in master, changed where a test says so. */
async function setWith(id: string, a: Article, change: Overrides = {}, journal: Partial<Journal> = {}, edit?: (style: LayoutStyle) => void) {
  const preset = PRESETS.find((m) => m.id === `builtin:${id}`)!;
  const master = instantiate(preset, undefined, { ...NO_IDENTITY, journal: { ...JOURNAL, ...journal } }, change);
  edit?.(master.style);
  const project = createProject({ name: id, language: a.language, master, article: a });
  const produced = (await produce(project, PLACEHOLDERS))!;
  const pages = readPages(produced);
  return { project, produced, pages, regions: produced.inspection.regions, text: words(pages) };
}
const published = (language: ArticleLanguage, change: Partial<Article> = {}): Article => {
  const made = sampleArticle(language);
  Object.assign(made.publication, { copyright: '© 2026 The authors', license: 'cc-by', received: '2026-05-01', accepted: '2026-07-11', published: '2026-08-02' });
  return { ...made, ...change };
};
const long = (change: Partial<Article> = {}) => article(Array.from({ length: 24 }, (_, i) => paragraph(`p${i}`, 130)), { runningTitle: 'Short title', ...change });

describe('built-in masters', () => {
  it.each(PRESETS.map((m) => m.id.slice(8)))('%s sets an article in every language, and the PDF has the same pages', async (id) => {
    for (const language of ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const) {
      const change: Partial<Article> = id === 't15' || id === 't17' ? { type: id === 't15' ? 'book-review' : 'correction', reviewedWork: 'An Invented Book, by A. Nobody' } : {};
      if (id === 't18') change.translations = [{ id: newId(), language: language === 'ko' ? 'en' : 'ko', title: plain('지어낸 제목'), abstract: [block(plain('지어낸 초록입니다. '.repeat(30)))], keywords: ['시험'] }];
      const { project, produced } = await setWith(id, published(language, change));
      const wrong = check(project, produced).filter((f) => f.level !== 'info');
      expect(wrong, `${id} ${language}`).toEqual([]);
      const pdf = await producePdf(project, produced, { watermark: null, pages: [], standards: [] });
      expect(pdf.matches, `${id} ${language}`).toBe(true);
    }
  }, 60_000);

  it('are all different layouts, not one in many colours', async () => {
    const seen = new Map<string, string>();
    for (const { id } of PRESETS) {
      // One colour and one font for all: what still differs is the layout.
      const { regions } = await setWith(id.slice(8), published('en'), {}, { brand: { accent: '#000000', body: 'source-serif', heading: 'source-serif' } });
      const shape = JSON.stringify(regions.filter((r) => ['~title', 'title', 'authors', 'abstract'].some((p) => r.id.startsWith(p))).map((r) => [r.id, Math.round(r.x), Math.round(r.y), Math.round(r.width)]));
      expect(seen.get(shape), id).toBeUndefined();
      seen.set(shape, id);
    }
    expect(seen.size).toBe(PRESETS.length);
  }, 60_000);

  it('set the first page apart from the ones after it, and left pages apart from right ones', async () => {
    const { pages } = await setWith('t01', long());
    const line = (i: number) => words([pages[i]!]);
    expect(pages.length).toBeGreaterThan(3);
    expect(line(0)).toContain('Journal of Invented Studies');
    expect(line(1)).not.toContain('Journal of Invented Studies');
    // Left pages carry the title, right pages do not.
    expect(line(1)).toContain('Short title');
    expect(line(2)).not.toContain('Short title');
    expect(line(3)).toContain('Short title');
  });
});

describe('what a master decides', () => {
  it('puts the first page in one column over a text in two, and the references back in one', async () => {
    const a = published('en');
    const { regions } = await setWith('t02', a, { page: { backColumns: 'one' } });
    const width = (id: string) => Math.max(...regions.filter((r) => r.id === id).map((r) => r.width));
    const text = `block:${a.body.find((b) => b.type === 'paragraph')!.id}`;
    expect(width(text)).toBeGreaterThan(100);
    expect(width('title')).toBeGreaterThan(width(text) * 1.5);
    expect(Math.max(...a.references.map((r) => width(`reference:${r.id}`)))).toBeGreaterThan(width(text) * 1.2);
  });

  it('keeps fixed elements where they are, whatever the text does', async () => {
    const stamp = { id: 's', kind: 'field', pages: 'later', x: 150, y: 285, width: 40, height: 6, field: 'text', text: 'Stamp', size: 8, align: 'left', color: 'accent', turned: false } as const;
    const place = async (words: number, style: Overrides = {}) => {
      const { pages, produced } = await setWith('t10', article([paragraph('a', words)]), { ...style, fixed: [stamp] });
      const found = pages.map((items) => items.filter((i) => i.text.includes('Stamp')).map((i) => [Math.round(i.x), Math.round(i.y)]));
      return { found, count: produced.inspection.pages.length, first: produced.inspection.regions.find((r) => r.id === 'block:a') };
    };
    const short = await place(900);
    const longer = await place(2_500, { body: { size: 12 } });
    expect(short.found[0]).toEqual([]);
    expect(short.found[1]).toHaveLength(1);
    expect(longer.found.slice(1).every((f) => JSON.stringify(f) === JSON.stringify(short.found[1]))).toBe(true);
    // The text stands exactly where it does without the element.
    const without = await setWith('t10', article([paragraph('a', 900)]));
    expect(without.regions.find((r) => r.id === 'block:a')).toMatchObject({ y: short.first!.y, x: short.first!.x });
  });

  it('warns when a fixed element stands over the text, and not about a tinted ground', async () => {
    const over = { id: 's', kind: 'field', pages: 'all', x: 60, y: 150, width: 60, height: 10, field: 'text', text: 'In the way of the text', size: 12, align: 'left', color: 'accent', turned: false } as const;
    const found = async (fixed: LayoutStyle['fixed']) => {
      const { project, produced } = await setWith('t10', long(), { fixed });
      return check(project, produced).filter((f) => f.level !== 'info').map((f) => [f.level, f.key]);
    };
    expect(await found([over])).toContainEqual(['warning', 'fixed-over-text']);
    expect(JSON.stringify(await found([{ ...over, kind: 'box', field: 'none', text: '' }]))).not.toMatch(/over/);
  });
});

describe('journal rules', () => {
  it('prints the statements, dates and identifiers as the journal says, and leaves them in the article', async () => {
    const a = published('en', { statements: [{ id: 'f', kind: 'funding', heading: '', content: [block(plain('Nobody paid for this.'))] }, { id: 'e', kind: 'ethics', heading: '', content: [block(plain('No one was asked.'))] }] });
    a.publication.doi = '10.0000/sample.1';
    a.publication.volume = '3';
    a.publication.issue = '2';
    a.publication.year = '2026';
    const plainly = await setWith('t10', a);
    expect(plainly.text).toContain('Nobody paid');
    expect(plainly.text).toContain('10.0000/sample.1');
    const ruled = await setWith('t10', a, {}, { statements: { funding: { show: false, requiredFor: [] } }, dates: { show: ['published'], format: 'long' }, identifier: { scheme: 'none', prefix: '', required: false }, issuePattern: 'Bd. {volume}, H. {issue}' });
    expect(ruled.text).not.toContain('Nobody paid');
    expect(ruled.text).toContain('No one was asked');
    expect(ruled.text).not.toContain('10.0000/sample.1');
    expect(ruled.text).toContain('2 August 2026');
    expect(ruled.text).not.toContain('May 2026');
    expect(ruled.text).toContain('Bd. 3, H. 2');
    expect(ruled.project.article.statements).toHaveLength(2);

    // Notes that only a hidden statement refers to are not printed, and nobody misses them.
    const noted: Article = { ...a, statements: [{ id: 'f', kind: 'funding', heading: '', content: [{ id: 'x', type: 'paragraph', content: [{ text: 'Nobody' }, { note: 'n1' }, { note: 'n2' }] }] }], notes: [...a.notes, { id: 'n1', kind: 'endnote', content: plain('Hidden endnote.') }, { id: 'n2', kind: 'footnote', content: plain('Hidden footnote.') }] };
    const hidden = await setWith('t10', noted, {}, { statements: { funding: { show: false, requiredFor: [] } } });
    expect(hidden.text).not.toMatch(/Hidden (?:end|foot)note/);
    expect(check(hidden.project, hidden.produced).filter((f) => f.level === 'error')).toEqual([]);
  });

  it('asks for what the journal requires, and only from the kinds of article it names', async () => {
    const rules: Partial<Journal> = { statements: { ethics: { show: true, requiredFor: ['research'] } }, identifier: { scheme: 'doi', prefix: '10.1234', required: true }, locator: 'number' };
    const keys = async (change: Partial<Article>, doi = '') => {
      const a = { ...long(), ...change };
      a.publication = { ...a.publication, doi };
      const { project, produced } = await setWith('t10', a, {}, rules);
      return check(project, produced).map((f) => f.key);
    };
    expect(await keys({ type: 'research' })).toEqual(expect.arrayContaining(['statement-missing', 'identifier-missing', 'number-missing']));
    expect(await keys({ type: 'editorial' })).not.toContain('statement-missing');
    expect(await keys({ type: 'research', statements: [{ id: 'e', kind: 'ethics', heading: '', content: [block(plain('None.'))] }] })).not.toContain('statement-missing');
    expect(await keys({}, '10.9999/x')).toContain('identifier-prefix');
    expect(await keys({}, 'https://doi.org/10.1234/x')).not.toContain('identifier-prefix');
  });

  it('reads only dates that can mean one day', () => {
    expect(readDate('2026-05-01')).toEqual([2026, 5, 1]);
    expect(readDate('1 May 2026')).toEqual([2026, 5, 1]);
    expect(readDate('2026年5月1日')).toEqual([2026, 5, 1]);
    for (const text of ['03/04/2026', '2026-02-30', 'May 2026', 'soon']) expect(readDate(text), text).toBeNull();
    expect(formatDate('2026-05-01', 'long', 'ko')).toBe('2026년 5월 1일');
    expect(formatDate('03/04/2026', 'iso', 'en')).toBe('03/04/2026');
  });

  it('builds identifiers and issue wording from what was entered, and adds nothing', () => {
    expect(identifier('doi: 10.1/a', 'doi')).toEqual({ text: 'DOI 10.1/a', href: 'https://doi.org/10.1/a' });
    expect(identifier('', 'doi')).toBeNull();
    expect(identifier('10.1/a', 'none')).toBeNull();
    const usual = () => 'usual';
    const publication = { ...sampleArticle('en').publication, volume: '3', issue: '', year: '2026' };
    expect(issueWording('Vol. {volume} ({year})', publication, usual)).toBe('Vol. 3 (2026)');
    expect(issueWording('Vol. {volume}, no. {issue}', publication, usual)).toBe('usual');
  });
});
