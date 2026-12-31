import type { ArticlePart } from '../document/model';

/**
 * The result of layout: pages of positioned text, rules and images, in points from the top left of the page.
 * Text sits on its baseline. Nothing here knows about React or the DOM, so other outputs can draw the same pages.
 */

export interface Font {
  /** Lookup order; see fonts/catalog.ts. */
  families: readonly string[];
  weight: 400 | 700;
  italic: boolean;
}

/** Text set in one font with even spacing. */
export interface Fragment {
  text: string;
  font: Font;
  size: number;
  /** From the start of the line. */
  x: number;
  /** Baseline shift, negative upwards. */
  dy: number;
  /** Extra space after every character, and after every space character. */
  letterSpacing: number;
  wordSpacing: number;
}

export interface Line {
  fragments: Fragment[];
  width: number;
}

export type PageItem = (
  | { type: 'text'; x: number; y: number; line: Line; color: string; placeholder?: boolean }
  | { type: 'rule'; x: number; y: number; width: number; thickness: number; color: string }
  | { type: 'image'; x: number; y: number; width: number; height: number; resource: string }
) & {
  /** The part of the article this came from, for selecting it from the preview. */
  source?: ArticlePart;
};

export interface Page {
  number: number;
  items: PageItem[];
}

export interface PageSize {
  width: number;
  height: number;
}

export interface LayoutResult {
  size: PageSize;
  pages: Page[];
  /** Index of the page on which each block of the body starts. */
  pageOfBlock: Map<string, number>;
}
