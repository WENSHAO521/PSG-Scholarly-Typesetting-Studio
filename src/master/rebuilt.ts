import type { FixedElement, LayoutStyle } from './model';
import type { Overrides } from './template';

/**
 * Layouts rebuilt from pages that journals have published. The values were measured on the version of record of one article each;
 * docs/TEMPLATE_LIBRARY.md says how. A layout holds no name, mark, colour or font of the journal it was measured on.
 *
 * `reference` tells where a layout comes from. It is shown in the library and never reaches an article.
 */
export interface Reference {
  journal: string;
  publisher: string;
  doi: string;
  year: number;
  /** Where the article was read. */
  read: string;
  measured: Measured;
}
/** In millimetres, and points for type. Sizes of type are those at which our fonts set the same words to the same width. */
export interface Measured {
  page: [width: number, height: number];
  /** From the edge of the page to the text: left or inner, right or outer. */
  sides: [number, number];
  /** Where the text of an ordinary page begins and ends. */
  text?: [number, number];
  columns: number;
  column: number;
  gutter?: number;
  body: number;
  /** From one line of text to the next. */
  pitch: number;
  title: number;
  /** Left out where the article measured has none. */
  abstract?: number;
  references?: number;
}
export interface Rebuilt {
  id: string;
  name: string;
  overrides: Overrides;
  reference: Reference;
}

const fixed = (id: string, change: Partial<FixedElement> & Pick<FixedElement, 'kind' | 'x' | 'y' | 'width' | 'height'>): FixedElement => ({ id, pages: 'all', field: 'none', text: '', size: 8, align: 'left', color: 'accent', turned: false, ...change });
/** Journals whose first page shows no nameplate: the logo stands there once the journal has one, the names stand in small type. */
const quiet = { layout: 'split', showTitle: false, publisher: false, issn: false, issue: false, doi: false, rule: 0, after: 8 } as const;
const none = { left: 'none', center: 'none', right: 'none', rule: false } as const;

