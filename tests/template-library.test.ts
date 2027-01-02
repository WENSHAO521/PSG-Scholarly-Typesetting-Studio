// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { check } from '../src/checks/check';
import { blocksText, emptyArticle, inlineText, newId, paragraph, plain, type Article } from '../src/document/model';
import { masterSample, sampleArticle } from '../src/document/sample';
import { layoutsOf, purposeOf, sampleType } from '../src/master/catalog';
import { DEFAULT_PUBLISHER, emptyJournal } from '../src/master/journal';
import { layoutStyleSchema } from '../src/master/model';
import { currentId, FORMER, PRESETS } from '../src/master/presets';
import { applyOverrides, DEFAULT_STANDARD, instantiate, NO_IDENTITY, templateStyle, type Overrides } from '../src/master/template';
import { migrateProject } from '../src/project/migrate';
import { createProject, projectSchema } from '../src/project/model';
import { MM, railOf, wholeWords } from '../src/typeset/sheet';
import { manuscripts } from './layout-manuscripts';
import { PLACEHOLDERS, produce, producePdf, readPages, textOf, words } from './typesetting';

const JOURNAL = { ...emptyJournal(), title: 'Journal of Invented Studies', issn: '0000-0019' };
const made = (id: string, article: Article, change: Overrides = {}) =>
  createProject({ name: id, language: article.language, article, master: instantiate(PRESETS.find((m) => m.id === `builtin:${id}`)!, undefined, { ...NO_IDENTITY, journal: JOURNAL }, change) });
const published = (language: 'en' | 'zh-Hant' | 'zh-Hans' | 'ko' = 'en', change: Partial<Article> = {}): Article => {
  const article = sampleArticle(language);
  Object.assign(article.publication, { copyright: '© 2026 The authors', license: 'cc-by', received: '2026-05-01', accepted: '2026-07-11', published: '2026-08-02' });
  return { ...article, ...change };
};
const set = async (project: ReturnType<typeof made>) => {
  const produced = (await produce(project, PLACEHOLDERS))!;
  return { produced, regions: produced.inspection.regions, pages: readPages(produced) };
};

describe('the library of masters', () => {
  it('has eighteen masters of its own and twelve rebuilt ones, each with a purpose, and finds those of Phase 04 under their former names', () => {
    const ids = (letter: string, length: number) => Array.from({ length }, (_, i) => `builtin:${letter}${String(i + 1).padStart(2, '0')}`);
    expect(PRESETS.map((m) => m.id)).toEqual([...ids('t', 18), ...ids('r', 12)]);
    for (const m of PRESETS) {
      expect(purposeOf(m, []), m.id).not.toBeNull();
      expect(purposeOf(m, [])!.types, m.id).toContain(sampleType(m, []));
    }
    expect(Object.keys(FORMER)).toHaveLength(9);
    for (const id of Object.values(FORMER)) expect(PRESETS.find((m) => m.id === id)?.version).toBe(2);
    expect([currentId('builtin:a04'), currentId('builtin:t04'), currentId('x')]).toEqual(['builtin:t09', 'builtin:t04', 'x']);
  });

  it('knows what a copy of a copy is for, and survives masters that name each other', () => {
    const copy = (id: string, basedOn: string) => ({ ...PRESETS[0]!, id, basedOn });
    const all = [copy('one', 'builtin:a07'), copy('two', 'one'), copy('x', 'y'), copy('y', 'x')];
    expect(sampleType(all[1]!, all)).toBe('book-review');
    expect(purposeOf(all[2]!, all)).toBeNull();
  });

  it('reads the layout from the design, so it also holds after changes', () => {
    const layouts = Object.fromEntries(PRESETS.map((m) => [m.id.slice(8), layoutsOf(templateStyle(m, DEFAULT_STANDARD))]));
    expect([layouts.t02, layouts.t07, layouts.t11, layouts.t16]).toEqual([['two'], ['one', 'rail'], ['one', 'book'], ['three']]);
  });

  it('names the group as publisher until a journal says otherwise', () => {
    expect([emptyJournal().publisher, masterSample('en').journal.publisher]).toEqual([DEFAULT_PUBLISHER, DEFAULT_PUBLISHER]);
    expect(DEFAULT_PUBLISHER).toBe('Panorama Scholarly Group Limited');
  });

  it('keeps the same words on every master, in the order of the article', async () => {
    const article = published();
    const body = article.body.flatMap((b) => ('content' in b ? b.content.flatMap((r) => ('text' in r && r.text ? r.text.split(/\s+/).filter((w) => /^[a-z]{5,}$/.test(w)) : [])) : []));
    for (const { id } of PRESETS) {
      const { pages } = await set(made(id.slice(8), article, { body: { hyphenate: false } }));
      const text = words(pages).toLowerCase();
      expect(body.filter((w) => !text.includes(w)), id).toEqual([]);
    }
  }, 60_000);
});

