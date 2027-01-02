import { expect, it } from 'vitest';
import { findDoi, lookUp } from '../src/citation/doi';
import { citedTimes, dateText, mergeReferences, nameText, readDate, readNames, sortReferences } from '../src/citation/edit';
import { citePlaces } from '../src/citation/places';
import { emptyArticle, paragraph, type Article } from '../src/document/model';

it('reads names as they are typed and keeps the parts of those left alone', () => {
  const before = [{ family: 'Berg', given: 'An', 'non-dropping-particle': 'van den' }, { literal: 'A Working Group' }];
  const text = before.map(nameText).join('\n');
  expect(text).toBe('van den Berg, An\nA Working Group');
  expect(readNames(`${text}\n\n 王, 小明\nLee, Ann, Jr.`, before)).toEqual([...before, { family: '王', given: '小明' }, { family: 'Lee', given: 'Ann', suffix: 'Jr.' }]);
});
it('reads dates and leaves others in words', () => {
  for (const text of ['2024', '2024-03', '2024-03-15', '2020/2021', '2024-03-01/2024-03-05']) expect(dateText(readDate(text))).toBe(text);
  expect(readDate('spring 2024')).toEqual({ literal: 'spring 2024' });
  expect(readDate('2024-13')).toEqual({ literal: '2024-13' });
  expect(readDate(' ')).toBeUndefined();
});

const article = (): Article => ({
  ...emptyArticle('en'),
  notes: [{ id: 'n', kind: 'footnote', content: [{ cite: ['c'] }] }],
  body: [{ ...paragraph([{ cite: ['b', 'a'], details: { b: { label: 'page', locator: '4' } } }, { note: 'n' }]), id: 'p' }, { ...paragraph([{ cite: ['a'] }]), id: 'q' }],
  references: ['a', 'b', 'c', 'd'].map((id, i) => ({ id, content: [{ text: `${'DCBA'[i]!}name, X. (2020). Title.` }] })),
});
it('counts and finds citations, and sorts by them or by name', () => {
  expect(Object.fromEntries(citedTimes(article()))).toEqual({ b: 1, a: 2, c: 1 });
  expect(citePlaces(article(), 'a')).toEqual([{ block: 'p' }, { block: 'q' }]);
  expect(citePlaces(article(), 'c')).toEqual([{ note: 'n' }]);
  expect(sortReferences(article(), 'cited').map((r) => r.id)).toEqual(['b', 'a', 'c', 'd']);
  expect(sortReferences(article(), 'author').map((r) => r.id)).toEqual(['d', 'c', 'b', 'a']);
});
it('merges two entries without losing a citation or its page', () => {
  const a = article();
  mergeReferences(a, 'a', 'b');
  expect(a.references.map((r) => r.id)).toEqual(['a', 'c', 'd']);
  expect(a.body[0]).toMatchObject({ content: [{ cite: ['a'], details: { a: { label: 'page', locator: '4' } } }, { note: 'n' }] });
});

it('looks a DOI up at one agency after the other, and invents nothing', async () => {
  const asked: string[] = [];
  const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  const made = await lookUp('https://doi.org/10.1234/a b', (url) => {
    asked.push(url as string);
    return Promise.resolve(asked.length === 1 ? answer(404) : answer(200, { type: 'dataset', title: 'Data', publisher: 'Somewhere' }));
  });
  expect(asked[0]).toBe('https://api.crossref.org/works/10.1234%2Fa%20b/transform/application/vnd.citationstyles.csl%2Bjson');
  expect(made).toEqual({ found: true, agency: 'DataCite', item: { type: 'dataset', title: 'Data', publisher: 'Somewhere' } });
  expect(await lookUp('10.1234/x', () => Promise.resolve(answer(404)))).toEqual({ found: false, reason: 'unknown' });
  expect(await lookUp('10.1234/x', () => Promise.reject(new TypeError('offline')))).toEqual({ found: false, reason: 'offline' });
  expect(findDoi('Lee (2020). Title. https://doi.org/10.1234/abc-5.')).toBe('10.1234/abc-5');
});
