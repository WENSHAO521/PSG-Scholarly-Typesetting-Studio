import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useT, type MessageKey } from '../i18n';
import type { LayoutStyle } from '../master/model';
import { at, restore } from '../master/template';
import { useDesigner, boardBase, type Board } from '../state/designer';
import { useLibrary } from '../state/library';
import { useEditor } from '../state/store';
import type { Project } from '../project/model';
import { CheckField, NumberField, SelectField } from './fields';
import { Icon } from './Icon';

/** The same controls set a master on the drawing board and a single article. Only what they write to, and what they fall back on, differs. */
export interface StyleTarget {
  kind: 'article' | 'master';
  style: LayoutStyle;
  /** What stands in the level above, for everything that can be taken back. */
  base: LayoutStyle;
  edit: (key: string, recipe: (style: LayoutStyle) => void) => void;
}
const Target = createContext<StyleTarget | null>(null);
export const useStyle = () => useContext(Target)!;

export function ArticleStyle({ project, children }: { project: Project; children: ReactNode }) {
  const { style, inherited } = project.master;
  const target = useMemo((): StyleTarget => ({ kind: 'article', style, base: inherited, edit: (key, recipe) => useEditor.getState().edit(`style.${key}`, (draft) => recipe(draft.master.style)) }), [style, inherited]);
  return <Target value={target}>{children}</Target>;
}
export function BoardStyle({ board, children }: { board: Board; children: ReactNode }) {
  const standard = useLibrary((s) => s.standard);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- boardBase() reads the standard itself
  const target = useMemo((): StyleTarget => ({ kind: 'master', style: board.style, base: boardBase(board), edit: (key, recipe) => useDesigner.getState().edit(key, (draft) => recipe(draft.style)) }), [board, standard]);
  return <Target value={target}>{children}</Target>;
}

/** Names of values, so a wrong one does not compile. */
type Paths<T, D extends unknown[] = []> = D['length'] extends 4 ? never : T extends readonly unknown[] ? never : T extends object ? { [K in keyof T & string]: K | `${K}.${Paths<T[K], [...D, 0]>}` }[keyof T & string] : never;
export type StylePath = Paths<LayoutStyle>;

export function setAt(style: LayoutStyle, path: string, value: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  (keys.reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], style) as Record<string, unknown>)[last] = value;
}
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Marks a value that departs from the level above, with the way back beside it. */
export function Own({ path, label, children }: { path: StylePath | StylePath[]; label: string; children: ReactNode }) {
  const t = useT();
  const { style, base, edit, kind } = useStyle();
  const paths = Array.isArray(path) ? path : [path];
  const changed = paths.some((p) => !same(at(style, p), at(base, p)));
  return (
    <div className={`own${changed ? ' is-changed' : ''}`}>
      {children}
      {changed && (
        <button type="button" className="own-reset" aria-label={t('style.reset')} aria-description={label} title={t(kind === 'article' ? 'style.reset.article' : 'style.reset.master')} onClick={() => edit(`reset.${paths.join()}.${Date.now()}`, (s) => paths.forEach((p) => restore(s, base, p)))}>
          <Icon name="undo" />
        </button>
      )}
    </div>
  );
}

export function Num({ path, label, range, unit }: { path: StylePath; label: string; range: { min: number; max: number; step: number }; unit: string }) {
  const { style, edit } = useStyle();
  // Sizes taken over from older projects can have many decimals.
  const value = Math.round((at(style, path) as number) * 1000) / 1000;
  return (
    <Own path={path} label={label}>
      <NumberField row label={label} unit={unit} {...range} value={value} onChange={(v) => edit(path, (s) => setAt(s, path, v))} />
    </Own>
  );
}

export function Tick({ path, label, on = true, off = false }: { path: StylePath; label: string; on?: unknown; off?: unknown }) {
  const { style, edit } = useStyle();
  return (
    <Own path={path} label={label}>
      <CheckField label={label} checked={at(style, path) === on} onChange={(v) => edit(path, (s) => setAt(s, path, v ? on : off))} />
    </Own>
  );
}

/** `names` gives the wording of each choice as the last part of an i18n key. */
export function Choice({ path, label, options }: { path: StylePath; label: string; options: readonly (readonly [value: string | number, key: MessageKey])[] }) {
  const t = useT();
  const { style, edit } = useStyle();
  return (
    <Own path={path} label={label}>
      <SelectField row label={label} value={at(style, path) as string | number} options={options.map(([value, key]) => ({ value, label: t(key) }))} onChange={(v) => edit(path, (s) => setAt(s, path, v))} />
    </Own>
  );
}
