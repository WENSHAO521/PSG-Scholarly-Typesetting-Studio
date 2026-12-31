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
  images: (Region & { pixelWidth: number; pixelHeight: number })[];
  missing: { id: string; text: string }[];
  fonts: { family: string; name: string }[];
  cut: Region[];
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

export type Request =
  | { type: 'typeset'; sheet: string; fonts: FontData[]; images: { path: string; data: Uint8Array }[]; dropped: string[] }
  | { type: 'svg'; run: number; page: number }
  | { type: 'pdf'; sheet: string | null; options: PdfOptions }
  | { type: 'fonts'; data: Uint8Array };
export type Reply = { id: number; value: unknown } | { id: number; error: string };
