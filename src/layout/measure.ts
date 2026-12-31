import type { Font } from './model';

/** Width of a text at 1 pt. Layout depends on this function only, so tests and other outputs can supply their own metrics. */
export type Measure = (text: string, font: Font) => number;

export const cssFont = (font: Font, size: string) => `${font.italic ? 'italic ' : ''}${font.weight} ${size} ${font.families.map((f) => `"${f}"`).join(', ')}`;

const EM = 100;

/** Measures with the browser's own text shaping. `reset` must be called after new fonts load, because earlier widths came from fallbacks. */
export function canvasMeasure(): { measure: Measure; reset: () => void } {
  const context = document.createElement('canvas').getContext('2d')!;
  context.fontKerning = 'normal';
  context.textRendering = 'geometricPrecision';
  const caches = new Map<string, Map<string, number>>();
  return {
    measure: (text, font) => {
      const css = cssFont(font, `${EM}px`);
      let cache = caches.get(css);
      if (!cache) caches.set(css, (cache = new Map<string, number>()));
      let width = cache.get(text);
      if (width === undefined) {
        context.font = css;
        width = context.measureText(text).width / EM;
        cache.set(text, width);
      }
      return width;
    },
    reset: () => caches.clear(),
  };
}
