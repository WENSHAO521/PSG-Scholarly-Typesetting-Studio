// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { duplicates, guessFormat, readReferences, toItem, writeReferences } from '../src/citation/exchange';

/** Invented works; none exists. */
const BIB = `@article{lee2021,
  author = {Leeward, Ada and {Office of Invented Data} and M{\\"u}ller, J{\\'e}r{\\^o}me},
  title = {An invented article about {DNA} \\& nothing},
  journal = {Journal of Invented Studies}, volume = 4, number = 2, pages = {10--21}, year = 2021, month = mar,
  doi = {10.5555/invented.1}, keywords = {a, b}
}
@phdthesis{abbott, author = {Abbott, Cleo}, title = {A thesis nobody wrote}, school = {Sample University}, year = 2018}
@book{b, editor = {Abbott, Cleo}, title = {A Book}, publisher = {Invented Press}, address = {Nowhere}, isbn = {978-0-00-000000-0}, year = 2019}`;
const RIS = `TY  - JOUR
AU  - Leeward, Ada
AU  - Northam, Ben
TI  - An invented article
JO  - Journal of Invented Studies
VL  - 4
IS  - 2
SP  - 10
EP  - 21
PY  - 2021
DO  - 10.5555/invented.1
ER  - 
TY  - CONF
AU  - Abbott, Cleo
TI  - A talk never given
T2  - Invented Conference
PY  - 2020
ER  - 
`;

describe('reference files', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads BibTeX with its accents, organisations and kinds of work', async () => {
    const { items, failed } = await readReferences(BIB, 'bibtex');
    expect(failed).toBe(0);
    expect(items.map((i) => i.type)).toEqual(['article-journal', 'thesis', 'book']);
    expect(items[0]).toMatchObject({ title: expect.stringContaining('DNA'), 'container-title': 'Journal of Invented Studies', volume: '4', issue: '2', page: '10-21', DOI: '10.5555/invented.1' });
    expect(items[0]!.author).toEqual([{ family: 'Leeward', given: 'Ada' }, expect.objectContaining({}), { family: 'Müller', given: 'Jérôme' }]);
    expect(JSON.stringify(items[0]!.author![1])).toContain('Office of Invented Data');
    expect(items[2]).toMatchObject({ editor: [{ family: 'Abbott', given: 'Cleo' }], publisher: 'Invented Press', 'publisher-place': 'Nowhere' });
  });

  it('reads RIS', async () => {
    const { items } = await readReferences(RIS, 'ris');
    expect(items[0]).toMatchObject({ type: 'article-journal', title: 'An invented article', volume: '4', issue: '2', DOI: '10.5555/invented.1', issued: { 'date-parts': [[2021]] } });
    expect(items[0]!.author).toHaveLength(2);
    expect(items[1]!.type).toBe('paper-conference');
  });

  it('never asks the network, whatever a file looks like', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    for (const format of ['bibtex', 'ris', 'csl-json'] as const) await expect(readReferences('https://example.org/refs.bib', format)).rejects.toThrow();
    await expect(readReferences('10.5555/invented.1', 'bibtex')).rejects.toThrow();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('gives back what it wrote', async () => {
    const { items } = await readReferences(BIB, 'bibtex');
    const named = items.map((item, i) => ({ id: `r${i}`, item }));
    expect((await readReferences(await writeReferences(named, 'csl-json'), 'csl-json')).items).toEqual(items);
    for (const format of ['bibtex', 'ris'] as const) {
      const again = (await readReferences(await writeReferences(named, format), format)).items;
      expect(again.map((i) => [i.type, i.title, i.DOI, i.author?.length])).toEqual(items.map((i) => [i.type, i.title, i.DOI, i.author?.length]));
    }
  });

  it('says what it has no place for instead of dropping it silently', () => {
    const made = toItem({ type: 'article-journal', title: ['A title'], author: [{ family: 'A' }, { nothing: 1 }], 'is-referenced-by-count': 4, DOI: 'https://doi.org/10.5555/X' })!;
    expect(made.item).toEqual({ type: 'article-journal', title: 'A title', author: [{ family: 'A' }], DOI: '10.5555/X' });
    expect(made.dropped.sort()).toEqual(['author', 'is-referenced-by-count']);
    expect(toItem({ id: 1 })).toBeNull();
  });

  it('guesses the format from name or content', () => {
    expect([guessFormat('a.bib', ''), guessFormat('a.txt', RIS), guessFormat('a', BIB), guessFormat('a', '[]')]).toEqual(['bibtex', 'ris', 'bibtex', 'csl-json']);
  });

  it('finds works listed twice, by identifier or by title, year and author', () => {
    const item = { type: 'article-journal', title: 'An invented article', author: [{ family: 'Leeward' }], issued: { 'date-parts': [[2021]] } } as const;
    const found = duplicates([
      { id: 'a', item: { ...item, author: [{ family: 'Leeward' }], DOI: '10.5555/A', issued: { 'date-parts': [[2021]] } }, wording: '' },
      { id: 'b', wording: 'Leeward (2021). Doi 10.5555/a.' },
      { id: 'c', item: { ...item, title: 'An Invented Article!', author: [{ family: 'Leeward' }], issued: { 'date-parts': [[2021]] } }, wording: '' },
      { id: 'd', item: { ...item, author: [{ family: 'Leeward' }], issued: { 'date-parts': [[2022]] } }, wording: '' },
    ]);
    expect(found).toEqual([{ ids: ['a', 'b'], certainty: 'same' }, { ids: ['a', 'c'], certainty: 'alike' }]);
  });
});
