import type { ListMarker, Mark } from '../document/model';

/**
 * What a Word file contains, in its own order and before anyone decides what it means.
 * structure.ts proposes a role for every block; build.ts turns blocks and roles into an article.
 */

export type SourceInline =
  | {
      text: string;
      marks?: Mark[];
      href?: string;
      /** Bookmark that a cross-reference field points to. */
      bookmark?: string;
      /** Written by a reference manager or by Word's own citation tool; runs of one citation share the number. */
      citation?: number;
    }
  | { math: string; omml: string; display: boolean }
  | { note: string }
  | { picture: number }
  /** Something that cannot be taken over, such as a chart. */
  | { object: string };

export interface SourcePicture {
  /** Content hash of the image, or null when the file does not hold it. */
  resource: string | null;
  name: string;
  alt: string;
  /** Size on the page, in CSS pixels. */
  width: number;
  height: number;
}

export interface SourceList {
  marker: ListMarker;
  level: number;
  value: number;
  /** The number as Word shows it, such as `2.1` or `(a)`; empty for bullets. */
  label: string;
}

export interface SourceCell {
  content: SourceInline[];
  colSpan?: number;
  rowSpan?: number;
  align?: 'left' | 'center' | 'right';
}

export interface SourceTable {
  columns: number[];
  headerRows: number;
  rows: SourceCell[][];
}

/** Text outside the main flow is kept too, and says where it stood. */
export type Place = 'body' | 'text-box' | 'header' | 'footer' | 'comment' | 'contents';

export interface SourceBlock {
  place: Place;
  content: SourceInline[];
  table?: SourceTable;
  /** Word's name of the paragraph style. */
  style: string;
  /** Outline level 1–9 of a heading style, if any. */
  heading: number | null;
  list: SourceList | null;
  align: 'left' | 'center' | 'right' | 'justify';
  /** Largest type size in points. */
  size: number;
  bold: boolean;
  bookmarks: string[];
}

export interface SourceNote {
  id: string;
  kind: 'footnote' | 'endnote';
  content: SourceInline[];
}

export const WARNINGS = [
  'tracked-deletions',
  'tracked-insertions',
  'comments',
  'hidden-text',
  'text-boxes',
  'headers-footers',
  'charts',
  'embedded-objects',
  'old-equations',
  'image-missing',
  'image-external',
  'image-not-drawable',
  'image-too-large',
  'symbol-font',
  'ruby',
  'small-caps',
  'nested-table',
  'math-unknown',
  'list-format',
  'link-dropped',
  'embedded-document',
  'macros',
  'unknown-element',
] as const;
export type WarningCode = (typeof WARNINGS)[number];
export interface SourceWarning {
  code: WarningCode;
  count: number;
  detail: string;
}

export interface Manuscript {
  blocks: SourceBlock[];
  notes: SourceNote[];
  pictures: SourcePicture[];
  warnings: SourceWarning[];
  /** Widest number of text columns used in the manuscript. */
  columns: number;
  /** File properties. Often left over from a template or another author, so they are only shown, never used. */
  properties: { title: string; creator: string };
}

export type ManuscriptProblem = 'not-docx' | 'old-word' | 'damaged' | 'too-large' | 'unsafe' | 'timeout';
export class ManuscriptError extends Error {
  readonly problem: ManuscriptProblem;
  constructor(problem: ManuscriptProblem, detail: string) {
    super(`${problem}: ${detail}`);
    this.name = 'ManuscriptError';
    this.problem = problem;
  }
}

/** Plain text of source content. Formulas count as their TeX; pictures and notes have no text of their own. */
export const sourceText = (content: readonly SourceInline[]) => content.map((run) => ('text' in run ? run.text : 'math' in run ? run.math : '')).join('');
export const blockSourceText = (block: SourceBlock) => (block.table ? block.table.rows.map((row) => row.map((c) => sourceText(c.content)).join('\t')).join('\n') : sourceText(block.content));
export const isBlank = (block: SourceBlock) => !block.table && !block.content.some((run) => !('text' in run) || run.text.trim());