describe('what the library added to masters', () => {
  it('puts details in the left margin of the first page and leaves it free afterwards', async () => {
    const project = made('t07', published());
    const { produced, regions } = await set(project);
    const { margins } = project.master.style.page;
    const left = (id: string, page = 0) => Math.min(...regions.filter((r) => r.id.startsWith(id) && r.page === page).map((r) => r.x));
    const { reach, width } = railOf(project.master.style)!;
    expect(left('title')).toBeCloseTo(margins.left * MM - reach, 0);
    expect(left('publication')).toBeCloseTo(margins.left * MM - reach, 0);
    expect(left('abstract')).toBeCloseTo(margins.left * MM, 0);
    expect(left('block:', 1)).toBeGreaterThanOrEqual(margins.left * MM - 1);
    for (const r of regions.filter((x) => x.id === 'authors~contact' && x.page === 0)) expect(r.width).toBeLessThanOrEqual(width + 1);
    expect(check(project, produced).filter((f) => f.level !== 'info')).toEqual([]);
    expect((await producePdf(project, produced, { watermark: null, pages: [], standards: [] })).matches).toBe(true);
  });

  it('says so when the margin column is longer than the page, and does without one where there is no room', async () => {
    const long = published();
    long.publication.license = 'custom';
    long.publication.licenseText = 'Terms of use in many words. '.repeat(160);
    const project = made('t07', long);
    const { produced } = await set(project);
    expect(check(project, produced).some((f) => (f.key === 'beside-column' || f.key === 'cut') && f.level !== 'info')).toBe(true);
    for (const change of [{ page: { columns: 2 } }, { page: { facing: true } }, { page: { margins: { left: 30 } } }] as Overrides[]) {
      const style = applyOverrides(templateStyle(PRESETS[6]!, DEFAULT_STANDARD), change);
      // Columns beside it do no harm, but it needs a wide outer margin.
      expect(railOf(style) === null).toBe(!('columns' in (change.page ?? {})));
      const other = made('t07', published(), change);
      expect(check(other, (await set(other)).produced).filter((f) => f.level === 'error')).toEqual([]);
    }
  });

  it('leaves nothing behind for details an article does not have', async () => {
    const bare = { ...emptyArticle('en'), title: plain('A short title'), body: [paragraph(plain('Some text. '.repeat(60)))] };
    const full = { ...bare, publication: published().publication };
    for (const id of ['t02', 't04', 't06', 't07', 't13']) {
      const top = async (a: Article) => Math.min(...(await set(made(id, a))).regions.filter((r) => r.id.startsWith('block:')).map((r) => r.y));
      expect(await top(bare), id).toBeLessThanOrEqual(await top(full));
      const { regions } = await set(made(id, bare));
      // The line with the ISSN stands over the title.
      const title = regions.find((r) => r.id === 'title')!;
      expect(regions.some((r) => r.page === 0 && r.id.startsWith('publication') && r.y > title.y), id).toBe(false);
    }
  });

  it('sets affiliations at the foot, authors line by line, and a list of contents with the right pages', async () => {
    const foot = await set(made('t03', published()));
    const contact = foot.regions.filter((r) => r.id === 'authors~contact');
    const height = foot.produced.inspection.pages[0]!.height;
    expect(Math.min(...contact.map((r) => r.y))).toBeGreaterThan(height * 0.7);

    const lines = await set(made('t12', published()));
    const rows = textOf(lines.produced.run, 0).filter((i) => /^(Ada Example|Ben Placeholder)/.test(i.text));
    expect(new Set(rows.map((i) => Math.round(i.y))).size).toBe(2);

    const project = made('t08', published());
    const { regions, produced } = await set(project);
    const first = textOf(produced.run, 0);
    for (const b of project.article.body.filter((x) => x.type === 'heading' && x.level === 1)) {
      const page = regions.find((r) => r.id === `block:${b.id}`)!.page;
      const entry = first.find((i) => 'content' in b && i.text.trim() === (b.content[0] as { text: string }).text);
      const number = first.find((i) => entry && Math.abs(i.y - entry.y) < 2 && i.x > entry.x + 50);
      expect(number?.text.trim()).toBe(String(produced.inspection.pages[page]!.number));
    }
  });

  it('breaks Chinese and Korean titles between words, and never leaves one character alone', async () => {
    const whole = (text: string, language: 'zh-Hant' | 'zh-Hans' | 'ko') => wholeWords(text, language)!.filter(([, w]) => w).map(([t]) => t);
    expect(whole('學術論文的行長、行距與分頁', 'zh-Hant')).toEqual(expect.arrayContaining(['學術', '論文', '分頁']));
    expect(whole('연구 방법과 결과', 'ko')).toEqual(['연구', '방법과', '결과']);
    expect(wholeWords('Plain words', 'en')).toBeNull();
    const { Segmenter } = Intl;
    try {
      // Some browsers cannot tell Chinese words apart; the title is then set as it stands.
      Object.assign(Intl, { Segmenter: undefined });
      expect(wholeWords('正式出版版面分頁', 'zh-Hant')).toBeNull();
    } finally {
      Object.assign(Intl, { Segmenter });
    }
    expect(wholeWords('論文研究法', 'zh-Hant')!.at(-1)![0].length).toBeGreaterThan(1);
    for (const width of [60, 70, 80, 90, 100]) {
      const project = made('t01', published('zh-Hant'), { page: { margins: { left: 30, right: 180 - width > 60 ? 60 : 180 - width } }, title: { size: 20 + width / 10 } });
      const { produced, regions } = await set(project);
      const title = regions.filter((r) => r.id === 'title');
      const rows = new Map<number, string>();
      for (const i of textOf(produced.run, 0)) if (i.size > 18 && title.some((r) => i.y > r.y && i.y < r.y + r.height + 2)) rows.set(Math.round(i.y), (rows.get(Math.round(i.y)) ?? '') + i.text);
      const shown = [...rows.values()];
      expect(shown.join('')).toBe('版心與閱讀：學術論文的行長、行距與分頁');
      if (shown.length > 1) expect(shown.at(-1)!.length).toBeGreaterThan(1);
      for (const row of shown.slice(0, -1)) expect(row).not.toMatch(/(?:版|閱|學|論|分)$/);
    }
  });

  it('ends heads and feet that are too long with an ellipsis, on one line', async () => {
    const long = published('en', { title: plain('A title that goes on and on, '.repeat(5).trim()) });
    for (const { id } of PRESETS) {
      const { regions, produced } = await set(made(id.slice(8), long));
      if (produced.inspection.pages.length < 2) continue;
      for (const r of regions.filter((x) => x.page && (x.id === '~header' || x.id === '~footer'))) expect(r.height, `${id} ${r.id}`).toBeLessThan(16);
      const shown = textOf(produced.run, 1).map((i) => i.text).join(' ');
      if (/A title that goes/.test(shown)) expect(shown, id).toContain('…');
    }
  });

  it('sets titles and abstracts in other languages with the fonts of their language', async () => {
    const other = published('zh-Hant', { translations: [{ id: newId(), language: 'zh-Hans', title: plain('专为测试而写的标题'), abstract: [paragraph(plain('这段简体摘要里的字，繁体字体没有。'))], keywords: ['测试'] }] });
    other.references.push({ id: 'simplified', content: plain('专为测试而写的条目，简体。') });
    const { produced } = await set(made('t06', other));
    const fonts = (pattern: RegExp) => new Set(produced.inspection.pages.flatMap((_, p) => textOf(produced.run, p)).filter((i) => pattern.test(i.text)).map((i) => i.font));
    expect(fonts(/这段简体摘要/)).toEqual(new Set(['NotoSansSC-Regular']));
    // Within Traditional Chinese, only characters that its font lacks come from elsewhere, and from the same kind of font.
    expect([...fonts(/专|测|试/)].filter((f) => f.startsWith('NotoSerif'))).toEqual(['NotoSerifSC-Regular']);
  });

  it('keeps the name of a licence on one line, however narrow its column', async () => {
    const { produced } = await set(made('t10', published(), { front: { sideWidth: 30 } }));
    const items = textOf(produced.run, 0).filter((i) => /CC|4\.0/.test(i.text));
    expect(new Set(items.map((i) => Math.round(i.y))).size).toBe(1);
  });
});

