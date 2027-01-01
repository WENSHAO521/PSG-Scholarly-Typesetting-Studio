import { useRef, useState, type KeyboardEvent } from 'react';
import { eastAsianFamily } from '../fonts/catalog';
import { useFonts } from '../fonts/local';
import { useT } from '../i18n';
import { PAGE_SIZES, PAPER, RANGE, RUNNING_FIELDS, type LayoutStyle } from '../master/model';
import type { Project } from '../project/model';
import { useEditor } from '../state/store';
import { useView, type PropertyTab } from '../state/view';
import { CheckField, ColorField, Group, NumberField, SelectField } from './fields';
import { AdjustmentGroup } from './AdjustmentGroup';
import { CheckBadge, CheckPanel } from './CheckPanel';
import { fontLabel } from './FontsDialog';
import { useUi } from '../state/ui';
import { MasterPanel } from './MasterPanel';
import { OriginalPanel } from './OriginalPanel';


export function PropertiesPanel({ project }: { project: Project }) {
  const t = useT();
  const wanted = useView((s) => s.tab);
  const setTab = useView((s) => s.setTab);
  const available: PropertyTab[] = project.origin ? ['layout', 'master', 'check', 'original'] : ['layout', 'master', 'check'];
  const tab = available.includes(wanted) ? wanted : 'layout';
  const tabs = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const next = available[(available.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : available.length - 1)) % available.length]!;
    setTab(next);
    tabs.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus();
  };
  return (
    <section className="properties" aria-label={t('props.title')}>
      <div className="tabs" role="tablist" aria-label={t('props.title')} ref={tabs} onKeyDown={onKeyDown}>
        {available.map((id) => (
          <button type="button" key={id} id={`tab-${id}`} className="tab" role="tab" aria-selected={tab === id} aria-controls="properties-body" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>
            {t(`props.${id}`)}
            {id === 'check' && <CheckBadge />}
          </button>
        ))}
      </div>
      <div className="panel-scroll" id="properties-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'layout' && <LayoutPanel project={project} />}
        {tab === 'master' && <MasterPanel project={project} />}
        {tab === 'check' && <CheckPanel />}
        {tab === 'original' && <OriginalPanel key={project.id} project={project} />}
      </div>
    </section>
  );
}

const editStyle = (key: string, recipe: (style: LayoutStyle) => void) => useEditor.getState().edit(`style.${key}`, (draft) => recipe(draft.master.style));

