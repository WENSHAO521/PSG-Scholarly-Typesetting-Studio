/** What the page and the typesetting worker say to each other. All lengths are points, measured from the top left of the page. */

export interface Region {
  /** Label of the part of the article, see partLabel in sheet.ts; `~` starts the name of page furniture. */
  id: string;
  /** Physical page, from 0. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PageInfo {
  width: number;
  height: number;
  /** The printed page number. */
  number: number;
  digest: string;
  empty: boolean;
}
export interface Inspection {
  pages: PageInfo[];
  regions: Region[];
  images: (Region & { pixelWidth: number; pixelHeight: number; /** Drawn from lines, without a resolution. */ vector: boolean })[];
  missing: { id: string; text: string }[];
  fonts: { family: string; name: string }[];
  cut: Region[];
}
/** A run of text as it stands on a page; `y` is its baseline. */
export interface TextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  font: string;
}
export interface PageImage {
  svg: string;
  text: TextItem[];
}
export interface Problem {
  message: string;
  hints: string[];
}
export interface Typeset {
  /** Pages asked for later must come from this same run. */
  run: number;
  inspection: Inspection;
  warnings: Problem[];
  /** Drawings of the first pages, where the request asked for them. */
  pictures?: string[];
}
export interface FontFace {
  family: string;
  fullName: string;
  style: 'normal' | 'italic' | 'oblique';
  weight: number;
  variable: boolean;
  math: boolean;
  embedding: number | null;
  copyright: string;
  license: string;
  coverage: [number, number][];
}
export interface PdfOptions {
  standards: string[];
  /** Physical pages from 1, each range inclusive; empty for all. */
  pages: [number, number][];
  ident: string;
  creator: string;
  timestamp: [number, number, number, number, number, number] | null;
}

/** A font file, or slices of one that the worker joins. */
export type FontData = { name: string } & ({ data: Uint8Array } | { slices: Uint8Array[]; family: string; weight: number });

export interface Pdf {
  data: Uint8Array<ArrayBuffer>;
  /** Of the document that was exported, to compare with the pages on screen. */
  inspection: Inspection;
}

export type Request =
  /** With `pictures`, the first so many pages come back as drawings, and the document on screen stays the current one. */
  | { type: 'typeset'; sheet: string; fonts: FontData[]; images: { path: string; data: Uint8Array }[]; dropped: string[]; pictures?: number }
  | { type: 'page'; run: number; page: number }
  | { type: 'pdf'; sheet: string; fonts: FontData[]; options: PdfOptions }
  | { type: 'bad-images'; paths: string[] }
  | { type: 'fonts'; data: Uint8Array };
export type Reply = { id: number; value: unknown } | {
      id: number;
      error: string;
      /** The engine itself broke down, and only a new worker can go on. */
      broken: boolean;
    };