describe('four manuscripts on every master', async () => {
  const all = await manuscripts();
  const long = /[a-z]{6,}|\p{Script=Han}{2,}|\p{Script=Hangul}{3,}/gu;
  const halves = ['t', 'r'].map((letter) => PRESETS.filter((m) => m.id.startsWith(`builtin:${letter}`)));
  it.each(all.flatMap((m) => halves.map((masters) => [m.name, masters[0]!.id, m, masters] as const)))('sets the %s manuscript whole, without errors, and prints what it shows, from %s on', async (_, __, { article, adjustments }, masters) => {
    const sources = [...article.body.filter((b) => b.type !== 'equation'), ...article.notes.map((n) => paragraph(n.content)), ...article.references.map((r) => paragraph(r.content)), ...article.statements.flatMap((s) => s.content)];
    const wanted = new Set(blocksText(sources).toLowerCase().match(long));
    const numbers = article.body.flatMap((b) => (b.type === 'table' ? b.rows.flat().map((c) => inlineText(c.content)) : [])).filter((n) => /\d/.test(n));
    for (const { id } of masters) {
      const project = { ...made(id.slice(8), article, { body: { hyphenate: false } }), adjustments };
      const { produced, pages } = await set(project);
      const text = pages.flat().map((i) => i.text).join('').replace(/\s+/g, '').toLowerCase();
      expect([...wanted].filter((w) => !text.includes(w)), id).toEqual([]);
      for (const n of new Set(numbers)) expect(text, `${id}: ${n}`).toContain(n.replace(/\s+/g, '').toLowerCase());
      // Pictures, tables and formulas are all there, inside the page.
      for (const b of article.body) {
        const places = produced.inspection.regions.filter((r) => r.id === `block:${b.id}`);
        expect(places.length, `${id} ${b.id}`).toBeGreaterThan(0);
        for (const r of places) expect(r.x + r.width, `${id} ${b.id}`).toBeLessThanOrEqual(produced.inspection.pages[r.page]!.width);
      }
      expect(check(project, produced).filter((f) => f.level !== 'info')
        // Four columns of figures are too much for a column of 57 mm, and the app says so.
        .filter((f) => !(id === 'builtin:t16' && f.key === 'table-wide'))
        // The manuscripts have more references than they cite.
        .filter((f) => f.key !== 'reference-uncited')
        .map((f) => `${id} ${f.level} ${f.key} ${JSON.stringify(f.part)}`)).toEqual([]);
      expect((await producePdf(project, produced, { watermark: null, pages: [], standards: [] })).matches, id).toBe(true);
    }
  }, 60_000);
});

