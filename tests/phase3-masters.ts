import type { JournalMaster } from '../src/master/model';
import { migrateMaster } from '../src/project/migrate';

/** The built-in masters of Phase 03, as they were then, brought to the current shape. Many tests know their measures by heart. */
const NO_JOURNAL = { title: '', publisher: '', issn: '', eissn: '', website: '' };

const A4_PAGE = { size: 'A4', width: 210, height: 297, facing: false, columns: 1, gutter: 6, backColumns: 'body', firstTop: null, balance: true } as const;
const FINE = { tracking: 0, wordSpacing: 0, kerning: true, hyphenate: true, keepLines: true, overhang: false } as const;

const classic = {
  page: { ...A4_PAGE, margins: { top: 25, bottom: 24, left: 25, right: 25 } },
  accent: '#1f3a4d',
  fonts: { body: 'source-serif', heading: 'source-serif' },
  title: { size: 19, align: 'center', showType: false },
  abstract: { size: 9.25, inset: 10, rules: false },
  body: { size: 10.5, leading: 1.45, align: 'justify', indent: 1.5, indentAfterHeading: false, paragraphGap: 0, ...FINE },
  headings: {
    numbering: 'decimal',
    h1: { size: 13, weight: 700, italic: false, align: 'left', before: 16, after: 6 },
    h2: { size: 11.5, weight: 700, italic: false, align: 'left', before: 12, after: 4 },
    h3: { size: 10.5, weight: 400, italic: true, align: 'left', before: 10, after: 3 },
  },
  references: { numbering: 'brackets' },
  masthead: { show: true, logoHeight: 12 },
  header: { left: 'authors', right: 'title', rule: true },
  footer: { left: 'none', center: 'page', right: 'none' },
};

const modern = {
  page: { ...A4_PAGE, margins: { top: 24, bottom: 22, left: 22, right: 22 } },
  accent: '#0f5c63',
  fonts: { body: 'source-serif', heading: 'source-sans' },
  title: { size: 21, align: 'left', showType: false },
  abstract: { size: 9.25, inset: 0, rules: true },
  body: { size: 10, leading: 1.45, align: 'justify', indent: 0, indentAfterHeading: false, paragraphGap: 6, ...FINE },
  headings: {
    numbering: 'decimal',
    h1: { size: 13.5, weight: 700, italic: false, align: 'left', before: 16, after: 5 },
    h2: { size: 11.5, weight: 700, italic: false, align: 'left', before: 12, after: 4 },
    h3: { size: 10, weight: 700, italic: false, align: 'left', before: 9, after: 3 },
  },
  references: { numbering: 'brackets' },
  masthead: { show: true, logoHeight: 12 },
  header: { left: 'journal', right: 'issue', rule: true },
  footer: { left: 'doi', center: 'none', right: 'page' },
};

const twoColumn = {
  ...classic,
  page: { ...A4_PAGE, columns: 2, margins: { top: 22, bottom: 22, left: 18, right: 18 } },
  title: { size: 18, align: 'left', showType: true },
  abstract: { size: 9, inset: 0, rules: true },
  body: { size: 9.5, leading: 1.32, align: 'justify', indent: 1.2, indentAfterHeading: false, paragraphGap: 0, ...FINE },
  headings: {
    numbering: 'decimal',
    h1: { size: 11.5, weight: 700, italic: false, align: 'left', before: 12, after: 4 },
    h2: { size: 10, weight: 700, italic: false, align: 'left', before: 9, after: 3 },
    h3: { size: 9.5, weight: 400, italic: true, align: 'left', before: 7, after: 2 },
  },
};

const eastAsian = {
  page: { ...A4_PAGE, margins: { top: 27, bottom: 25, left: 27, right: 27 } },
  accent: '#7a1f1f',
  fonts: { body: 'source-serif', heading: 'source-sans' },
  title: { size: 19, align: 'center', showType: false },
  abstract: { size: 9.5, inset: 8, rules: false },
  body: { size: 10.5, leading: 1.75, align: 'justify', indent: 2, indentAfterHeading: true, paragraphGap: 0, ...FINE },
  headings: {
    numbering: 'none',
    h1: { size: 14, weight: 700, italic: false, align: 'center', before: 18, after: 10 },
    h2: { size: 12, weight: 700, italic: false, align: 'left', before: 12, after: 6 },
    h3: { size: 10.5, weight: 700, italic: false, align: 'left', before: 9, after: 4 },
  },
  references: { numbering: 'brackets' },
  masthead: { show: true, logoHeight: 12 },
  header: { left: 'journal', right: 'title', rule: true },
  footer: { left: 'none', center: 'page', right: 'none' },
};

const MASTERS = { classic, modern, 'two-column': twoColumn, 'east-asian': eastAsian };
export type OldMaster = `builtin:${keyof typeof MASTERS}`;
export const OLD_MASTERS = Object.keys(MASTERS).map((id) => `builtin:${id}` as OldMaster);
export const oldMaster = (id: OldMaster) => migrateMaster({ id, name: id, journal: NO_JOURNAL, style: MASTERS[id.slice(8) as 'classic'], logo: null }) as JournalMaster;
