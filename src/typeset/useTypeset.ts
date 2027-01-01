import { useEffect, useRef, useState } from 'react';
import { FontsFailed } from '../fonts/load';
import { useFonts } from '../fonts/local';
import type { Project } from '../project/model';
import { produce, type Produced } from './produce';
import type { Placeholders } from './sheet';

/** Long enough to skip runs between fast keystrokes, short enough to feel live. */
const DELAY_MS = 120;

export interface TypesetState {
  result: Produced | null;
  /** Why the newest state of the article could not be set; the pages of the last good one stay. */
  error: string | null;
  fontsFailed: boolean;
  /** The pages on screen are older than the project. */
  busy: boolean;
}

type Made = Pick<Project, 'id' | 'article' | 'master' | 'adjustments'> & { families: unknown };

/** Sets the project again whenever it changes. The previous pages stay on screen until the new ones are ready. */
export function useTypeset(project: Project | null, placeholders: Placeholders): TypesetState {
  const [state, setState] = useState<Omit<TypesetState, 'busy'> & { made: Made | null }>({ result: null, error: null, fontsFailed: false, made: null });
  const { title, journal, image } = placeholders;
  const shown = useRef<string | undefined>(undefined);
  const { id, article, master, adjustments } = project ?? {};
  const families = useFonts((s) => s.families);

  useEffect(() => {
    if (!project) return;
    let current = true;
    const made = { id: project.id, article: project.article, master: project.master, adjustments: project.adjustments, families };
    const timer = setTimeout(
      () => {
        produce(project, { title, journal, image }, () => current).then(
          (result) => {
            if (!result || !current) return;
            shown.current = project.id;
            setState({ result, error: null, fontsFailed: false, made });
          },
          (error: unknown) => {
            if (!current) return;
            console.warn('Typesetting failed', error);
            setState((s) => ({ result: shown.current === project.id ? s.result : null, error: error instanceof Error ? error.message : String(error), fontsFailed: error instanceof FontsFailed, made }));
          },
        );
      },
      shown.current === project.id ? DELAY_MS : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // The project's name and dates do not change its pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, article, master, adjustments, title, journal, image, families]);

  const { made, ...rest } = state;
  const same = made !== null && made.id === id;
  return {
    result: same ? rest.result : null,
    error: same ? rest.error : null,
    fontsFailed: same && rest.fontsFailed,
    // Fonts are read from storage on the first run, which must not count as a change after it.
    busy: !same || made.article !== article || made.master !== master || made.adjustments !== adjustments || (made.families !== families && shown.current !== undefined && (made.families as ReadonlyMap<string, unknown>).size + families.size > 0),
  };
}