function LayoutPanel({ project }: { project: Project }) {
  const t = useT();
  const { style } = project.master;
  const [level, setLevel] = useState<'h1' | 'h2' | 'h3'>('h1');
  const heading = style.headings[level];
  const local = useFonts((s) => s.families);
  const show = useUi((s) => s.show);
  const running = RUNNING_FIELDS.map((value) => ({ value, label: t(`running.${value}`) }));
  const alignTitle = [
    { value: 'left' as const, label: t('props.alignLeft') },
    { value: 'center' as const, label: t('props.alignCenter') },
  ];
  return (
    <>
      <Group title={t('props.page')}>
        <SelectField
          row
          label={t('props.pageSize')}
          value={style.page.size}
          options={PAGE_SIZES.map((value) => ({ value, label: value === 'custom' ? t('props.custom') : `${value === 'Letter' ? 'US Letter' : value} · ${PAPER[value].join(' × ')} mm` }))}
          onChange={(v) =>
            editStyle('page.size', (s) => {
              s.page.size = v;
              if (v !== 'custom') [s.page.width, s.page.height] = PAPER[v];
            })
          }
        />
        {style.page.size === 'custom' && (
          <div className="field-pair">
            {(['width', 'height'] as const).map((side) => (
              <NumberField key={side} label={t(`props.${side}`)} unit="mm" {...RANGE.pageMm} value={style.page[side]} onChange={(v) => editStyle(`page.${side}`, (s) => void (s.page[side] = v))} />
            ))}
          </div>
        )}
        <SelectField row label={t('props.columns')} value={style.page.columns} options={([1, 2, 3] as const).map((value) => ({ value, label: t(`props.columns.${value}`) }))} onChange={(v) => editStyle('page.columns', (s) => void (s.page.columns = v))} />
        {style.page.columns > 1 && (
          <>
            <NumberField row label={t('props.gutter')} unit="mm" {...RANGE.gutterMm} value={style.page.gutter} onChange={(v) => editStyle('page.gutter', (s) => void (s.page.gutter = v))} />
            <CheckField label={t('props.backOne')} checked={style.page.backColumns === 'one'} onChange={(v) => editStyle('page.back', (s) => void (s.page.backColumns = v ? 'one' : 'body'))} />
            <CheckField label={t('props.balance')} checked={style.page.balance} onChange={(v) => editStyle('page.balance', (s) => void (s.page.balance = v))} />
          </>
        )}
        <p className="group-label">{t('props.margins')}</p>
        <div className="field-pair">
          {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
            <NumberField key={side} label={t(`props.${style.page.facing && side === 'left' ? 'inner' : style.page.facing && side === 'right' ? 'outer' : side}`)} unit="mm" {...RANGE.marginMm} value={style.page.margins[side]} onChange={(v) => editStyle(`margin.${side}`, (s) => void (s.page.margins[side] = v))} />
          ))}
        </div>
        <CheckField label={t('props.firstTop')} checked={style.page.firstTop !== null} onChange={(v) => editStyle('page.first', (s) => void (s.page.firstTop = v ? s.page.margins.top : null))} />
        {style.page.firstTop !== null && <NumberField row label={t('props.top')} unit="mm" {...RANGE.marginMm} value={style.page.firstTop} onChange={(v) => editStyle('page.firstTop', (s) => void (s.page.firstTop = v))} />}
        <CheckField label={t('props.facing')} checked={style.page.facing} onChange={(v) => editStyle('page.facing', (s) => void (s.page.facing = v))} />
      </Group>

      <AdjustmentGroup project={project} />

      <Group title={t('props.fonts')}>
        {(['body', 'heading'] as const).map((target) => (
          <div className="field is-row" key={target}>
            <span className="field-label">{t(`props.${target}Font`)}</span>
            <button type="button" className="btn font-button" aria-label={`${t(`props.${target}Font`)}: ${fontLabel(style.fonts[target])}`} onClick={() => show({ kind: 'fonts', for: target })}>
              {fontLabel(style.fonts[target])}
            </button>
          </div>
        ))}
        <div className="field is-row">
          <span className="field-label">{t('props.eastAsianFont')}</span>
          <span className="field-static">{[...new Set([eastAsianFamily(style.fonts.body, project.article.language, local), eastAsianFamily(style.fonts.heading, project.article.language, local)])].join(' / ')}</span>
        </div>
        <ColorField row label={t('props.accent')} value={style.accent} onChange={(v) => editStyle('accent', (s) => void (s.accent = v))} />
      </Group>

      <Group title={t('props.titleGroup')}>
        <NumberField row label={t('props.titleSize')} unit="pt" {...RANGE.titleSize} value={style.title.size} onChange={(v) => editStyle('title.size', (s) => void (s.title.size = v))} />
        <SelectField row label={t('props.align')} value={style.title.align} options={alignTitle} onChange={(v) => editStyle('title.align', (s) => void (s.title.align = v))} />
        <CheckField label={t('props.showType')} checked={style.title.showType} onChange={(v) => editStyle('title.showType', (s) => void (s.title.showType = v))} />
        <NumberField row label={t('props.abstractSize')} unit="pt" {...RANGE.bodySize} value={style.abstract.size} onChange={(v) => editStyle('abstract.size', (s) => void (s.abstract.size = v))} />
        <NumberField row label={t('props.abstractInset')} unit="mm" {...RANGE.abstractInsetMm} value={style.abstract.inset} onChange={(v) => editStyle('abstract.inset', (s) => void (s.abstract.inset = v))} />
        <CheckField label={t('props.abstractRules')} checked={style.abstract.rules} onChange={(v) => editStyle('abstract.rules', (s) => void (s.abstract.rules = v))} />
      </Group>

      <Group title={t('part.references')}>
        <SelectField
          row
          label={t('props.citations')}
          value={style.references.numbering}
          options={[
            { value: 'brackets', label: t('props.citations.brackets') },
            { value: 'none', label: t('props.citations.none') },
          ]}
          onChange={(v) => editStyle('references.numbering', (s) => void (s.references.numbering = v))}
        />
      </Group>

      <Group title={t('props.bodyGroup')}>
        <NumberField row label={t('props.size')} unit="pt" {...RANGE.bodySize} value={style.body.size} onChange={(v) => editStyle('body.size', (s) => void (s.body.size = v))} />
        <NumberField row label={t('props.leading')} unit="×" {...RANGE.leading} value={style.body.leading} onChange={(v) => editStyle('body.leading', (s) => void (s.body.leading = v))} />
        <NumberField row label={t('props.indent')} unit="em" {...RANGE.indentEm} value={style.body.indent} onChange={(v) => editStyle('body.indent', (s) => void (s.body.indent = v))} />
        <NumberField row label={t('props.paragraphGap')} unit="pt" {...RANGE.paragraphGap} value={style.body.paragraphGap} onChange={(v) => editStyle('body.gap', (s) => void (s.body.paragraphGap = v))} />
        <SelectField
          row
          label={t('props.align')}
          value={style.body.align}
          options={[
            { value: 'justify', label: t('props.alignJustify') },
            { value: 'left', label: t('props.alignLeft') },
          ]}
          onChange={(v) => editStyle('body.align', (s) => void (s.body.align = v))}
        />
        <NumberField row label={t('props.tracking')} unit="em" {...RANGE.tracking} value={style.body.tracking} onChange={(v) => editStyle('body.tracking', (s) => void (s.body.tracking = v))} />
        <NumberField row label={t('props.wordSpacing')} unit="em" {...RANGE.wordSpacing} value={style.body.wordSpacing} onChange={(v) => editStyle('body.wordSpacing', (s) => void (s.body.wordSpacing = v))} />
        {(['kerning', 'hyphenate', 'keepLines', 'overhang'] as const).map((key) => (
          <CheckField key={key} label={t(`props.${key}`)} checked={style.body[key]} onChange={(v) => editStyle(`body.${key}`, (s) => void (s.body[key] = v))} />
        ))}
        <CheckField label={t('props.indentAfterHeading')} checked={style.body.indentAfterHeading} onChange={(v) => editStyle('body.indentAfterHeading', (s) => void (s.body.indentAfterHeading = v))} />
      </Group>

      <Group title={t('props.headings')}>
        <CheckField label={t('props.numbering')} checked={style.headings.numbering === 'decimal'} onChange={(v) => editStyle('headings.numbering', (s) => void (s.headings.numbering = v ? 'decimal' : 'none'))} />
        <SelectField row label={t('props.level')} value={level} options={([1, 2, 3] as const).map((n) => ({ value: `h${n}` as const, label: t(`format.heading${n}`) }))} onChange={setLevel} />
        <NumberField row label={t('props.size')} unit="pt" {...RANGE.headingSize} value={heading.size} onChange={(v) => editStyle(`${level}.size`, (s) => void (s.headings[level].size = v))} />
        <SelectField row label={t('props.align')} value={heading.align} options={alignTitle} onChange={(v) => editStyle(`${level}.align`, (s) => void (s.headings[level].align = v))} />
        <NumberField row label={t('props.before')} unit="pt" {...RANGE.headingGap} value={heading.before} onChange={(v) => editStyle(`${level}.before`, (s) => void (s.headings[level].before = v))} />
        <NumberField row label={t('props.after')} unit="pt" {...RANGE.headingGap} value={heading.after} onChange={(v) => editStyle(`${level}.after`, (s) => void (s.headings[level].after = v))} />
        <div className="check-row">
          <CheckField label={t('format.bold')} checked={heading.weight === 700} onChange={(v) => editStyle(`${level}.weight`, (s) => void (s.headings[level].weight = v ? 700 : 400))} />
          <CheckField label={t('format.italic')} checked={heading.italic} onChange={(v) => editStyle(`${level}.italic`, (s) => void (s.headings[level].italic = v))} />
        </div>
      </Group>

      <Group title={t('props.running')}>
        <CheckField label={t('props.masthead')} checked={style.masthead.show} onChange={(v) => editStyle('masthead.show', (s) => void (s.masthead.show = v))} />
        <p className="group-label">{t('props.header')}</p>
        {(['left', 'right'] as const).map((side) => (
          <SelectField key={side} row label={t(`props.${side}`)} value={style.header[side]} options={running} onChange={(v) => editStyle(`header.${side}`, (s) => void (s.header[side] = v))} />
        ))}
        <CheckField label={t('props.headerRule')} checked={style.header.rule} onChange={(v) => editStyle('header.rule', (s) => void (s.header.rule = v))} />
        <p className="group-label">{t('props.footer')}</p>
        {(['left', 'center', 'right'] as const).map((side) => (
          <SelectField key={side} row label={t(`props.${side}`)} value={style.footer[side]} options={running} onChange={(v) => editStyle(`footer.${side}`, (s) => void (s.footer[side] = v))} />
        ))}
      </Group>
    </>
  );
}
