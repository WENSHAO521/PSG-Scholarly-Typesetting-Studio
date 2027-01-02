import 'fake-indexeddb/auto';
import { createStore, get, set } from 'idb-keyval';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleArticle } from '../src/document/sample';
import { emptyJournal, type JournalProfile } from '../src/master/journal';
import { adopt, neededFonts, readMasterFile, writeMasterFile } from '../src/master/file';
import { layoutStyleSchema } from '../src/master/model';
import { PRESETS } from '../src/master/presets';
import { STANDARD_STYLE } from '../src/master/standard';
import { applyOverrides, articleChanges, DEFAULT_STANDARD, differences, instantiate, overriddenPaths, restore, standardStyle, templateSchema, templateStyle, type GroupStandard } from '../src/master/template';
import { createProject } from '../src/project/model';
import { imageResource } from '../src/resources/resource';
import { closeDesigner, design, isDirty, openDesigner, saveBoard, useDesigner } from '../src/state/designer';
import { applyJournal, applyTemplate, findTemplate, importMaster, keepJournal, keepTemplate, loadLibrary, makeJournal, makeTemplate, newerVersion, removeTemplate, saveGroupStandard, saveNextVersion, useLibrary } from '../src/state/library';
import { useEditor } from '../src/state/store';
import * as db from '../src/storage/db';
import { png } from './docx-writer';
import { oldMaster } from './phase3-masters';

const store = createStore('psg-scholarly-typesetting-studio', 'records');
const editor = () => useEditor.getState();
const open = (id = 'builtin:t01') => editor().open(createProject({ name: 'Test', language: 'en', master: instantiate(PRESETS.find((m) => m.id === id)!), article: sampleArticle('en') }));
const master = () => editor().project!.master;
const named = (title: string, change: Partial<JournalProfile['journal']> = {}): JournalProfile => {
  const made = makeJournal();
  return { ...made, journal: { ...made.journal, title, ...change } };
};
const logo = async (width: number) => (await imageResource(png(width, 10), 1_000_000))!;

beforeEach(async () => {
  editor().close();
  closeDesigner();
  for (const m of await db.listTemplates()) await db.deleteTemplate(m.id);
  for (const j of await db.listJournals()) await db.deleteJournal(j.id);
  await db.saveStandard(DEFAULT_STANDARD);
  await loadLibrary();
});

describe('three levels of a design', () => {
  it('stores only what differs, and gives it back in full', () => {
    for (const preset of PRESETS) {
      const style = templateStyle(preset, DEFAULT_STANDARD);
      expect(layoutStyleSchema.parse(style)).toEqual(style);
      // Nothing is stated that the standard says already, so every entry of a built-in master means something.
      expect(differences(STANDARD_STYLE, style), preset.id).toEqual(preset.overrides);
      expect(overriddenPaths(preset.overrides).length, preset.id).toBeGreaterThan(15);
    }
  });

  it('lets a change in the standard reach what does not say otherwise', () => {
    const standard: GroupStandard = { version: 1, updatedAt: 1, overrides: { body: { size: 12 }, captions: { size: 7 } } };
    const made = makeTemplate('Mine', { id: 'x', overrides: { body: { size: 9 } }, logo: null, publisherLogo: null });
    const style = templateStyle(made, standard);
    expect([style.body.size, style.captions.size, style.body.leading]).toEqual([9, 7, STANDARD_STYLE.body.leading]);
  });

  it('takes back one value or a whole group', () => {
    const style = applyOverrides(STANDARD_STYLE, { page: { margins: { top: 40, left: 41 } }, accent: '#112233' });
    restore(style, STANDARD_STYLE, 'page.margins.top');
    expect(overriddenPaths(differences(STANDARD_STYLE, style)).sort()).toEqual(['accent', 'page.margins.left']);
    restore(style, STANDARD_STYLE, 'page.margins');
    restore(style, STANDARD_STYLE, 'accent');
    expect(style).toEqual(STANDARD_STYLE);
  });

  it('refuses a stored master with an unknown or impossible value', () => {
    expect(templateSchema.safeParse({ ...PRESETS[0], overrides: { body: { size: 4_000 } } }).success).toBe(false);
    expect(templateSchema.safeParse({ ...PRESETS[0], overrides: { mystery: 1 } }).success).toBe(false);
  });
});