export const REBUILT: readonly Rebuilt[] = [
  {
    id: 'r01',
    name: 'PSG-R01 Flagship Research',
    reference: {
      journal: 'Nature', publisher: 'Springer Nature', doi: '10.1038/s41586-024-07335-x', year: 2024, read: 'nature.com',
      measured: { page: [210, 279], sides: [13.9, 12.1], text: [18, 263], columns: 2, column: 89.9, gutter: 4.3, body: 7.86, pitch: 10.78, title: 23.4, abstract: 9.2 },
    },
    overrides: {
      page: { size: 'custom', width: 210, height: 279, columns: 2, gutter: 4.3, margins: { top: 18, bottom: 16, left: 13.9, right: 12.1 }, backColumns: 'body' },
      accent: '#1f4e79',
      fonts: { body: 'source-serif', heading: 'source-serif', detail: 'heros' },
      title: { size: 23.4, leading: 1.18, typeStyle: 'ruled', typeSize: 13, typeColor: 'ink', before: 0, after: 28 },
      authors: { size: 8, noteSize: 7.5, place: 'beside', weight: 700, details: 'foot' },
      front: { layout: 'side', sideWidth: 57.7, sideLines: true, rights: 'front' },
      abstract: { size: 9.2, leading: 1.41, heading: 'none', rules: true, parts: 'run-in' },
      body: { size: 7.86, leading: 1.3715, indent: 1.2 },
      headings: {
        numbering: 'none',
        h1: { size: 11.5, before: 11, after: 2, color: 'ink' },
        h2: { size: 9, before: 10, after: 1 },
        h3: { size: 7.86, weight: 700, italic: false, before: 5, after: 0, runIn: true },
      },
      references: { marks: 'superscript', label: 'points', font: 'detail', size: 6.5, leading: 1.25, gap: 0 },
      notes: { size: 6.25 },
      captions: { size: 7, figureAlign: 'left', label: 'bar' },
      tables: { size: 7, lines: 'rows', weight: 0.5 },
      masthead: quiet,
      running: { size: 7.5, color: 'ink', headerGap: 6, footerGap: 5 },
      header: none,
      footer: { left: 'journal', center: 'issue', right: 'page', rule: false },
      first: { header: 'own', footer: 'same', ownHeader: { left: 'publisher', center: 'none', right: 'issn', rule: false } },
      fixed: [fixed('edge', { kind: 'rule', x: 11.7, y: 18, width: 0.15, height: 245, color: 'muted' })],
    },
  },
  {
    id: 'r02',
    name: 'PSG-R02 Open Research',
    reference: {
      journal: 'Nature Communications', publisher: 'Springer Nature', doi: '10.1038/s41467-024-44706-4', year: 2024, read: 'nature.com',
      measured: { page: [210, 279], sides: [13.9, 12.1], text: [18, 263], columns: 2, column: 89.9, gutter: 4.3, body: 7.55, pitch: 10.74, title: 22.9, abstract: 9.1 },
    },
    overrides: {
      page: { size: 'custom', width: 210, height: 279, columns: 2, gutter: 4.3, margins: { top: 18, bottom: 16, left: 13.9, right: 12.1 } },
      accent: '#0e6e6e',
      fonts: { body: 'source-serif', heading: 'source-serif', detail: 'heros' },
      title: { size: 22.9, leading: 1.23, typeStyle: 'ruled', typeSize: 9.8, typeColor: 'ink', typeBeside: 'doi', before: 0, after: 12 },
      authors: { size: 8.3, noteSize: 7.5, place: 'beside', weight: 700, details: 'foot' },
      front: { layout: 'side', sideWidth: 57.7, sideLines: true, rights: 'foot' },
      abstract: { size: 9.1, leading: 1.54, heading: 'none', rules: true, parts: 'run-in' },
      body: { size: 7.55, leading: 1.4225, indent: 1.2 },
      headings: {
        numbering: 'none',
        h1: { size: 9.5, before: 11, after: 1, color: 'ink' },
        h2: { size: 7.9, before: 9, after: 0 },
        h3: { size: 7.55, weight: 700, italic: false, before: 5, after: 0, runIn: true },
      },
      references: { marks: 'superscript', label: 'points', size: 6.8, leading: 1.28, gap: 0 },
      notes: { size: 6.25 },
      captions: { size: 6.75, figureAlign: 'left', label: 'bar' },
      tables: { size: 6.75, lines: 'rows', weight: 0.5 },
      masthead: quiet,
      running: { size: 7.5, color: 'ink', headerGap: 5, footerGap: 5 },
      header: { left: 'type', center: 'none', right: 'doi', rule: true },
      footer: { left: 'citation', center: 'none', right: 'page', rule: true },
      first: { header: 'own', footer: 'same', ownHeader: { left: 'journal', center: 'publisher', right: 'issn', rule: false } },
    },
  },
  {
    id: 'r03',
    name: 'PSG-R03 Weekly Science',
    reference: {
      journal: 'Science', publisher: 'American Association for the Advancement of Science', doi: '10.1126/science.adg8155', year: 2023, read: 'par.nsf.gov',
      measured: { page: [215.9, 279.3], sides: [13.6, 13.9], text: [20.8, 261.7], columns: 3, column: 59.4, gutter: 5.1, body: 7.62, pitch: 10.76, title: 18.2, abstract: 9.85, references: 7.15 },
    },
    overrides: {
      page: { size: 'custom', width: 215.9, height: 279.3, columns: 3, gutter: 5.1, margins: { top: 20.8, bottom: 17.6, left: 13.6, right: 13.9 }, columnRule: true },
      accent: '#9c2a1f',
      fonts: { body: 'source-serif', heading: 'heros-condensed', detail: 'heros-condensed' },
      title: { size: 18.2, leading: 1.12, typeStyle: 'badge', typeSize: 10, before: 0, after: 4 },
      authors: { size: 9, noteSize: 6.6, details: 'column', weight: 700 },
      front: { over: 'two', dates: 'end', rights: 'foot' },
      abstract: { size: 9.85, font: 'heading', weight: 700, leading: 1.25, heading: 'none', parts: 'run-in' },
      body: { size: 7.62, leading: 1.412, indent: 1.2, dropCap: 4 },
      headings: {
        numbering: 'none',
        h1: { size: 9, before: 10.76, after: 0, color: 'ink' },
        h2: { size: 9, weight: 400, italic: true, before: 8, after: 0 },
        h3: { size: 7.62, before: 5, after: 0, runIn: true },
      },
      references: { marks: 'parentheses', label: 'points', font: 'detail', size: 7.15, leading: 1.2, gap: 0 },
      notes: { size: 6.25 },
      captions: { size: 7.5, figureAlign: 'left', label: 'point' },
      tables: { size: 7.25, lines: 'rows', weight: 0.5 },
      masthead: quiet,
      running: { size: 7.5, color: 'ink', pages: 'total', headerGap: 5, footerGap: 5 },
      header: { left: 'type', center: 'none', right: 'journal', rule: true },
      footer: { left: 'citation', center: 'none', right: 'page', rule: false },
      first: { header: 'own', footer: 'same', ownHeader: { left: 'journal', center: 'publisher', right: 'issn', rule: true } },
    },
  },
  {
    id: 'r04',
    name: 'PSG-R04 Life Sciences',
    reference: {
      journal: 'Cell', publisher: 'Cell Press (Elsevier)', doi: '10.1016/j.cell.2022.04.022', year: 2022, read: 'escholarship.org',
      measured: { page: [212.7, 276], sides: [18.4, 21.1], text: [35.6, 259.2], columns: 2, column: 84.5, gutter: 4.2, body: 8.43, pitch: 10.97, title: 17.96, abstract: 9.62, references: 7.7 },
    },
    overrides: {
      page: { size: 'custom', width: 212.7, height: 276, columns: 2, gutter: 4.2, margins: { top: 35.6, bottom: 16.8, left: 18.4, right: 21.1 }, facing: true },
      accent: '#225c8f',
      fonts: { body: 'heros', heading: 'heros' },
      title: { size: 17.96, leading: 1.15, typeStyle: 'text', typeSize: 10, typeColor: 'ink', before: 0, after: 8 },
      authors: { size: 9.5, noteSize: 7 },
      front: { dates: 'end', rights: 'foot' },
      abstract: { size: 9.62, leading: 1.25, weight: 700, color: 'accent', heading: 'above', headingSize: 8, parts: 'run-in' },
      body: { size: 8.43, leading: 1.301, indent: 0, paragraphGap: 5.5 },
      headings: {
        numbering: 'none',
        h1: { size: 8, before: 14, after: 3, capitals: true, color: 'accent' },
        h2: { size: 8.43, before: 9, after: 0, color: 'accent' },
        h3: { size: 8.43, weight: 400, italic: true, before: 7, after: 0 },
      },
      references: { numbering: 'none', size: 7.7, leading: 1.25, gap: 2 },
      notes: { size: 7 },
      captions: { size: 7.04, figureAlign: 'left', label: 'point' },
      tables: { size: 7.04, lines: 'rows', weight: 0.5 },
      masthead: quiet,
      running: { size: 8, color: 'ink', headerGap: 13, footerGap: 6 },
      header: { left: 'journal', center: 'none', right: 'type', rule: false },
      footer: { left: 'citation', center: 'none', right: 'page', rule: false },
      first: { header: 'own', footer: 'same', ownHeader: { left: 'journal', center: 'publisher', right: 'issn', rule: false } },
      fixed: [fixed('odd', { kind: 'box', pages: 'odd', x: 196.7, y: 14.5, width: 16, height: 12 }), fixed('even', { kind: 'box', pages: 'even', x: 0, y: 14.5, width: 16, height: 12 })],
    },
  },
  {
    id: 'r05',
    name: 'PSG-R05 Management and Projects',
    reference: {
      journal: 'International Journal of Project Management', publisher: 'Elsevier', doi: '10.1016/j.ijproman.2024.102601', year: 2024, read: 'eprints.whiterose.ac.uk',
      measured: { page: [210, 281], sides: [13.2, 13.2], text: [19.6, 263], columns: 2, column: 88.6, gutter: 6.4, body: 8.14, pitch: 10.46, title: 13.5 },
    },
    overrides: {
      page: { size: 'custom', width: 210, height: 281, columns: 2, gutter: 6.4, margins: { top: 19.6, bottom: 18, left: 13.2, right: 13.2 } },
      accent: '#2c4a6b',
      fonts: { body: 'charis', heading: 'charis' },
      title: { size: 13.5, weight: 400, showType: false, leading: 1.3, before: 6, after: 8 },
      authors: { size: 10.5, noteSize: 6.5 },
      front: { layout: 'side', sideWidth: 50, rights: 'foot' },
      abstract: { size: 8, leading: 1.3, heading: 'above', rules: true, parts: 'run-in' },
      body: { size: 8.14, leading: 1.285, indent: 1.5 },
      headings: {
        numbering: 'points',
        h1: { size: 8.14, before: 16, after: 8, color: 'ink' },
        h2: { size: 8.14, weight: 400, italic: true, before: 10, after: 5 },
        h3: { size: 8.14, weight: 400, italic: true, before: 8, after: 2 },
      },
      references: { numbering: 'none', size: 6.5, leading: 1.25, gap: 0 },
      notes: { size: 6.5 },
      captions: { size: 6.5, figureAlign: 'center', label: 'point' },
      tables: { size: 6.4, lines: 'three', weight: 0.5 },
      masthead: { layout: 'center', logoHeight: 16, titleSize: 13, rule: 3, after: 14, publisher: true },
      running: { size: 6.5, color: 'ink', headerGap: 5, footerGap: 6 },
      header: { left: 'authors', center: 'none', right: 'journal', rule: false },
      footer: { left: 'none', center: 'page', right: 'none', rule: false },
      first: { header: 'none', footer: 'same' },
    },
  },
  {
    id: 'r06',
    name: 'PSG-R06 Open Margin',
    reference: {
      journal: 'PLOS ONE', publisher: 'Public Library of Science', doi: '10.1371/journal.pone.0291987', year: 2023, read: 'eprints.whiterose.ac.uk',
      measured: { page: [215.9, 279.4], sides: [70.5, 14], columns: 1, column: 131.4, body: 9.9, pitch: 13.1, title: 18.3, abstract: 9.25 },
    },
    overrides: {
      page: { size: 'custom', width: 215.9, height: 279.4, margins: { top: 26, bottom: 23.4, left: 70.5, right: 14 }, firstTop: 12 },
      accent: '#5a3c86',
      fonts: { body: 'termes', heading: 'heros', detail: 'heros' },
      title: { size: 18.3, weight: 400, leading: 1.25, typeStyle: 'capitals', typeSize: 8, typeColor: 'ink', before: 0, after: 10 },
      authors: { size: 9.5, noteSize: 7, weight: 700 },
      front: { layout: 'rail', sideWidth: 52.6, sideFrom: 'title', rights: 'front' },
      abstract: { size: 9.25, font: 'heading', leading: 1.42, heading: 'above', headingSize: 14 },
      body: { size: 9.9, leading: 1.3232, indent: 1.2 },
      headings: {
        numbering: 'none',
        h1: { size: 12.5, before: 18, after: 3, color: 'ink' },
        h2: { size: 11, before: 13, after: 2 },
        h3: { size: 9.9, weight: 700, italic: false, before: 8, after: 0, runIn: true },
      },
      references: { label: 'points', size: 8.5, leading: 1.3, gap: 3 },
      notes: { size: 8 },
      captions: { size: 7.75, figureAlign: 'left', label: 'point' },
      tables: { size: 7.5, lines: 'grid', weight: 0.5 },
      masthead: { layout: 'split', logoHeight: 9, titleSize: 13, rule: 0.5, after: 42, doi: false, issue: false, publisher: true },
      running: { size: 7, color: 'ink', pages: 'total', headerGap: 7, footerGap: 8 },
      header: { left: 'journal', center: 'none', right: 'title', rule: true },
      footer: { left: 'citation', center: 'none', right: 'page', rule: true },
      first: { header: 'none', footer: 'same' },
    },
  },
  {
    id: 'r07',
    name: 'PSG-R07 Sustainability Studies',
    reference: {
      journal: 'Sustainability', publisher: 'MDPI', doi: '10.3390/su15021075', year: 2023, read: 'eprints.whiterose.ac.uk',
      measured: { page: [210, 297], sides: [58.7, 12.7], columns: 1, column: 138.6, body: 10, pitch: 12.6, title: 18, abstract: 10, references: 9 },
    },
    overrides: {
      page: { margins: { top: 25.7, bottom: 27, left: 58.7, right: 12.7 }, firstTop: 16 },
      accent: '#3a6b35',
      fonts: { body: 'pagella', heading: 'pagella' },
      title: { size: 18, leading: 1.2, typeStyle: 'text', typeSize: 10, typeColor: 'ink', before: 4, after: 8 },
      authors: { size: 10, noteSize: 8, weight: 700 },
      front: { layout: 'rail', sideWidth: 42, rights: 'front' },
      abstract: { size: 10, leading: 1.26, heading: 'run-in' },
      body: { size: 10, leading: 1.26, indent: 2 },
      headings: {
        numbering: 'points',
        h1: { size: 10, before: 12, after: 3, color: 'ink' },
        h2: { size: 10, weight: 400, italic: true, before: 10, after: 3 },
        h3: { size: 10, weight: 400, italic: false, before: 8, after: 3 },
      },
      references: { label: 'points', size: 9, leading: 1.278, gap: 0 },
      notes: { size: 8 },
      captions: { size: 9, figureAlign: 'left', tableAlign: 'left', label: 'point' },
      tables: { size: 9, lines: 'three', weight: 1 },
      masthead: { layout: 'split', logoHeight: 12, titleSize: 15, rule: 0.5, after: 12, doi: false, publisher: true },
      running: { size: 8, color: 'ink', pages: 'total', headerGap: 6, footerGap: 8 },
      header: { left: 'citation', center: 'none', right: 'page', rule: true },
      footer: none,
      first: { header: 'none', footer: 'own', ownFooter: { left: 'citation', center: 'none', right: 'website', rule: true } },
    },
  },
  {
    id: 'r08',
    name: 'PSG-R08 Engineering and Computing',
    reference: {
      journal: 'IEEE Access', publisher: 'IEEE', doi: '10.1109/ACCESS.2024.3415548', year: 2024, read: 'par.nsf.gov',
      measured: { page: [203.2, 276], sides: [12.5, 13.1], text: [21.8, 258], columns: 2, column: 85.2, gutter: 7.2, body: 10, pitch: 12.1, title: 22.2, abstract: 10.45, references: 7.6 },
    },
    overrides: {
      page: { size: 'custom', width: 203.2, height: 276, columns: 2, gutter: 7.2, margins: { top: 21.8, bottom: 18, left: 12.5, right: 13.1 } },
      accent: '#1a5f8a',
      fonts: { body: 'termes', heading: 'heros', title: 'heros-condensed', detail: 'heros' },
      title: { size: 22.2, leading: 1.14, color: 'accent', typeStyle: 'badge', typeSize: 10, before: 4, after: 12 },
      authors: { size: 10.5, noteSize: 6.8, weight: 700, capitals: true },
      front: { dates: 'top', rights: 'foot' },
      abstract: { size: 10.45, leading: 1.16, heading: 'run-in', inset: 27, insetAt: 'right', parts: 'run-in' },
      body: { size: 10, leading: 1.21, indent: 1 },
      headings: {
        numbering: 'roman',
        h1: { size: 8.7, before: 12, after: 2, capitals: true, color: 'accent' },
        h2: { size: 8.7, italic: true, weight: 700, before: 9, after: 1, capitals: true, color: 'ink' },
        h3: { size: 8.7, weight: 400, italic: true, before: 7, after: 1, capitals: true },
      },
      references: { size: 7.6, leading: 1.19, gap: 0 },
      notes: { size: 7.5 },
      captions: { size: 6.75, figureAlign: 'left', label: 'point', labelColor: 'accent', capitals: true },
      tables: { size: 7, lines: 'grid', weight: 0.5 },
      masthead: { layout: 'split', logoHeight: 11, titleSize: 15, rule: 0, after: 10, doi: false, publisher: true },
      running: { size: 7, color: 'ink', headerGap: 5, footerGap: 6 },
      header: { left: 'none', center: 'none', right: 'title', rule: true },
      footer: { left: 'issue', center: 'none', right: 'page', rule: false },
      first: { header: 'none', footer: 'same' },
    },
  },
  {
    id: 'r09',
    name: 'PSG-R09 Public Administration',
    reference: {
      journal: 'Public Management Review', publisher: 'Taylor & Francis', doi: '10.1080/14719037.2023.2222124', year: 2023, read: 'eprints.whiterose.ac.uk',
      measured: { page: [156, 234], sides: [17, 17], text: [18.5, 220.7], columns: 1, column: 122, body: 10.77, pitch: 12.43, title: 13.9, abstract: 9, references: 9.3 },
    },
    overrides: {
      page: { size: 'custom', width: 156, height: 234, margins: { top: 18.5, bottom: 13.3, left: 17, right: 17 }, facing: true },
      accent: '#7a2433',
      fonts: { body: 'eb-garamond', heading: 'source-sans', detail: 'source-sans' },
      title: { size: 13.9, leading: 1.2, color: 'accent', showType: false, before: 12, after: 7 },
      authors: { size: 9.5, noteSize: 7.75 },
      front: { dates: 'front', rights: 'foot' },
      abstract: { size: 9, font: 'heading', leading: 1.25, box: true, inset: 4, heading: 'above', headingSize: 8.5 },
      body: { size: 10.77, leading: 1.154, indent: 1.2 },
      headings: {
        numbering: 'none',
        h1: { size: 10.85, before: 14, after: 4, color: 'accent' },
        h2: { size: 9.3, weight: 700, italic: true, before: 12, after: 3, color: 'accent' },
        h3: { size: 9.3, weight: 400, italic: true, before: 9, after: 2 },
      },
      references: { numbering: 'none', size: 9.3, leading: 1.103, gap: 0 },
      notes: { size: 8.75 },
      captions: { size: 8.25, figureAlign: 'left', tableAlign: 'left', label: 'point', labelColor: 'accent' },
      tables: { size: 8.25, lines: 'three', weight: 0.75 },
      masthead: { layout: 'split', logoHeight: 10, titleSize: 9, rule: 0.5, after: 10, facts: 'under', publisher: true },
      running: { size: 7.75, color: 'ink', headerGap: 4, footerGap: 4 },
      header: { left: 'journal', center: 'none', right: 'page', rule: false },
      footer: none,
      even: { own: true, header: { left: 'page', center: 'none', right: 'authors', rule: false }, footer: none },
      first: { header: 'none', footer: 'none' },
    },
  },
  {
    id: 'r10',
    name: 'PSG-R10 Clinical Medicine',
    reference: {
      journal: 'The Lancet', publisher: 'Elsevier', doi: '10.1016/S0140-6736(24)00685-8', year: 2024, read: 'eprints.whiterose.ac.uk',
      measured: { page: [210, 282], sides: [12.8, 42], text: [45.3, 265.7], columns: 2, column: 75.5, gutter: 4.2, body: 7.68, pitch: 11.04, title: 16.5, abstract: 7.6 },
    },
    overrides: {
      page: { size: 'custom', width: 210, height: 282, columns: 2, gutter: 4.2, margins: { top: 45.3, bottom: 16.3, left: 12.8, right: 42 }, facing: true },
      accent: '#a3322c',
      fonts: { body: 'source-serif', heading: 'source-sans', detail: 'source-sans' },
      title: { size: 16.5, leading: 1.15, showType: false, before: 0, after: 6 },
      authors: { size: 8.25, noteSize: 6, italic: true, color: 'accent', details: 'beside' },
      front: { layout: 'rail', sideWidth: 27, sideFrom: 'title', rights: 'front' },
      abstract: { size: 7.6, leading: 1.4, weight: 700, heading: 'above', headingSize: 9, parts: 'run-in' },
      body: { size: 7.68, leading: 1.4375, indent: 1.2 },
      headings: {
        numbering: 'none',
        h1: { size: 9, before: 11, after: 0, color: 'accent' },
        h2: { size: 8, before: 8, after: 0, color: 'ink' },
        h3: { size: 7.68, before: 5, after: 0 },
      },
      references: { marks: 'superscript', label: 'points', font: 'detail', size: 6.5, leading: 1.3, gap: 0 },
      notes: { size: 6.25 },
      captions: { size: 7, figureAlign: 'left', label: 'point', labelColor: 'accent' },
      tables: { size: 6.9, lines: 'rows', weight: 0.5, headFill: true },
      masthead: quiet,
      running: { size: 6.9, color: 'ink', headerGap: 25.5, footerGap: 5 },
      header: { left: 'type', center: 'none', right: 'none', rule: false },
      footer: { left: 'website', center: 'issue', right: 'page', rule: false },
      first: { header: 'own', footer: 'same', ownHeader: { left: 'journal', center: 'publisher', right: 'issn', rule: false } },
      fixed: [fixed('line', { kind: 'rule', x: 10, y: 36, width: 190, height: 0.35 }), fixed('odd', { kind: 'box', pages: 'odd', x: 195.8, y: 0, width: 4.3, height: 16.4 }), fixed('even', { kind: 'box', pages: 'even', x: 9.9, y: 0, width: 4.3, height: 16.4 })],
    },
  },
  {
    id: 'r11',
    name: 'PSG-R11 Open Medicine',
    reference: {
      journal: 'BMJ Open', publisher: 'BMJ', doi: '10.1136/bmjopen-2024-087464', year: 2024, read: 'eprints.whiterose.ac.uk',
      measured: { page: [210, 281], sides: [14.1, 14.3], text: [17.3, 262.3], columns: 2, column: 87.3, gutter: 7, body: 10.05, pitch: 12, title: 22, abstract: 7.76 },
    },
    overrides: {
      page: { size: 'custom', width: 210, height: 281, columns: 2, gutter: 7, margins: { top: 17.3, bottom: 18.7, left: 14.1, right: 14.3 } },
      accent: '#14618c',
      fonts: { body: 'source-serif', heading: 'heros-condensed', title: 'pagella', detail: 'heros-condensed' },
      title: { size: 22, leading: 1.12, color: 'accent', showType: false, before: 0, after: 9 },
      authors: { size: 10, noteSize: 7.25 },
      front: { layout: 'side', sideWidth: 33, sideFrom: 'title', rights: 'front' },
      abstract: { size: 7.76, font: 'heading', leading: 1.28, heading: 'above', columns: 2, parts: 'run-in' },
      body: { size: 10.05, leading: 1.194, indent: 1 },
      headings: {
        numbering: 'none',
        h1: { size: 9.2, before: 12, after: 0, capitals: true, color: 'accent' },
        h2: { size: 9.2, before: 9, after: 0, color: 'accent' },
        h3: { size: 9.2, weight: 400, italic: true, before: 7, after: 0 },
      },
      references: { marks: 'superscript', label: 'points', font: 'detail', size: 8.2, leading: 1.232, gap: 0 },
      notes: { size: 7 },
      captions: { size: 7.25, figureAlign: 'left', labelColor: 'accent' },
      tables: { size: 7, lines: 'rows', weight: 0.5, headFill: true },
      masthead: quiet,
      running: { size: 7, color: 'ink', headerGap: 5, footerGap: 6 },
      header: none,
      footer: { left: 'citation', center: 'none', right: 'page', rule: true },
      first: { header: 'none', footer: 'same' },
      fixed: [
        fixed('bar', { kind: 'box', x: 14.1, y: 7.3, width: 181.6, height: 6 }),
        fixed('name', { kind: 'field', field: 'journal', x: 16, y: 8.6, width: 88, height: 4, size: 8, color: 'paper' }),
        fixed('issn', { kind: 'field', field: 'issn', x: 105.7, y: 8.6, width: 88, height: 4, size: 8, align: 'right', color: 'paper' }),
      ],
    },
  },
  {
    id: 'r12',
    name: 'PSG-R12 Political Science',
    reference: {
      journal: 'American Political Science Review', publisher: 'Cambridge University Press', doi: '10.1017/S0003055422000612', year: 2023, read: 'cambridge.org',
      measured: { page: [209.3, 279.4], sides: [22, 16.6], text: [18.1, 257.6], columns: 2, column: 82, gutter: 6.7, body: 11.5, pitch: 11, title: 17.85, abstract: 10.43 },
    },
    overrides: {
      page: { size: 'custom', width: 209.3, height: 279.4, columns: 2, gutter: 6.7, margins: { top: 18.1, bottom: 21.8, left: 22, right: 16.6 }, facing: true },
      accent: '#2b3f5c',
      fonts: { body: 'termes', heading: 'heros-condensed', detail: 'termes' },
      title: { size: 17.85, leading: 1.15, showType: false, before: 4, after: 5 },
      authors: { size: 15.4, noteSize: 8, list: 'lines', details: 'column', capitals: true },
      front: { dates: 'end', rights: 'foot' },
      abstract: { size: 10.43, leading: 1.2, italic: true, inset: 10, heading: 'none', parts: 'run-in' },
      // The face there is wider than ours, and its lines stand closer than ours can: 11 on 11 comes closest.
      body: { size: 11, leading: 1, indent: 1.2, dropCap: 3 },
      headings: {
        numbering: 'none',
        h1: { size: 11.5, before: 14, after: 5, capitals: true, color: 'ink' },
        h2: { size: 11, before: 11, after: 4 },
        h3: { size: 10, weight: 400, italic: true, before: 9, after: 3 },
      },
      references: { numbering: 'none', size: 8, leading: 1.13, gap: 0 },
      notes: { size: 8 },
      captions: { size: 8.5, figureAlign: 'left', label: 'point' },
      tables: { size: 8, lines: 'three', weight: 0.75 },
      masthead: { layout: 'split', logoHeight: 9, titleSize: 9, rule: 0, after: 8, facts: 'under', publisher: true },
      running: { size: 8, color: 'ink', headerGap: 4, footerGap: 6 },
      header: { left: 'none', center: 'none', right: 'title', rule: true },
      footer: { left: 'none', center: 'none', right: 'page', rule: false },
      first: { header: 'none', footer: 'same' },
    },
  },
];