describe('pictures of masters', () => {
  it('draws them without disturbing the article on screen', async () => {
    const open = made('t01', published());
    const shown = (await produce(open, PLACEHOLDERS))!;
    const before = textOf(shown.run, 0);
    const other = (await produce(made('t16', published('ko')), PLACEHOLDERS, () => true, 2))!;
    expect(other.pictures).toHaveLength(Math.min(2, other.inspection.pages.length));
    expect(other.pictures![0]).toContain('<svg');
    expect(textOf(shown.run, 0)).toEqual(before);
    // Both at once, as when someone types while the library is open.
    const [again, third] = await Promise.all([produce(open, PLACEHOLDERS), produce(made('t09', published('zh-Hans')), PLACEHOLDERS, () => true, 1)]);
    expect(again!.inspection.pages.map((p) => p.digest)).toEqual(shown.inspection.pages.map((p) => p.digest));
    expect(third!.inspection.missing).toEqual([]);
    expect((await producePdf(open, again!, { watermark: null, pages: [], standards: [] })).matches).toBe(true);
  });

  it('gives up when nobody is looking any more', async () => {
    expect(await produce(made('t01', published()), PLACEHOLDERS, () => false, 1)).toBeNull();
  });
});

describe('projects of Phase 04', () => {
  it('open with the new settings switched off and come out as they did', async () => {
    const project = made('t02', published('en', { translations: [{ id: newId(), language: 'ko', title: plain('지어낸 제목'), abstract: [paragraph(plain('지어낸 초록입니다.'))], keywords: [] }] }));
    const old = JSON.parse(JSON.stringify({ ...project, schema: 4, master: { ...project.master, id: 'builtin:a02', name: 'A02 Modern Double Column' } })) as { master: { style: Record<string, Record<string, unknown>>; inherited: Record<string, Record<string, unknown>> } };
    for (const style of [old.master.style, old.master.inherited]) {
      delete style.title!.italic;
      for (const key of ['list', 'details']) delete style.authors![key];
      for (const key of ['sideAt', 'contents']) delete style.front![key];
      for (const key of ['font', 'weight']) delete style.abstract![key];
    }
    const opened = projectSchema.parse(migrateProject(old));
    expect(layoutStyleSchema.parse(opened.master.style)).toEqual(project.master.style);
    expect(opened.master.id).toBe('builtin:a02');
    const digests = async (p: typeof project) => (await produce(p, PLACEHOLDERS))!.inspection.pages.map((x) => x.digest);
    expect(await digests(opened)).toEqual(await digests(project));
  });
});
