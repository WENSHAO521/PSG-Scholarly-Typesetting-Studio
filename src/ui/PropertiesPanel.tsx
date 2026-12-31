import { useRef, useState, type KeyboardEvent } from 'react';
import { eastAsianFamily, FONTS } from '../fonts/catalog';
import { useT } from '../i18n';
import { FONT_IDS, RANGE, RUNNING_FIELDS, type LayoutStyle } from '../master/model';
import type { Project } from '../project/model';
import { useEditor } from '../state/store';
import { useView, type PropertyTab } from '../state/view';
import { CheckField, ColorField, Group, NumberField, SelectField } from './fields';
import { MasterPanel } from './MasterPanel';
import { OriginalPanel } from './OriginalPanel';


export function PropertiesPanel({ project }: { project: Project }) {
  const t = useT();
  const wanted = useView((s) => s.tab);
  const setTab = useView((s) => s.setTab);
  const available: PropertyTab[] = project.origin ? ['layout', 'master', 'original'] : ['layout', 'master'];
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
          </button>
        ))}
      </div>
      <div className="panel-scroll" id="properties-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'layout' && <LayoutPanel project={project} />}
        {tab === 'master' && <MasterPanel project={project} />}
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
  const fonts = FONT_IDS.map((value) => ({ value, label: FONTS[value].family }));
  const running = RUNNING_FIELDS.map((value) => ({ value, label: t(`running.${value}`) }));
  const alignTitle = [
    { value: 'left' as const, label: t('props.alignLeft') },
    { value: 'center' as const, label: t('props.alignCenter') },
  ];
  return (
    <>
      <Group title={t('props.page')}>
        <div className="field is-row">
          <span className="field-label">{t('props.pageSize')}</span>
          <span className="field-static num">A4 · 210 × 297 mm</span>
        </div>
        <p className="group-label">{t('props.margins')}</p>
        <div className="field-pair">
          {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
            <NumberField key={side} label={t(`props.${side}`)} unit="mm" {...RANGE.marginMm} value={style.page.margins[side]} onChange={(v) => editStyle(`margin.${side}`, (s) => void (s.page.margins[side] = v))} />
          ))}
        </div>
      </Group>

      <Group title={t('props.fonts')}>
        <SelectField row label={t('props.bodyFont')} value={style.fonts.body} options={fonts} onChange={(v) => editStyle('font.body', (s) => void (s.fonts.body = v))} />
        <SelectField row label={t('props.headingFont')} value={style.fonts.heading} options={fonts} onChange={(v) => editStyle('font.heading', (s) => void (s.fonts.heading = v))} />
        <div className="field is-row">
          <span className="field-label">{t('props.eastAsianFont')}</span>
          <span className="field-static">{[...new Set([eastAsianFamily(style.fonts.body, project.article.language), eastAsianFamily(style.fonts.heading, project.article.language)])].join(' / ')}</span>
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
