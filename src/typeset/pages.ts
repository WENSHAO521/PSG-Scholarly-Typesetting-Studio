import { useEffect, useState } from 'react';
import type { PageImage, TextItem } from './protocol';
import { ask } from './typesetter';

/** Pages drawn by the engine, as images the browser can scale without asking again. */

export interface DrawnPage {
  url: string;
  text: string;
}
let run = 0;
let drawn = new Map<number, Promise<DrawnPage | null>>();

function draw(of: number, page: number): Promise<DrawnPage | null> {
  if (of !== run) {
    // Images of the previous run stay usable a little longer: they are on screen until the new ones are ready.
    const old = drawn;
    setTimeout(() => old.forEach((p) => void p.then((d) => d && URL.revokeObjectURL(d.url), () => {})), 15_000);
    drawn = new Map();
    run = of;
  }
  let image = drawn.get(page);
  if (!image) {
    image = ask<PageImage | null>({ type: 'page', run: of, page }).then((answer) => answer && { url: URL.createObjectURL(new Blob([answer.svg], { type: 'image/svg+xml' })), text: linesOf(answer.text) });
    drawn.set(page, image);
  }
  return image;
}

/** What a reader sees, line by line: runs on one baseline belong together unless a column gap lies between them. */
export function linesOf(items: readonly TextItem[]): string {
  let text = '';
  let last: TextItem | undefined;
  for (const item of items) {
    const gap = last ? item.x - (last.x + last.width) : 0;
    const same = last && Math.abs(item.y - last.y) < last.size * 0.45 && gap > -last.size && gap < last.size * 3;
    text += !last ? '' : same ? (gap > last.size * 0.12 && !/\s$/.test(text) ? ' ' : '') : '\n';
    text += item.text;
    last = item;
  }
  return text;
}

/** The newest image of a page that is ready. While a newer one is drawn, the older one stays. */
export function usePage(of: number, page: number): { drawn: DrawnPage | null; current: boolean } {
  const [state, setState] = useState<{ run: number; drawn: DrawnPage } | null>(null);
  useEffect(() => {
    let wanted = true;
    draw(of, page).then(
      (image) => wanted && image && setState({ run: of, drawn: image }),
      (error: unknown) => console.warn('Page not drawn', error),
    );
    return () => {
      wanted = false;
    };
  }, [of, page]);
  return { drawn: state?.drawn ?? null, current: state?.run === of };
}