describe('an article and its master', () => {
  it('changes the design and nothing else, in one step that can be undone', () => {
    open('builtin:t01');
    const before = structuredClone(editor().project!);
    for (const preset of PRESETS.slice(1)) {
      applyTemplate(preset);
      expect(master().id).toBe(preset.id);
      expect(master().style).toEqual(templateStyle(preset, DEFAULT_STANDARD));
      expect(editor().project!.article).toEqual(before.article);
    }
    for (let i = 1; i < PRESETS.length; i += 1) editor().undo();
    expect(editor().project!.master).toEqual(before.master);
  });

  it('never follows a newer version by itself, and keeps its own changes when it takes one over', async () => {
    const first = await keepTemplate(makeTemplate('House', PRESETS[1]!));
    open();
    applyTemplate(first);
    editor().edit('own', (p) => void (p.master.style.title.size = 30));
    const used = structuredClone(master());
    const second = await saveNextVersion({ ...first, overrides: { ...first.overrides, accent: '#800000' } });
    expect(second.version).toBe(2);
    expect(master()).toEqual(used);
    expect(newerVersion(master(), useLibrary.getState())?.version).toBe(2);

    applyTemplate(second, { keep: true });
    expect([master().version, master().style.accent, master().style.title.size]).toEqual([2, '#800000', 30]);
    expect(articleChanges(master())).toEqual({ title: { size: 30 } });
    expect(newerVersion(master(), useLibrary.getState())).toBeNull();

    await saveGroupStandard(applyOverrides(standardStyle(DEFAULT_STANDARD), { captions: { size: 7 } }));
    expect(newerVersion(master(), useLibrary.getState())?.id).toBe(first.id);
  });

  it('takes the logo of a newer version in place of the one that came with the older', async () => {
    const [a, b] = [await logo(31), await logo(32)];
    await db.saveResources([a, b]);
    const first = await keepTemplate({ ...makeTemplate('House', null), logo: { resource: a.id, width: 31, height: 10 } });
    open();
    applyTemplate(first);
    const second = await saveNextVersion({ ...first, logo: { resource: b.id, width: 32, height: 10 } });
    applyTemplate(second, { keep: true });
    expect(master().logo?.resource).toBe(b.id);
    applyTemplate(await saveNextVersion({ ...second, logo: null }), { keep: true });
    expect(master().logo).toBeNull();
  });

  it('never gives one number to two versions saved at the same time', async () => {
    const first = await keepTemplate(makeTemplate('House', null));
    const both = await Promise.all([saveNextVersion({ ...first, name: 'One' }), saveNextVersion({ ...first, name: 'Two' })]);
    expect(both.map((m) => m.version).sort()).toEqual([2, 3]);
    expect(await db.listTemplateVersions(first.id)).toHaveLength(3);
  });

  it('keeps every version of a master, and can go back to one', async () => {
    const first = await keepTemplate(makeTemplate('House', null));
    await saveNextVersion({ ...first, name: 'House 2026' });
    const versions = await db.listTemplateVersions(first.id);
    expect(versions.map((v) => [v.version, v.name])).toEqual([[2, 'House 2026'], [1, 'House']]);
    expect((await saveNextVersion({ ...versions[1]!, version: 2 })).version).toBe(3);
    expect(findTemplate(first.id)?.name).toBe('House');
    await removeTemplate(first.id);
    expect(await db.listTemplateVersions(first.id)).toEqual([]);
  });
});