export type Compared = 'page' | 'sides' | 'text' | 'columns' | 'column' | 'gutter' | 'body' | 'pitch' | 'title' | 'abstract' | 'references';
const shown = (n: number) => String(Math.round(n * 100) / 100);

/** What was measured beside what a layout sets now, so changes to a copy show as well. */
export function compare({ measured: m }: Reference, { page, body, title, abstract, references }: LayoutStyle): { key: Compared; measured: string; set: string }[] {
  const { margins } = page;
  const column = (page.width - margins.left - margins.right - page.gutter * (page.columns - 1)) / page.columns;
  const mm = (...values: number[]) => `${values.map(shown).join(' / ')} mm`;
  const pt = (n: number) => `${shown(n)} pt`;
  const rows: [Compared, string, string][] = [
    ['page', mm(...m.page), mm(page.width, page.height)],
    ['sides', mm(...m.sides), mm(margins.left, margins.right)],
    ...(m.text ? [['text', mm(...m.text), mm(margins.top, page.height - margins.bottom)] as [Compared, string, string]] : []),
    ['columns', String(m.columns), String(page.columns)],
    ['column', mm(m.column), mm(column)],
    ...(m.gutter ? [['gutter', mm(m.gutter), mm(page.gutter)] as [Compared, string, string]] : []),
    ['body', pt(m.body), pt(body.size)],
    ['pitch', pt(m.pitch), pt(body.size * body.leading)],
    ['title', pt(m.title), pt(title.size)],
    ...(m.abstract ? [['abstract', pt(m.abstract), pt(abstract.size)] as [Compared, string, string]] : []),
    ...(m.references ? [['references', pt(m.references), pt(references.size)] as [Compared, string, string]] : []),
  ];
  return rows.map(([key, measured, set]) => ({ key, measured, set }));
}
