import { describe as group, expect, it } from 'vitest';
import { applyStyle, citeKey, forPage } from '../src/citation/apply';
import { emptyArticle, inlineText, paragraph, type Article, type Inline } from '../src/document/model';
import { numberArticle } from '../src/document/numbering';
import { toInlineNodes, toInlines } from '../src/editor/convert';
import { schema } from '../src/editor/schema';
import { DEFAULT_PRESET, PRESETS } from '../src/master/presets';
import { instantiate } from '../src/master/template';
import { createProject } from '../src/project/model';

const cite = (...ids: string[]): Inline => ({ cite: ids });
const text = (t: string): Inline => ({ text: t });
/** Invented works, so that no real one is misquoted. */
function sample(csl: 'apa' | 'ama' | 'vancouver' | 'chicago-notes' | 'gb-numeric' | null) {
  const article: Article = {
    ...emptyArticle('en'),
    title: [text('A test')],
    notes: [{ id: 'n1', kind: 'footnote', content: [text('See also '), cite('b'), text('.')] }],
    body: [{ ...paragraph([text('First '), cite('b'), text(' and then '), { note: 'n1' }, text(' and '), cite('a', 'c'), text('.')]), id: 'p1' }, { ...paragraph([text('Typed '), { cite: ['a'], text: 'by hand' }, text('.')]), id: 'p2' }],
    references: [
      { id: 'a', content: [text('wording a')], item: { type: 'book', title: 'An invented book', author: [{ family: 'Alder', given: 'Ann' }], issued: { 'date-parts': [[2019]] }, publisher: 'Nowhere Press', 'publisher-place': 'Nowhere' } },
      { id: 'b', content: [text('wording b')], item: { type: 'article-journal', title: 'An invented article', 'container-title': 'Journal of Nothing', volume: '3', issue: '2', page: '10-20', author: [{ family: 'Birch', given: 'Ben' }, { family: 'Cedar', given: 'Cy' }], issued: { 'date-parts': [[2021]] } } },
      { id: 'c', content: [text('Dogwood, D. (2020). Kept as typed.')] },
      { id: 'd', content: [text('Elm, E. (2018). Never cited.')] },
    ],
  };
  const master = instantiate(PRESETS.find((p) => p.id === DEFAULT_PRESET)!);
  master.style.references.csl = csl;
  return createProject({ name: 'Test', language: 'en', master, article });
}
const shown = (article: Article, block: number) => inlineText((article.body[block] as { content: Inline[] }).content);

group('an article in a citation style', () => {
  it('stays as it is without one', async () => {
    const project = sample(null);
    expect(await applyStyle(project)).toBeNull();
    expect((await forPage(project)).project).toBe(project);
  });
  it('words citations and sorts the list by author', async () => {
    const project = sample('apa');
    const before = JSON.stringify(project);
    const styled = (await applyStyle(project))!;
    expect(shown(styled.article, 0)).toContain('First (Birch & Cedar, 2021) and then');
    expect(shown(styled.article, 1)).toBe('Typed by hand.');
    expect(styled.article.references.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(inlineText(styled.article.references[0]!.content)).toBe('Alder, A. (2019). An invented book. Nowhere Press.');
    expect(inlineText(styled.article.references[2]!.content)).toBe('Dogwood, D. (2020). Kept as typed.');
    expect(styled.labels.get(citeKey({ cite: ['b'] }))).toBe('(Birch & Cedar, 2021)');
    expect(JSON.stringify(project)).toBe(before);
  });
  it('numbers the list in the order of citation', async () => {
    const { project, styled } = await forPage(sample('ama'));
    expect(styled!.article.references.map((r) => r.id)).toEqual(['b', 'a', 'c', 'd']);
    const line = (project.article.body[0] as { content: Inline[] }).content;
    // The raised number stands at the word before it.
    expect(line[0]).toEqual({ text: 'First' });
    expect(line[1]).toMatchObject({ cite: ['b'], text: '1', marks: ['sup'] });
    expect(project.master.style.references).toMatchObject({ numbering: 'brackets', label: 'points' });
    expect((await forPage(sample('gb-numeric'))).project.master.style.references.label).toBe('brackets');
  });
  it('makes footnotes for a style that cites in notes', async () => {
    const project = sample('chicago-notes');
    const { article, kind } = (await applyStyle(project))!;
    expect(kind).toBe('note');
    expect(numberArticle(article).notes).toEqual(new Map([['cite-note-1', 1], ['n1', 2], ['cite-note-2', 3]]));
    const notes = new Map(article.notes.map((n) => [n.id, inlineText(n.content)]));
    expect(notes.get('cite-note-1')).toContain('Birch and Cedar');
    expect(notes.get('n1')).toMatch(/^See also Birch and Cedar.*\.$/);
    expect(article.references).toHaveLength(4);
  });
  it('keeps page numbers and the form of a citation through the editor', () => {
    const content: Inline[] = [{ cite: ['a', 'b'], details: { a: { label: 'page', locator: '12' } }, mode: 'in-text' }];
    expect(toInlines(schema.node('paragraph', null, toInlineNodes(content)))).toEqual(content);
  });
});