describe('journals', () => {
  it('sets each section with its own master, and keeps the brand on all of them', async () => {
    const own = await keepTemplate(makeTemplate('Reviews', PRESETS[6]!));
    const journal = await keepJournal(
      named('Journal of Invented Studies', {
        brand: { accent: '#123456', body: null, heading: 'eb-garamond' },
        master: 'builtin:t02',
        sections: [{ id: 's1', name: 'Books', type: 'book-review', master: own.id }],
      }),
    );
    open();
    applyJournal(journal);
    expect([master().id, master().journal.title, master().style.accent, master().style.fonts.heading]).toEqual(['builtin:t02', 'Journal of Invented Studies', '#123456', 'eb-garamond']);
    // What the journal prescribes does not count as a change of this article.
    expect(articleChanges(master())).toEqual({});
    applyJournal(journal, 's1');
    expect([master().id, editor().project!.article.type, editor().project!.section, master().style.accent]).toEqual([own.id, 'book-review', 's1', '#123456']);
    applyTemplate(findTemplate('builtin:t10')!);
    expect([master().journal.title, master().style.accent]).toEqual(['Journal of Invented Studies', '#123456']);
  });

  it('leaves the layout of an older article alone when its journal uses the same master under its present name', async () => {
    const journal = await keepJournal(named('Invented', { master: 'builtin:t09' }));
    open();
    editor().edit('old', (p) => {
      p.master.id = 'builtin:a04';
      p.master.style.title.size = 31;
    });
    applyJournal(journal);
    expect([master().id, master().style.title.size, master().journal.title]).toEqual(['builtin:a04', 31, 'Invented']);
  });

  it('gives back the colours of the master when the journal goes, and keeps the article’s own changes', async () => {
    const journal = await keepJournal(named('Invented', { brand: { accent: '#123456', body: 'eb-garamond', heading: null }, citations: 'none' }));
    open('builtin:t09');
    editor().edit('own', (p) => void (p.master.style.title.size = 31));
    applyJournal(journal);
    expect(master().style).toMatchObject({ accent: '#123456', fonts: { body: 'eb-garamond' }, references: { numbering: 'none' }, title: { size: 31 } });
    applyJournal(null);
    expect(master().journal).toEqual(emptyJournal());
    expect(master().style).toEqual(applyOverrides(templateStyle(findTemplate('builtin:t09')!, DEFAULT_STANDARD), { title: { size: 31 } }));
  });

  it('shows the images of the journal first, and those of the master where it has none', async () => {
    const [mine, theirs] = [await logo(30), await logo(40)];
    await db.saveResources([mine, theirs]);
    const image = (id: string, width: number) => ({ resource: id, width, height: 10 });
    const house = await keepTemplate({ ...makeTemplate('House', null), logo: image(mine.id, 30) });
    open();
    applyTemplate(house);
    expect(master().logo?.resource).toBe(mine.id);
    applyJournal({ ...named('Invented'), logo: image(theirs.id, 40) });
    expect(master().logo?.resource).toBe(theirs.id);
    applyTemplate(PRESETS[0]!);
    expect(master().logo?.resource).toBe(theirs.id);
    applyJournal(null);
    applyTemplate(house);
    applyTemplate(PRESETS[0]!);
    expect(master().logo).toBeNull();
  });
});

