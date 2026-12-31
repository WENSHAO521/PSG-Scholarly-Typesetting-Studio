import { useEffect, useRef, useState } from 'react';
import { fontsFor, type Characters } from '../fonts/load';
import type { Project } from '../project/model';
import { projectResources } from '../project/model';
import { canDraw } from '../resources/resource';
import { loadResource } from '../storage/db';
import type { Typeset } from './protocol';
import { describe, imageFile, type Placeholders, type Sheet, type SheetOptions } from './sheet';
import { ask, onRestart } from './typesetter';

/** Long enough to skip runs between fast keystrokes, short enough to feel live. */
const DELAY_MS = 120;
/** How often the arrangement of pages may change after seeing the result: front matter or tables that need pages of their own. */
const MAX_ROUNDS = 3;

export interface TypesetState {
  result: Typeset | null;
  /** Why the newest state of the article could not be set; the pages of the last good one stay. */
  error: string | null;
  /** The pages on screen are older than the project. */
  busy: boolean;
}

const imagesSent = new Set<string>();
onRestart(() => imagesSent.clear());

/** Every character in the sheet, split by weight, because each weight of a Chinese or Korean font is a file of its own. */
function characters(sheet: Sheet): Characters {
  const sets = { 400: new Set<string>(), 700: new Set<string>() };
  const walk = (value: unknown, weight: 400 | 700) => {
    if (typeof value === 'string') for (const c of value) sets[weight].add(c);
    else if (Array.isArray(value)) for (const v of value) walk(v, weight);
    else if (value && typeof value === 'object') {
      const own = 'weight' in value ? (value.weight as 400 | 700) : 'bold' in value ? 700 : weight;
      for (const v of Object.values(value)) walk(v, own);
    }
  };
  walk({ sections: sheet.sections, header: sheet.header, footer: sheet.footer, watermark: sheet.watermark }, 400);
  return sets;
}

const names = (order: unknown) => [...new Set((order as (string | { name: string })[]).map((f) => (typeof f === 'string' ? f : f.name)))];

export async function typeset(project: Project, placeholders: Placeholders | null, still: () => boolean = () => true): Promise<{ result: Typeset; sheet: string } | null> {
  const undrawable = new Map<string, string>();
  const images: { path: string; data: Uint8Array }[] = [];
  for (const id of projectResources(project)) {
    if (id === project.origin?.resource) continue;
    const resource = await loadResource(id);
    if (!resource || !canDraw(resource.type)) undrawable.set(id, resource ? resource.type.replace(/^image\//, '').toUpperCase() : (placeholders?.image ?? ''));
    else if (!imagesSent.has(id)) images.push({ path: imageFile(id), data: resource.bytes });
  }
  const options: SheetOptions = { placeholders, watermark: null, undrawable };
  for (let round = 1; ; round += 1) {
    const sheet = describe(project.article, project.master, project.adjustments, options);
    const { body, heading, math } = sheet.fonts as Record<string, unknown>;
    const { fonts, done } = await fontsFor([names(body), names(heading), names(math)], characters(sheet));
    if (!still()) return null;
    const text = JSON.stringify(sheet);
    const result = await ask<Typeset>({ type: 'typeset', sheet: text, fonts, images: round === 1 ? images : [], dropped: [] });
    done();
    images.forEach(({ path }) => imagesSent.add(path.slice(path.lastIndexOf('/') + 1)));
    if (!still()) return null;
    if (round >= MAX_ROUNDS || !rearrange(result, project, options)) return { result, sheet: text };
  }
}

/** Looks for parts that do not fit where they were put. Returns whether the article has to be set again. */
function rearrange({ inspection }: Typeset, project: Project, options: SheetOptions): boolean {
  const { page } = project.master.style;
  if (page.columns === 1) return false;
  const [first] = inspection.pages;
  const bottom = first!.height - (page.margins.bottom * 72) / 25.4;
  let changed = false;
  const front = new Set(['title', 'authors', 'abstract', 'keywords', 'translations', 'publication']);
  if (!options.frontAlone && inspection.regions.some((r) => front.has(r.id) && r.page === 0 && r.y + r.height > bottom - 0.12 * first!.height)) {
    options.frontAlone = true;
    changed = true;
  }
  const long = inspection.regions.filter((r) => r.id.startsWith('block:') && r.y + r.height > bottom + 2 && project.adjustments[r.id.slice(6)]?.span && project.article.body.some((b) => b.type === 'table' && `block:${b.id}` === r.id)).map((r) => r.id.slice(6));
  if (long.length) {
    options.longTables = new Set([...(options.longTables ?? []), ...long]);
    changed = true;
  }
  return changed;
}

/** Sets the project again whenever it changes. The previous pages stay on screen until the new ones are ready. */
export function useTypeset(project: Project | null, placeholders: Placeholders): TypesetState {
  const [state, setState] = useState<{ result: Typeset | null; error: string | null; made: Project | null }>({ result: null, error: null, made: null });
  const { title, journal, image } = placeholders;
  const shown = useRef<string | undefined>(undefined);
  const { id, article, master, adjustments } = project ?? {};

  useEffect(() => {
    if (!project) {
      setState({ result: null, error: null, made: null });
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      typeset(project, { title, journal, image }, () => current).then(
        (done) => {
          if (!done) return;
          shown.current = project.id;
          setState({ result: done.result, error: null, made: project });
        },
        (error: unknown) => {
          if (current) setState((s) => ({ ...s, error: error instanceof Error ? error.message : String(error), made: project }));
        },
      );
    }, shown.current === project.id ? DELAY_MS : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // The project's name and dates do not change its pages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, article, master, adjustments, title, journal, image]);

  const { made } = state;
  return { result: project ? state.result : null, error: state.error, busy: made?.id !== id || made?.article !== article || made?.master !== master || made?.adjustments !== adjustments };
}
