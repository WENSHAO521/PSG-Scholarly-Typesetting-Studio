import { useT } from '../i18n';
import type { Adjustment } from '../master/model';
import type { Project } from '../project/model';
import { useEditor } from '../state/store';
import { CheckField, Group, NumberField, SelectField } from './fields';

/** How the selected part of this article is set. Kept beside the article, so its content stays untouched. */
export function AdjustmentGroup({ project }: { project: Project }) {
  const t = useT();
  const selection = useEditor((s) => s.selection);
  const block = typeof selection === 'object' && 'block' in selection ? project.article.body.find((b) => b.id === selection.block) : undefined;
  if (!block) return null;
  const now = project.adjustments[block.id] ?? {};
  const columns = project.master.style.page.columns;
  const change = <K extends keyof Adjustment>(key: K, value: Adjustment[K] | undefined) =>
    useEditor.getState().edit(`adjust.${block.id}.${key}`, (draft) => {
      const next = { ...draft.adjustments[block.id] };
      if (value === undefined) delete next[key];
      else next[key] = value;
      if (Object.keys(next).length) draft.adjustments[block.id] = next;
      else delete draft.adjustments[block.id];
    });
  const isObject = block.type === 'figure' || block.type === 'table';
  return (
    <Group title={t('adjust.title')}>
      <SelectField
        row
        label={t('adjust.break')}
        value={now.breakBefore ?? 'none'}
        options={(['none', ...(columns > 1 ? (['column'] as const) : []), 'page'] as const).map((value) => ({ value, label: t(`adjust.break.${value}`) }))}
        onChange={(v) => change('breakBefore', v === 'none' ? undefined : v)}
      />
      {isObject && <CheckField label={t('adjust.ownPage')} checked={now.ownPage === true} onChange={(v) => change('ownPage', v || undefined)} />}
      {isObject && !now.ownPage && columns > 1 && <CheckField label={t('adjust.span')} checked={now.span === true} onChange={(v) => change('span', v || undefined)} />}
      {isObject && !now.ownPage && !now.span && <CheckField label={t('adjust.float')} checked={now.float === true} onChange={(v) => change('float', v || undefined)} />}
      {block.type === 'figure' && block.images.length > 0 && (
        <>
          <CheckField label={t('adjust.width')} checked={now.width !== undefined} onChange={(v) => change('width', v ? 60 : undefined)} />
          {now.width !== undefined && <NumberField row label={t('props.width')} unit="mm" min={5} max={450} step={1} value={now.width} onChange={(v) => change('width', v)} />}
        </>
      )}
      {block.type === 'heading' && block.level === 1 && columns > 1 && <CheckField label={t('adjust.single')} checked={now.columns === 1} onChange={(v) => change('columns', v ? 1 : undefined)} />}
    </Group>
  );
}
