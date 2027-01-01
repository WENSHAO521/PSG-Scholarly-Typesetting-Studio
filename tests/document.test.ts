import { describe, expect, it } from 'vitest';
import { articleSchema, authorName, blocksText, countWords, emptyArticle, emptyAuthor, numberAffiliations, type Block } from '../src/document/model';
import { brokenReferences, citationText, headingNumbers, listMarkers, numberArticle } from '../src/document/numbering';
import { isValidIssn, isValidOrcid } from '../src/document/identifiers';
import { sampleArticle } from '../src/document/sample';

const heading = (id: string, level: 1 | 2 | 3): Block => ({ id, type: 'heading', level, content: [{ text: id }] });

describe('document model', () => {
  it('orders names by writing system', () => {
    expect(authorName({ familyName: '張', givenName: '三' })).toBe('張三');
    expect(authorName({ familyName: '김', givenName: '하나' })).toBe('김하나');
    expect(authorName({ familyName: 'Curie', givenName: 'Marie' })).toBe('Marie Curie');
    expect(authorName({ familyName: 'Plato', givenName: '' })).toBe('Plato');
  });

  it('numbers headings, restarts below a higher level, and never prints a zero', () => {
    const numbers = headingNumbers([heading('a', 1), heading('b', 2), heading('c', 3), heading('d', 2), heading('e', 1), heading('f', 2)]);
    expect([...numbers.values()]).toEqual(['1', '1.1', '1.1.1', '1.2', '2', '2.1']);
    expect([...headingNumbers([heading('a', 2), heading('b', 1)]).values()]).toEqual(['1.1', '2']);
  });

  it('shares one number between authors of the same affiliation', () => {
    const affiliations = ['x', 'y', 'unused'].map((id) => ({ id, name: id.toUpperCase() }));
    const authors = [['y'], ['x', 'y'], [], ['gone']].map((ids, i) => ({ ...emptyAuthor(), id: String(i), affiliations: ids }));
    const { list, numberOf } = numberAffiliations({ authors, affiliations });
    expect(list.map((a) => a.name)).toEqual(['Y', 'X']);
    expect([...numberOf]).toEqual([['y', 1], ['x', 2]]);
  });

  it('counts words across scripts', () => {
    expect(countWords("It's a well-known fact")).toBe(4);
    expect(countWords('學術排版，2026 年')).toBe(6);
    expect(countWords('한국어 논문 조판')).toBe(3);
    expect(countWords(' \n ')).toBe(0);
  });

  it('checks ORCID and ISSN check digits', () => {
    expect(isValidOrcid('0000-0002-1825-0097')).toBe(true);
    expect(isValidOrcid('https://orcid.org/0000-0002-1694-233X')).toBe(true);
    expect(isValidOrcid('0000-0002-1825-0098')).toBe(false);
    expect(isValidIssn('0317-8471')).toBe(true);
    expect(isValidIssn('2434-561X')).toBe(true);
    expect(isValidIssn('0317-8472')).toBe(false);
  });

  it('accepts its own empty and sample articles and rejects unknown content', () => {
    for (const language of ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const) {
      expect(articleSchema.safeParse(emptyArticle(language)).success).toBe(true);
      const sample = sampleArticle(language);
      expect(articleSchema.safeParse(sample).success).toBe(true);
      // No markup characters may survive the sample's shorthand.
      expect(blocksText(sample.body.filter((b) => b.type !== 'equation'))).not.toMatch(/[*^~#>{}$]/);
      expect(brokenReferences(sample)).toEqual({ missing: 0, unusedNotes: [] });
    }
    const linked = (href: string) => articleSchema.safeParse({ ...emptyArticle('en'), title: [{ text: 'x', href }] }).success;
    expect(['https://example.org/a', 'mailto:a@example.org', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x'].map(linked)).toEqual([true, true, false, false, false]);
    expect(articleSchema.safeParse({ ...emptyArticle('en'), body: [{ id: 'a', type: 'script', content: [] }] }).success).toBe(false);
  });

  it('letters appendices and leaves unnumbered sections out', () => {
    const body: Block[] = [heading('a', 1), { ...heading('b', 1), unnumbered: true }, heading('c', 1), { ...heading('d', 1), appendix: true }, heading('e', 2), heading('f', 1)] as Block[];
    expect([...headingNumbers(body)]).toEqual([['a', '1'], ['c', '2'], ['d', 'A'], ['e', 'A.1'], ['f', 'B']]);
  });

  it('counts list items across levels and restarts where told', () => {
    const li = (id: string, level: number, marker: 'decimal' | 'lower-alpha' | 'lower-roman' | 'bullet', start?: number): Block => ({ id, type: 'listItem', level, marker, content: [], ...(start !== undefined && { start }) });
    const markers = listMarkers([li('a', 1, 'decimal'), li('b', 2, 'lower-alpha'), li('c', 2, 'lower-alpha'), li('d', 1, 'decimal'), li('e', 2, 'lower-alpha'), heading('x', 1), li('f', 1, 'decimal'), li('g', 1, 'decimal', 9), li('h', 1, 'lower-roman'), li('i', 1, 'bullet')]);
    expect([...markers.values()]).toEqual(['1.', '(a)', '(b)', '2.', '(a)', '1.', '9.', '(x)', '•']);
  });

  it('renumbers every mention when things move', () => {
    const article = {
      ...emptyArticle('en'),
      body: [
        { id: 'p', type: 'paragraph', content: [{ xref: 'f2' }, { note: 'n2' }, { xref: 'f1', text: 'the first plot' }, { note: 'n1' }, { xref: 'gone' }, { note: 'n2' }] },
        { id: 'f1', type: 'figure', images: [], caption: [] },
        { id: 's', type: 'figure', images: [], caption: [], label: 'Figure S1' },
        { id: 'f2', type: 'figure', images: [], caption: [] },
        { id: 'e', type: 'equation', tex: 'x' },
      ] as Block[],
      notes: ['n1', 'n2', 'n3'].map((id) => ({ id, kind: 'footnote' as const, content: [] })),
    };
    const numbering = numberArticle(article);
    expect(Object.fromEntries(numbering.labels)).toEqual({ f1: 'Figure 1', s: 'Figure S1', f2: 'Figure 2', e: '(1)' });
    expect(numbering.mentions.get('e')).toBe('Equation (1)');
    expect([...numbering.notes]).toEqual([['n2', 1], ['n1', 2]]);
    expect(brokenReferences(article)).toEqual({ missing: 1, unusedNotes: ['n3'] });
    const swapped = { ...article, body: article.body.toReversed() };
    expect(numberArticle(swapped).mentions.get('f2')).toBe('Figure 1');
  });

  it('writes citations by number or by author and year', () => {
    const references = ['Lee, K. (2024). A.', 'Kim (2019a) B', '王明. 論文. 2021.', 'Rossi 2020', 'Smith 2018'].map((text, i) => ({ id: `r${i + 1}`, content: [{ text }] }));
    const numbering = numberArticle({ ...emptyArticle('en'), references });
    const cite = (ids: string[], style: 'brackets' | 'none' = 'brackets') => citationText(ids, numbering, references, style);
    expect(cite(['r3', 'r1', 'r2', 'r5'])).toBe('[1–3, 5]');
    expect(cite(['r2', 'r1'])).toBe('[1, 2]');
    expect(cite(['r1', 'gone'])).toBe('[1, ??]');
    expect(cite(['r1', 'r2', 'r3'], 'none')).toBe('(Lee, 2024; Kim, 2019a; 王明, 2021)');
  });
});
