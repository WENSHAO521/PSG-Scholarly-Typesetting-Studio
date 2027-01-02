import type { FixedElement } from './model';
import { STANDARD_STYLE } from './standard';
import { applyOverrides, differences, type Overrides, type Template } from './template';

/**
 * The masters that come with the app. Each is set up for one kind of article and states only how it departs from the group standard.
 * They carry no journal's identity: names, ISSN and logos come from a journal profile or from the editor.
 */

const fixed = (id: string, change: Partial<FixedElement> & Pick<FixedElement, 'kind' | 'x' | 'y' | 'width' | 'height'>): FixedElement => ({ id, pages: 'all', field: 'none', text: '', size: 8, align: 'left', color: 'accent', turned: false, ...change });

const template = (id: string, name: string, overrides: Overrides): Template => ({ id: `builtin:${id}`, name, description: '', version: 1, updatedAt: 0, basedOn: null, overrides: differences(STANDARD_STYLE, applyOverrides(STANDARD_STYLE, overrides)), logo: null, publisherLogo: null });

/** Names are fallbacks; the interface shows translated ones. */
export const PRESETS: readonly Template[] = [
  // A book page for long reading: centred front matter, wide margins that change sides, page numbers outside.
  template('a01', 'A01 Classical Single Column', {
    page: { margins: { top: 28, bottom: 30, left: 30, right: 34 }, facing: true, firstTop: 24 },
    accent: '#3a2e28',
    fonts: { body: 'eb-garamond', heading: 'eb-garamond' },
    title: { size: 22, align: 'center', showType: false, weight: 400, before: 10, after: 8 },
    authors: { size: 12, align: 'center' },
    front: { dates: 'end', rights: 'foot' },
    abstract: { size: 10, inset: 12, headingAlign: 'center' },
    body: { size: 11.5, leading: 1.38, indent: 1.5, overhang: true },
    headings: {
      h1: { size: 13, weight: 400, align: 'center', before: 20, after: 8, capitals: true, color: 'ink' },
      h2: { size: 12, weight: 400, italic: true, before: 14, after: 5 },
      h3: { size: 11.5, before: 10, after: 3 },
    },
    references: { size: 10 },
    notes: { size: 9.5 },
    captions: { size: 10, tableAlign: 'center' },
    tables: { size: 10 },
    masthead: { layout: 'center', rule: 0.5, after: 14 },
    running: { size: 9 },
    header: { left: 'authors', right: 'page', rule: false },
    footer: { center: 'none' },
    even: { own: true, header: { left: 'page', center: 'none', right: 'title', rule: false } },
    first: { footer: 'own', ownFooter: { left: 'none', center: 'page', right: 'none', rule: false } },
  }),
  // Two columns with the publication details beside the abstract.
  template('a02', 'A02 Modern Double Column', {
    page: { columns: 2, gutter: 7, margins: { top: 23, bottom: 21, left: 17, right: 17 } },
    accent: '#0f5c63',
    fonts: { heading: 'source-sans' },
    title: { size: 20, after: 7 },
    front: { layout: 'side', sideWidth: 46, rights: 'front' },
    abstract: { size: 9 },
    body: { size: 9.5, leading: 1.32, indent: 1.2 },
    headings: { h1: { size: 11.5, before: 12, after: 4 }, h2: { size: 10, before: 9, after: 3 }, h3: { size: 9.5, before: 7, after: 2 } },
    references: { size: 8.25, leading: 1.32, gap: 1 },
    notes: { size: 7.75 },
    captions: { size: 8.25, figureAlign: 'left', labelColor: 'accent' },
    tables: { size: 8.25 },
    masthead: { layout: 'split', rule: 2, after: 14 },
    header: { left: 'journal', right: 'issue' },
    footer: { left: 'doi', center: 'none', right: 'page' },
  }),
  // Footnotes and long arguments: large footnotes under a full rule, author and year, sections without numbers.
  template('a03', 'A03 Humanities and Social Sciences', {
    page: { margins: { top: 26, bottom: 26, left: 32, right: 32 } },
    accent: '#6b2737',
    title: { size: 21, showType: false, before: 6, after: 8 },
    authors: { size: 11.5 },
    front: { dates: 'end' },
    abstract: { size: 9.75, inset: 6, heading: 'run-in' },
    body: { size: 11, leading: 1.55, indent: 2, overhang: true },
    headings: {
      numbering: 'none',
      h1: { size: 14, before: 22, after: 8 },
      h2: { size: 12, weight: 400, italic: true, before: 15, after: 5 },
      h3: { size: 11, weight: 700, italic: false, before: 11, after: 3 },
    },
    references: { numbering: 'none', size: 10, leading: 1.45, gap: 3 },
    notes: { size: 9.25, rule: 'full' },
    captions: { size: 9.5, figureAlign: 'left' },
    tables: { size: 9.75, weight: 0.6 },
    masthead: { rule: 0.5, after: 24 },
    header: { left: 'title', right: 'page' },
    footer: { left: 'journal', center: 'none', right: 'issue' },
  }),
  // Structured abstract on a tinted ground, references numbered, tables with a line under every row.
  template('a04', 'A04 Medical and Life Sciences', {
    page: { columns: 2, gutter: 6, margins: { top: 22, bottom: 22, left: 16, right: 16 }, backColumns: 'body' },
    accent: '#0b4f8a',
    fonts: { body: 'source-serif', heading: 'source-sans' },
    title: { size: 18, typeStyle: 'badge', color: 'accent', after: 6 },
    authors: { size: 10.5, noteSize: 8 },
    front: { rights: 'foot' },
    abstract: { size: 9, box: true, inset: 4 },
    body: { size: 9.25, leading: 1.34, indent: 0, paragraphGap: 4 },
    headings: {
      numbering: 'none',
      h1: { size: 11, before: 12, after: 3, capitals: true },
      h2: { size: 10, before: 9, after: 2, color: 'accent' },
      h3: { size: 9.25, weight: 700, italic: false, before: 7, after: 2 },
    },
    references: { size: 8, leading: 1.3, gap: 1 },
    notes: { size: 7.5 },
    captions: { size: 8, figureAlign: 'left', labelColor: 'accent' },
    tables: { size: 8, lines: 'rows', weight: 1, headFill: true },
    masthead: { layout: 'band', rule: 0, after: 12 },
    header: { left: 'journal', right: 'doi' },
    footer: { left: 'issue', center: 'none', right: 'page', rule: true },
    running: { pages: 'total' },
  }),
  // Formulas and figures: a wide single column, equations set off to the left, captions beside the margin.
  template('a05', 'A05 Science and Engineering', {
    page: { margins: { top: 24, bottom: 22, left: 24, right: 24 } },
    accent: '#22304f',
    fonts: { heading: 'source-sans' },
    title: { size: 20, after: 8 },
    front: { layout: 'side', sideWidth: 42 },
    abstract: { size: 9.25, rules: true },
    body: { size: 10, leading: 1.42, indent: 0, paragraphGap: 6 },
    headings: { h1: { size: 13, before: 16, after: 4, color: 'ink' }, h2: { size: 11.5, before: 12, after: 3 }, h3: { size: 10, weight: 700, italic: false, before: 9, after: 2 } },
    references: { size: 8.75, leading: 1.36, gap: 2 },
    notes: { size: 8.25 },
    captions: { size: 8.75, figureAlign: 'left' },
    tables: { size: 8.75, lines: 'grid', weight: 0.5, headFill: true },
    equations: { align: 'left', number: 'right' },
    masthead: { layout: 'split', rule: 1, after: 14 },
    header: { left: 'authors', right: 'abbreviation' },
    footer: { left: 'doi', center: 'none', right: 'page' },
  }),
  // A short opinion piece: big headline, no numbers, the author's details at the end, a coloured edge on the first page.
  template('a06', 'A06 Editorial and Commentary', {
    page: { margins: { top: 26, bottom: 26, left: 42, right: 30 }, firstTop: 30 },
    accent: '#a33b20',
    fonts: { heading: 'source-sans' },
    title: { size: 28, before: 8, after: 10, color: 'accent' },
    authors: { size: 12, noteSize: 8.5, place: 'end' },
    front: { dates: 'none', rights: 'foot' },
    abstract: { size: 12, heading: 'run-in' },
    body: { size: 11, leading: 1.55, align: 'left', indent: 0, paragraphGap: 8, hyphenate: false },
    headings: { numbering: 'none', h1: { size: 14, before: 18, after: 4 }, h2: { size: 12, before: 12, after: 3 }, h3: { size: 11, weight: 700, italic: false } },
    references: { size: 9, gap: 2 },
    notes: { size: 9 },
    masthead: { rule: 0, after: 20, issn: false },
    header: { left: 'type', right: 'title', rule: false },
    footer: { left: 'journal', center: 'none', right: 'page' },
    fixed: [fixed('edge', { kind: 'box', pages: 'first', x: 0, y: 0, width: 14, height: 297 }), fixed('side', { kind: 'rule', pages: 'later', x: 30, y: 26, width: 0.3, height: 245 })],
  }),
  // The work reviewed stands first, in two columns on a smaller page-like measure; the reviewer signs at the end.
  template('a07', 'A07 Book Review', {
    page: { columns: 2, gutter: 8, margins: { top: 26, bottom: 24, left: 22, right: 22 } },
    accent: '#4a5a2b',
    fonts: { body: 'eb-garamond', heading: 'eb-garamond' },
    title: { size: 20, align: 'center', weight: 400, before: 4, after: 6 },
    authors: { size: 11, align: 'center', place: 'end' },
    front: { dates: 'none', rights: 'foot' },
    abstract: { size: 10, rules: true, heading: 'run-in' },
    body: { size: 11, leading: 1.32, indent: 1.3 },
    headings: { numbering: 'none', h1: { size: 12, align: 'center', weight: 400, before: 12, after: 4, capitals: true }, h2: { size: 11.5, weight: 400, italic: true, before: 9, after: 3 }, h3: { size: 11 } },
    references: { numbering: 'none', size: 9.5, leading: 1.3, gap: 1 },
    notes: { size: 9 },
    captions: { size: 9.5 },
    tables: { size: 9.5 },
    masthead: { layout: 'center', rule: 0.5, after: 12, doi: false },
    running: { size: 9, pages: 'dashes' },
    header: { left: 'none', center: 'type', right: 'none' },
    footer: { center: 'page' },
  }),
  // A notice: framed first page, the article concerned on top, no abstract to speak of, no numbering.
  template('a08', 'A08 Correction and Retraction Notice', {
    page: { margins: { top: 30, bottom: 28, left: 30, right: 30 } },
    accent: '#8c1d18',
    fonts: { body: 'source-sans', heading: 'source-sans' },
    title: { size: 16, typeStyle: 'badge', before: 4, after: 8 },
    authors: { size: 10 },
    front: { dates: 'front', rights: 'front' },
    abstract: { size: 10 },
    body: { size: 10.5, leading: 1.55, align: 'left', indent: 0, paragraphGap: 8, hyphenate: false },
    headings: { numbering: 'none', h1: { size: 12, before: 14, after: 3 }, h2: { size: 11, before: 10, after: 2 }, h3: { size: 10.5, weight: 700, italic: false } },
    references: { size: 9, gap: 3 },
    masthead: { layout: 'left', rule: 3, after: 20 },
    header: { left: 'type', right: 'doi' },
    footer: { left: 'issue', center: 'none', right: 'page', rule: true },
    fixed: [fixed('top', { kind: 'box', x: 0, y: 0, width: 210, height: 4 }), fixed('foot', { kind: 'box', x: 0, y: 293, width: 210, height: 4 })],
  }),
  // Titles and abstracts in several languages side by side, and room for scripts that need wider lines.
  template('a09', 'A09 Multilingual Article', {
    page: { margins: { top: 27, bottom: 25, left: 26, right: 26 } },
    accent: '#4b3b78',
    fonts: { heading: 'source-sans' },
    title: { size: 19, align: 'center', after: 6 },
    authors: { align: 'center' },
    front: { translations: 'columns', dates: 'end' },
    abstract: { size: 9, rules: true },
    body: { size: 10.5, leading: 1.7, indent: 2, indentAfterHeading: true },
    headings: { numbering: 'none', h1: { size: 14, align: 'center', before: 18, after: 8 }, h2: { size: 12, before: 12, after: 5 }, h3: { size: 10.5, weight: 700, italic: false, before: 9, after: 4 } },
    references: { size: 9.25, leading: 1.5, gap: 2 },
    notes: { size: 8.75 },
    masthead: { layout: 'center', after: 14 },
    header: { left: 'journal', right: 'title' },
    footer: { left: 'issue', center: 'page', right: 'doi' },
  }),
];

export const isPreset = (id: string) => id.startsWith('builtin:');
export const preset = (id: string): Template => PRESETS.find((p) => p.id === id) ?? PRESETS[0]!;
