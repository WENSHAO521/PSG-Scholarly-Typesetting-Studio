/**
 * Styles that come with the app, from the official CSL repository (src/citation/csl/NOTICE.md). Each is one file that loads when it
 * is first used. `kind` says what a citation looks like, which the interface and the checks need to know before anything is set.
 */
export const STYLES = [
  { id: 'apa', name: 'APA, 7th edition', file: 'apa', kind: 'author-date' },
  { id: 'ama', name: 'AMA, 11th edition', file: 'american-medical-association', kind: 'numeric' },
  { id: 'chicago-author-date', name: 'Chicago, 18th edition, author and date', file: 'chicago-author-date', kind: 'author-date' },
  { id: 'chicago-notes', name: 'Chicago, 18th edition, notes and bibliography', file: 'chicago-shortened-notes-bibliography', kind: 'note' },
  { id: 'harvard', name: 'Harvard (Cite Them Right, 12th edition)', file: 'harvard-cite-them-right', kind: 'author-date' },
  { id: 'vancouver', name: 'Vancouver (NLM, Citing Medicine)', file: 'nlm-citation-sequence', kind: 'numeric' },
  { id: 'ieee', name: 'IEEE', file: 'ieee', kind: 'numeric' },
  { id: 'mla', name: 'MLA, 9th edition', file: 'modern-language-association', kind: 'author-date' },
  { id: 'gb-numeric', name: 'GB/T 7714—2015 顺序编码制', file: 'china-national-standard-gb-t-7714-2015-numeric', kind: 'numeric' },
  { id: 'gb-author-date', name: 'GB/T 7714—2015 著者-出版年制', file: 'china-national-standard-gb-t-7714-2015-author-date', kind: 'author-date' },
  { id: 'gb-note', name: 'GB/T 7714—2015 注释制', file: 'china-national-standard-gb-t-7714-2015-note', kind: 'note' },
] as const;
export type StyleId = (typeof STYLES)[number]['id'];
export type StyleKind = 'author-date' | 'numeric' | 'note';
export const STYLE_IDS = STYLES.map((s) => s.id) as unknown as readonly [StyleId, ...StyleId[]];

/** Characters in a style file of one's own; the largest official ones have about 200,000. */
export const MAX_STYLE_SIZE = 1_000_000;
