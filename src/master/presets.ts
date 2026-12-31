import type { JournalMaster, LayoutStyle } from './model';

/** Built-in starting points. They carry no real journal's identity: editors enter their own under the Master tab. */
const NO_JOURNAL = { title: '', publisher: '', issn: '', eissn: '', website: '' };

const classic: LayoutStyle = {
  page: { size: 'A4', margins: { top: 25, bottom: 24, left: 25, right: 25 } },
  accent: '#1f3a4d',
  fonts: { body: 'source-serif', heading: 'source-serif' },
  title: { size: 19, align: 'center', showType: false },
  abstract: { size: 9.25, inset: 10, rules: false },
  body: { size: 10.5, leading: 1.45, align: 'justify', indent: 1.5, indentAfterHeading: false, paragraphGap: 0 },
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

const modern: LayoutStyle = {
  page: { size: 'A4', margins: { top: 24, bottom: 22, left: 22, right: 22 } },
  accent: '#0f5c63',
  fonts: { body: 'source-serif', heading: 'source-sans' },
  title: { size: 21, align: 'left', showType: false },
  abstract: { size: 9.25, inset: 0, rules: true },
  body: { size: 10, leading: 1.45, align: 'justify', indent: 0, indentAfterHeading: false, paragraphGap: 6 },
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

const eastAsian: LayoutStyle = {
  page: { size: 'A4', margins: { top: 27, bottom: 25, left: 27, right: 27 } },
  accent: '#7a1f1f',
  fonts: { body: 'source-serif', heading: 'source-sans' },
  title: { size: 19, align: 'center', showType: false },
  abstract: { size: 9.5, inset: 8, rules: false },
  body: { size: 10.5, leading: 1.75, align: 'justify', indent: 2, indentAfterHeading: true, paragraphGap: 0 },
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

/** `name` is a fallback; the interface shows a translated name for built-in masters. */
export const PRESETS = [
  { id: 'builtin:classic', name: 'Classic Serif', journal: NO_JOURNAL, style: classic, logo: null },
  { id: 'builtin:modern', name: 'Modern Sans', journal: NO_JOURNAL, style: modern, logo: null },
  { id: 'builtin:east-asian', name: 'East Asian Academic', journal: NO_JOURNAL, style: eastAsian, logo: null },
] as const satisfies readonly JournalMaster[];

export type PresetId = (typeof PRESETS)[number]['id'];
export const isPreset = (id: string): id is PresetId => PRESETS.some((p) => p.id === id);
