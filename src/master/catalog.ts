import type { ArticleType } from '../document/model';
import type { LayoutStyle } from './model';
import { currentId } from './presets';
import type { Template } from './template';

/** What each built-in master is for, so the library can be searched by subject and kind of article. docs/TEMPLATE_LIBRARY.md gives the reasons. */

export const DISCIPLINES = ['science', 'humanities', 'social', 'medicine', 'engineering', 'arts', 'law', 'politics'] as const;
export type Discipline = (typeof DISCIPLINES)[number];
export const LAYOUTS = ['one', 'two', 'three', 'rail', 'book'] as const;
export type Layout = (typeof LAYOUTS)[number];

interface Purpose {
  disciplines: readonly Discipline[];
  types: readonly ArticleType[];
}
const ALL = DISCIPLINES;
const PURPOSE: Record<string, Purpose> = {
  t01: { disciplines: ['humanities', 'social', 'law', 'politics'], types: ['research', 'review', 'other'] },
  t02: { disciplines: ['science', 'engineering', 'medicine', 'social'], types: ['research', 'review'] },
  t03: { disciplines: ['science', 'medicine'], types: ['research', 'letter'] },
  t04: { disciplines: ['science', 'engineering', 'social'], types: ['research', 'review'] },
  t05: { disciplines: ['humanities', 'arts'], types: ['research', 'review', 'other'] },
  t06: { disciplines: ['social', 'politics'], types: ['research', 'review'] },
  t07: { disciplines: ['science', 'engineering', 'medicine', 'social'], types: ['research', 'review', 'case-report'] },
  t08: { disciplines: ALL, types: ['research', 'review', 'commentary', 'other'] },
  t09: { disciplines: ['medicine'], types: ['research', 'review', 'case-report'] },
  t10: { disciplines: ['engineering', 'science'], types: ['research', 'review'] },
  t11: { disciplines: ['law', 'politics', 'humanities'], types: ['research', 'commentary'] },
  t12: { disciplines: ['arts', 'humanities'], types: ['research', 'review', 'other'] },
  t13: { disciplines: ALL, types: ['review'] },
  t14: { disciplines: ALL, types: ['editorial', 'commentary', 'letter'] },
  t15: { disciplines: ALL, types: ['book-review'] },
  t16: { disciplines: ['science', 'medicine', 'engineering', 'social'], types: ['letter', 'case-report', 'research'] },
  t17: { disciplines: ALL, types: ['correction', 'retraction'] },
  t18: { disciplines: ALL, types: ['research', 'review', 'other'] },
  r01: { disciplines: ['science', 'medicine'], types: ['research', 'review', 'letter'] },
  r02: { disciplines: ['science', 'medicine', 'engineering'], types: ['research'] },
  r03: { disciplines: ['science', 'social'], types: ['research', 'letter'] },
  r04: { disciplines: ['science', 'medicine'], types: ['research', 'review'] },
  r05: { disciplines: ['social', 'engineering'], types: ['research', 'review'] },
  r06: { disciplines: ALL, types: ['research'] },
  r07: { disciplines: ['science', 'engineering', 'social'], types: ['research', 'review'] },
  r08: { disciplines: ['engineering', 'science'], types: ['research', 'review'] },
  r09: { disciplines: ['politics', 'social'], types: ['research', 'review'] },
  r10: { disciplines: ['medicine'], types: ['research', 'review'] },
  r11: { disciplines: ['medicine'], types: ['research', 'review', 'case-report'] },
  r12: { disciplines: ['politics', 'social', 'law'], types: ['research', 'letter'] },
};

/** A master of one's own is for what the built-in one it goes back to is for. Null when it goes back to none. */
export function purposeOf(template: Pick<Template, 'id' | 'basedOn'>, templates: readonly Template[]): Purpose | null {
  const seen = new Set<string>();
  for (let id: string | null = currentId(template.id), based: string | null = template.basedOn; id && !seen.has(id); ) {
    seen.add(id);
    const known = PURPOSE[id.replace('builtin:', '')];
    if (known) return known;
    id = based && currentId(based);
    based = templates.find((m) => m.id === id)?.basedOn ?? null;
  }
  return null;
}

/** The kind of article a master is mainly for, for a sample that shows it at work. */
export const sampleType = (template: Pick<Template, 'id' | 'basedOn'>, templates: readonly Template[]): ArticleType => purposeOf(template, templates)?.types[0] ?? 'research';

/** What the library filters by is read from the design itself, so it also holds for masters of one's own. */
export function layoutsOf({ page, front }: LayoutStyle): Layout[] {
  return [page.columns === 1 ? 'one' : page.columns === 2 ? 'two' : 'three', ...(front.layout === 'rail' ? ['rail' as const] : []), ...(page.width < 185 ? ['book' as const] : [])];
}