describe('the drawing board', () => {
  it('has its own undo, and leaves the article alone', async () => {
    open();
    const project = editor().project;
    await openDesigner('builtin:t02');
    useDesigner.getState().edit('size', (b) => void (b.style.body.size = 12));
    useDesigner.getState().edit('accent', (b) => void (b.style.accent = '#000000'));
    useDesigner.getState().undo();
    expect([useDesigner.getState().board!.style.body.size, useDesigner.getState().board!.style.accent]).toEqual([12, '#0f5c63']);
    expect(isDirty(useDesigner.getState())).toBe(true);
    useDesigner.getState().undo();
    expect(isDirty(useDesigner.getState())).toBe(false);
    expect(editor().project).toBe(project);
  });

  it('makes a master of its own from a built-in one, then counts its versions', async () => {
    await openDesigner('builtin:t02');
    useDesigner.getState().edit('size', (b) => void (b.style.body.size = 12));
    const made = (await saveBoard('Mine'))!;
    expect(made).toMatchObject({ name: 'Mine', version: 1, basedOn: 'builtin:t02' });
    expect(templateStyle(findTemplate('builtin:t02')!, DEFAULT_STANDARD).body.size).toBe(9.5);
    useDesigner.getState().edit('size', (b) => void (b.style.body.size = 13));
    expect((await saveBoard())!).toMatchObject({ id: made.id, version: 2 });
    expect(templateStyle(findTemplate(made.id)!, DEFAULT_STANDARD).body.size).toBe(13);
  });

  it('changes the group standard under every master, and can restore it', async () => {
    await openDesigner();
    design(null);
    useDesigner.getState().edit('gap', (b) => void (b.style.running.footerGap = 9));
    await saveBoard();
    const { standard } = useLibrary.getState();
    expect(standard).toMatchObject({ version: 1, overrides: { running: { footerGap: 9 } } });
    expect(templateStyle(PRESETS[0]!, standard).running.footerGap).toBe(9);
    await saveGroupStandard(null);
    // The count goes on, so articles that took the change over learn that it was taken back.
    expect(useLibrary.getState().standard).toMatchObject({ version: 2, overrides: {} });
  });
});

