import type { Measure } from '../src/layout/measure';

/** Metrics simple enough to reckon by hand: East Asian characters 1 em, everything else half an em. */
export const measure: Measure = (text) => [...text].reduce((sum, char) => sum + (/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60\u3000-\u303f“”‘’…—]/.test(char) && !/[\uac00-\ud7af]/.test(char) ? 1 : 0.5), 0);
