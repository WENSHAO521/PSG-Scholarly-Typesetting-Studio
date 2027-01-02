import type { Band, LayoutStyle } from './model';

/** The PSG Global Standard: what every master starts from. Raise the version whenever a value below changes. */
export const STANDARD_VERSION = 1;

export const NO_BAND: Band = { left: 'none', center: 'none', right: 'none', rule: false };

export const STANDARD_STYLE: LayoutStyle = {
  page: { size: 'A4', width: 210, height: 297, margins: { top: 25, bottom: 24, left: 25, right: 25 }, firstTop: null, facing: false, columns: 1, gutter: 6, backColumns: 'body', balance: true, columnRule: false },
  accent: '#1f3a4d',
  fonts: { body: 'source-serif', heading: 'source-serif', title: null, detail: null },
  title: { size: 19, align: 'left', showType: true, typeStyle: 'text', typeSize: 9, typeColor: 'accent', typeBeside: 'none', leading: 1.28, weight: 700, italic: false, color: 'ink', before: 0, after: 6 },
  authors: { size: 11, noteSize: 8.5, align: 'left', place: 'front', list: 'run', details: 'under', weight: 400, italic: false, color: 'ink', capitals: false },
  front: { layout: 'stack', sideAt: 'left', sideWidth: 46, sideFrom: 'abstract', sideLines: false, over: 'all', dates: 'front', rights: 'front', translations: 'stack', contents: false },
  abstract: { size: 9.25, font: 'body', weight: 400, inset: 0, rules: false, box: false, heading: 'above', headingAlign: 'left', headingSize: null, italic: false, color: 'ink', leading: null, columns: 1, insetAt: 'both', parts: 'line' },
  body: { size: 10.5, leading: 1.45, align: 'justify', indent: 1.5, indentAfterHeading: false, paragraphGap: 0, tracking: 0, wordSpacing: 0, kerning: true, hyphenate: true, keepLines: true, overhang: false, dropCap: 0 },
  headings: {
    numbering: 'decimal',
    endings: 'same',
    h1: { size: 13, weight: 700, italic: false, align: 'left', before: 16, after: 6, color: 'accent', capitals: false, runIn: false },
    h2: { size: 11.5, weight: 700, italic: false, align: 'left', before: 12, after: 4, color: 'ink', capitals: false, runIn: false },
    h3: { size: 10.5, weight: 400, italic: true, align: 'left', before: 10, after: 3, color: 'ink', capitals: false, runIn: false },
  },
  references: { csl: null, numbering: 'brackets', size: 9.25, leading: 1.4, gap: 2, marks: 'brackets', label: 'brackets', font: 'body' },
  notes: { size: 8.5, rule: 'short' },
  captions: { size: 9.25, figureAlign: 'center', tableAlign: 'left', labelColor: 'ink', label: 'plain', capitals: false },
  tables: { size: 9.25, lines: 'three', weight: 0.9, headFill: false },
  equations: { align: 'center', number: 'right' },
  masthead: { show: true, layout: 'left', logoHeight: 12, titleSize: 13, showTitle: true, publisher: false, issn: true, issue: true, doi: true, facts: 'right', rule: 0.75, after: 18 },
  running: { size: 8, color: 'muted', pages: 'plain', text: '', headerGap: 7, footerGap: 6 },
  header: { left: 'authors', center: 'none', right: 'title', rule: true },
  footer: { left: 'none', center: 'page', right: 'none', rule: false },
  first: { header: 'none', footer: 'same', ownHeader: NO_BAND, ownFooter: { left: 'rights', center: 'none', right: 'page', rule: true } },
  even: { own: false, header: NO_BAND, footer: NO_BAND },
  fixed: [],
};