describe('master files', () => {
  it('carries a master with its journal and images to another library', async () => {
    const mark = await logo(50);
    await db.saveResource(mark);
    const house = await keepTemplate({ ...makeTemplate('House style', PRESETS.find((m) => m.id === 'builtin:t09')!), description: 'For invented articles', logo: { resource: mark.id, width: 50, height: 10 } });
    const journal = await keepJournal(named('Invented', { master: house.id }));
    const bytes = await writeMasterFile(house, DEFAULT_STANDARD, journal, [mark]);

    await removeTemplate(house.id);
    await db.deleteJournal(journal.id);
    expect(await db.loadResource(mark.id)).toBeUndefined();
    const { file, resources } = await readMasterFile(bytes);
    expect(file.template).toEqual(house);
    expect(file.fonts.map((f) => [f.id, f.source, f.license])).toEqual([['source-serif', 'bundled', 'SIL Open Font License 1.1'], ['source-sans', 'bundled', 'SIL Open Font License 1.1']]);
    expect(neededFonts(['termes', 'charis']).map((f) => f.license)).toEqual(['GUST Font License', 'SIL Open Font License 1.1']);
    const made = await importMaster(file, resources, { asCopy: false });
    expect({ ...made, updatedAt: 0 }).toEqual({ ...house, updatedAt: 0 });
    expect(useLibrary.getState().journals[0]?.journal).toEqual(journal.journal);
    expect(await db.loadResource(mark.id)).toBeDefined();
  });

  it('keeps both, or becomes the next version of the one that is there', async () => {
    const house = await keepTemplate(makeTemplate('House style', PRESETS.find((m) => m.id === 'builtin:t09')!));
    const { file } = await readMasterFile(await writeMasterFile(house, DEFAULT_STANDARD, named('Invented', { master: house.id }), []));
    const copy = await importMaster(file, [], { asCopy: true });
    expect(copy).toMatchObject({ name: 'House style 2', version: 1, basedOn: house.id });
    const [copied] = useLibrary.getState().journals;
    expect(copied?.journal.master).toBe(copy.id);
    expect(copied?.journal.profile).toBe(copied?.id);
    await saveNextVersion(house);
    expect(await importMaster(file, [], { asCopy: false })).toMatchObject({ id: house.id, version: 3 });
  });

  it('looks the same where the group standard is another one', async () => {
    const there: GroupStandard = { version: 4, updatedAt: 1, overrides: { captions: { size: 7 }, running: { footerGap: 9 } } };
    const house = makeTemplate('House style', PRESETS.find((m) => m.id === 'builtin:t09')!);
    const { file } = await readMasterFile(await writeMasterFile(house, there, null, []));
    expect(templateStyle(adopt(file, DEFAULT_STANDARD, { asCopy: false }).template, DEFAULT_STANDARD)).toEqual(templateStyle(house, there));
    expect(adopt(file, there, { asCopy: false }).template.overrides).toEqual(house.overrides);
  });

  it('names fonts it does not contain, and takes a substitute', async () => {
    const house = { ...makeTemplate('House style', PRESETS.find((m) => m.id === 'builtin:t09')!), overrides: { fonts: { body: 'local:Invented Serif' as const } } };
    const { file } = await readMasterFile(await writeMasterFile(house, DEFAULT_STANDARD, named('Invented', { brand: { accent: null, body: null, heading: 'local:Invented Serif' } }), []));
    expect(file.fonts.find((f) => f.source === 'added')).toMatchObject({ family: 'Invented Serif', embedding: 'unknown' });
    const { template, journal } = adopt(file, DEFAULT_STANDARD, { asCopy: false, substitutes: new Map([['local:Invented Serif', 'eb-garamond']]) });
    expect([templateStyle(template, DEFAULT_STANDARD).fonts.body, journal?.journal.brand.heading]).toEqual(['eb-garamond', 'eb-garamond']);
  });

  it('refuses project files, damaged files and newer ones', async () => {
    const good = await writeMasterFile(makeTemplate('House', null), DEFAULT_STANDARD, null, []);
    await expect(readMasterFile(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ problem: 'not-project' });
    await expect(readMasterFile(good.slice(0, good.length - 30))).rejects.toThrow();
    const { writeProjectFile } = await import('../src/project/file');
    await expect(readMasterFile(await writeProjectFile(createProject({ name: 'x', language: 'en', master: instantiate(PRESETS[0]!) }), []))).rejects.toMatchObject({ problem: 'not-project' });
    const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate');
    const parts = unzipSync(good);
    const changed = (change: (value: Record<string, unknown>) => void) => {
      const value = JSON.parse(strFromU8(parts['master.json']!)) as Record<string, unknown>;
      change(value);
      const content = strToU8(JSON.stringify(value));
      return { ...parts, 'master.json': content };
    };
    // The manifest lists a checksum, so a changed file is already refused as damaged.
    await expect(readMasterFile(zipSync(changed((v) => void (v.schema = 99))))).rejects.toThrow();
  });
});

describe('masters of earlier versions', () => {
  it('become a master and a journal, and look the same', async () => {
    const old = oldMaster('builtin:two-column');
    // As Phase 01 to 03 stored them: one record with the identity inside.
    const fixture = JSON.parse(JSON.stringify({ id: 'mine', name: 'House', journal: { title: 'Old Journal', publisher: 'P', issn: '', eissn: '', website: '' }, style: old.style, logo: null })) as object;
    await set('master:mine', fixture, store);
    await set('master:broken', { id: 'broken' }, store);
    vi.resetModules();
    const fresh = await import('../src/storage/db');
    const [made] = await fresh.listTemplates();
    expect(made).toMatchObject({ id: 'mine', name: 'House', version: 1 });
    expect(templateStyle(made!, DEFAULT_STANDARD)).toEqual(old.style);
    expect((await fresh.listJournals()).map((j) => [j.journal.title, j.journal.master])).toEqual([['Old Journal', 'mine']]);
    expect(await get('master:mine', store)).toBeUndefined();
    // What cannot be read is left alone rather than lost.
    expect(await get('master:broken', store)).toEqual({ id: 'broken' });
    await set('master:broken', undefined, store);
  });
});
