import { newId } from '../document/model';
import { useT } from '../i18n';
import { FIXED_KINDS, FIXED_PAGES, MAX_FIXED, RANGE, RUNNING_FIELDS, type FixedElement } from '../master/model';
import { useDesigner } from '../state/designer';
import { CheckField, Group, NumberField, SelectField, TextField } from './fields';
import { Icon } from './Icon';
import { Own, useStyle } from './style';

const SIZES: Record<FixedElement['kind'], [number, number]> = { field: [60, 5], logo: [30, 12], 'publisher-logo': [25, 10], rule: [60, 0.3], box: [40, 20] };

export const newFixed = (kind: FixedElement['kind'], x: number, y: number): FixedElement => ({ id: newId(), kind, pages: 'all', x, y, width: SIZES[kind][0], height: SIZES[kind][1], field: kind === 'field' ? 'journal' : 'none', text: '', size: 8, align: 'left', color: kind === 'field' ? 'muted' : 'accent', turned: false });

/** Elements at fixed places. They lie under the text and never move it. */
export function FixedGroup({ open }: { open: boolean }) {
  const t = useT();
  const { style, edit, kind: target } = useStyle();
  const chosenId = useDesigner((s) => s.chosen);
  const choose = (chosen: string | null) => useDesigner.setState({ chosen });
  const { fixed, page } = style;
  const chosen = fixed.find((e) => e.id === chosenId);
  const name = (e: FixedElement) => (e.kind === 'field' ? (e.field === 'text' ? e.text.trim() || t('running.text') : t(`running.${e.field}`)) : t(`fixed.${e.kind}`));
  const change = (key: string, recipe: (e: FixedElement) => void) =>
    edit(`fixed.${chosenId}.${key}`, (s) => {
      const element = s.fixed.find((e) => e.id === chosenId);
      if (element) recipe(element);
    });
  const add = (kind: FixedElement['kind']) => {
    const element = newFixed(kind, page.margins.left, 10);
    edit(`fixed.add.${element.id}`, (s) => void s.fixed.push(element));
    choose(element.id);
  };
  return (
    <Group id="fixed" title={t('fixed.title')} open={open || chosen !== undefined}>
      <p className="field-note">{t('fixed.note')}</p>
      <Own path="fixed" label={t('fixed.title')}>
        <ul className="fixed-list" aria-label={t('fixed.title')}>
          {fixed.map((e) => (
            <li key={e.id}>
              <button type="button" className="outline-item" aria-current={e.id === chosenId || undefined} onClick={() => choose(e.id === chosenId ? null : e.id)}>
                <span className="outline-label">{name(e)}</span>
                <span className="outline-page">{t(`fixed.pages.${e.pages}`)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Own>
      {fixed.length < MAX_FIXED && (
        <div className="btn-row">
          {FIXED_KINDS.map((kind) => (
            <button type="button" key={kind} className="btn btn-small" onClick={() => add(kind)}>
              <Icon name="plus" />
              {t(`fixed.${kind}`)}
            </button>
          ))}
        </div>
      )}
      {chosen && (
        <div className="fixed-form" role="group" aria-label={name(chosen)}>
          <SelectField row label={t('style.pages')} value={chosen.pages} options={FIXED_PAGES.map((value) => ({ value, label: t(`fixed.pages.${value}`) }))} onChange={(v) => change('pages', (e) => void (e.pages = v))} />
          {chosen.kind === 'field' && (
            <>
              <SelectField row label={t('fixed.content')} value={chosen.field} options={RUNNING_FIELDS.filter((f) => f !== 'none').map((value) => ({ value, label: t(`running.${value}`) }))} onChange={(v) => change('field', (e) => void (e.field = v))} />
              {chosen.field === 'text' && <TextField label={t('running.text')} value={chosen.text} onChange={(v) => change('text', (e) => void (e.text = v.slice(0, 300)))} />}
              <NumberField row label={t('props.size')} unit="pt" {...RANGE.smallSize} value={chosen.size} onChange={(v) => change('size', (e) => void (e.size = v))} />
              <SelectField row label={t('props.align')} value={chosen.align} options={(['left', 'center', 'right'] as const).map((value) => ({ value, label: t(`props.align${value === 'left' ? 'Left' : value === 'center' ? 'Center' : 'Right'}`) }))} onChange={(v) => change('align', (e) => void (e.align = v))} />
              <CheckField
                label={t('fixed.turned')}
                checked={chosen.turned}
                onChange={(v) =>
                  change('turned', (e) => {
                    e.turned = v;
                    [e.width, e.height] = [e.height, e.width];
                  })
                }
              />
            </>
          )}
          {chosen.kind !== 'logo' && chosen.kind !== 'publisher-logo' && <SelectField row label={t('style.color')} value={chosen.color} options={(['accent', 'ink', 'muted', 'paper'] as const).map((value) => ({ value, label: t(`style.color.${value}`) }))} onChange={(v) => change('color', (e) => void (e.color = v))} />}
          <div className="field-pair">
            <NumberField label={t('fixed.x')} unit="mm" {...RANGE.placeMm} value={chosen.x} onChange={(v) => change('x', (e) => void (e.x = v))} />
            <NumberField label={t('fixed.y')} unit="mm" {...RANGE.placeMm} value={chosen.y} onChange={(v) => change('y', (e) => void (e.y = v))} />
            <NumberField label={t('props.width')} unit="mm" min={0.1} max={450} step={0.1} value={chosen.width} onChange={(v) => change('width', (e) => void (e.width = v))} />
            <NumberField label={t('props.height')} unit="mm" min={0.1} max={450} step={0.1} value={chosen.height} onChange={(v) => change('height', (e) => void (e.height = v))} />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-small" onClick={() => change('toLeft', (e) => void (e.x = page.margins.left))}>
              {t('fixed.toLeft')}
            </button>
            <button type="button" className="btn btn-small" onClick={() => change('toCenter', (e) => void (e.x = Math.max(0, Math.round((page.width - e.width) * 5) / 10)))}>
              {t('fixed.toCenter')}
            </button>
            <button type="button" className="btn btn-small" onClick={() => change('toRight', (e) => void (e.x = Math.max(0, page.width - page.margins.right - e.width)))}>
              {t('fixed.toRight')}
            </button>
            <button
              type="button"
              className="btn btn-small btn-danger"
              onClick={() => {
                edit(`fixed.remove.${chosen.id}`, (s) => void (s.fixed = s.fixed.filter((e) => e.id !== chosen.id)));
                choose(null);
              }}
            >
              {t('fixed.remove')}
            </button>
          </div>
          {target === 'master' && <p className="field-note">{t('fixed.drag')}</p>}
        </div>
      )}
    </Group>
  );
}
