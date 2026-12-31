import { describe, expect, it } from 'vitest';
import { affiliations, articleSchema, authorName, countWords, emptyArticle, emptyAuthor, headingNumbers, type Block } from '../src/document/model';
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
    const authors = ['X', 'Y', 'X', ''].map((affiliation, i) => ({ ...emptyAuthor(), id: String(i), affiliation }));
    const { list, indexOf } = affiliations(authors);
    expect(list).toEqual(['X', 'Y']);
    expect([...indexOf]).toEqual([['0', 1], ['1', 2], ['2', 1]]);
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
      expect(sample.body.flatMap((b) => b.content.map((r) => r.text)).join('')).not.toMatch(/[*^~#>]/);
    }
    expect(articleSchema.safeParse({ ...emptyArticle('en'), body: [{ id: 'a', type: 'script', content: [] }] }).success).toBe(false);
  });
});
