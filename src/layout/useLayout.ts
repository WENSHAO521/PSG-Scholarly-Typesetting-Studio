import { useEffect, useRef, useState } from 'react';
import { ensureFonts, prepareFonts } from '../fonts/load';
import type { Project } from '../project/model';
import { layoutArticle, LineCache, type Placeholders } from './compose';
import { canvasMeasure } from './measure';
import type { LayoutResult } from './model';

/** Long enough to skip layouts between fast keystrokes, short enough to feel live. */
const DELAY_MS = 90;
const MAX_ROUNDS = 4;

export interface LayoutState {
  layout: LayoutResult | null;
  missingCharacters: string[];
  fontsFailed: boolean;
  /** The pages on screen are older than the project: a layout is running or its fonts are loading. */
  busy: boolean;
}

type Shown = Omit<LayoutState, 'busy'> & Partial<Pick<Project, 'article' | 'master'>>;
const NOTHING: Shown = { layout: null, missingCharacters: [], fontsFailed: false };

/** Lays the project out again whenever it changes. The previous pages stay on screen until the new ones are ready. */
export function useLayout(project: Project | null, placeholders: Placeholders): LayoutState {
  const [state, setState] = useState<Shown>(NOTHING);
  const engine = useRef<{ measure: ReturnType<typeof canvasMeasure>; cache: LineCache } | null>(null);
  const article = project?.article;
  const master = project?.master;
  const { title, journal, image } = placeholders;
  const projectId = project?.id;
  const shownProject = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!article || !master) {
      setState(NOTHING);
      return;
    }
    let current = true;
    const run = async () => {
      engine.current ??= { measure: canvasMeasure(), cache: new LineCache() };
      const { measure, cache } = engine.current;
      await prepareFonts([master.style.fonts.body, master.style.fonts.heading], article.language);
      // Loading a font can change line breaks and so bring in new characters (a hyphen, a folio): settle within a few rounds.
      for (let round = 0; round < MAX_ROUNDS && current; round++) {
        const layout = layoutArticle(article, master, measure.measure, { title, journal, image }, cache);
        const report = await ensureFonts(layout);
        if (report.changed) reset(measure, cache);
        if (!current) return;
        if (report.changed && !report.failed && round < MAX_ROUNDS - 1) continue;
        shownProject.current = projectId;
        setState({ layout, missingCharacters: report.missing, fontsFailed: report.failed, article, master });
        return;
      }
    };
    const delay = shownProject.current === projectId ? DELAY_MS : 0;
    const timer = setTimeout(() => void run().catch((error: unknown) => console.error('Layout failed', error)), delay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [article, master, title, journal, image, projectId]);

  const { article: shownArticle, master: shownMaster, ...shown } = state;
  return { ...shown, busy: article !== shownArticle || master !== shownMaster };
}

function reset(measure: ReturnType<typeof canvasMeasure>, cache: LineCache) {
  measure.reset();
  cache.clear();
}
