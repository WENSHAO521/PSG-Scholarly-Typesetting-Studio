import { useState } from 'react';
import { eastAsianFamily } from '../fonts/catalog';
import { useFonts } from '../fonts/local';
import type { ArticleLanguage } from '../document/model';
import { useT, type MessageKey } from '../i18n';
import { PAGE_SIZES, PAPER, RANGE, RUNNING_FIELDS, type LayoutStyle } from '../master/model';
import { at } from '../master/template';
import { railOf } from '../typeset/sheet';
import { STYLES } from '../citation/list';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { CheckField, ColorField, Group, NumberField, SelectField, TextField } from './fields';
import { FixedGroup } from './FixedGroup';
import { fontLabel } from './FontsDialog';
import { Choice, Num, Own, setAt, Tick, useStyle, type StylePath } from './style';

const ALIGN = [['left', 'props.alignLeft'], ['center', 'props.alignCenter']] as const;
const TINT = [['ink', 'style.color.ink'], ['accent', 'style.color.accent']] as const;
const WEIGHT = [[400, 'style.weight.regular'], [700, 'style.weight.bold']] as const;

/** Every decision about the look of a page. `children` go after the page settings. */
export function StylePanel({ language, children }: { language: ArticleLanguage; children?: React.ReactNode }) {
  const { kind } = useStyle();
  const master = kind === 'master';
  return (
    <>
      <PageGroup />
      {children}
      <FontGroup language={language} />
      <MastheadGroup open={master} />
      <FrontGroup />
      <BodyGroup />
      <HeadingGroup />
      <ObjectGroup open={master} />
      <NotesGroup open={master} />
      <RunningGroup />
      <FixedGroup open={master} />
    </>
  );
}

/** A number that can also follow another one. */
function MaybeNum({ path, label, range, unit, start }: { path: StylePath; label: string; range: { min: number; max: number; step: number }; unit: string; start: number }) {
  const { style, edit } = useStyle();
  const value = at(style, path) as number | null;
  return (
    <Own path={path} label={label}>
      <CheckField label={label} checked={value !== null} onChange={(v) => edit(path, (s) => setAt(s, path, v ? start : null))} />
      {value !== null && <NumberField row label={label} unit={unit} {...range} value={value} onChange={(v) => edit(path, (s) => setAt(s, path, v))} />}
    </Own>
  );
}

function PageGroup() {
  const t = useT();
  const { style, edit } = useStyle();
  const { page } = style;
  const text = page.width - page.margins.left - page.margins.right;
  const column = (text - page.gutter * (page.columns - 1)) / page.columns;
  return (
    <Group id="page" title={t('props.page')}>
      <Own path={['page.size', 'page.width', 'page.height']} label={t('props.pageSize')}>
        <SelectField
          row
          label={t('props.pageSize')}
          value={page.size}
          options={PAGE_SIZES.map((value) => ({ value, label: value === 'custom' ? t('props.custom') : `${value === 'Letter' ? 'US Letter' : value} ${PAPER[value].join('×')}` }))}
          onChange={(v) =>
            edit('page.size', (s) => {
              s.page.size = v;
              if (v !== 'custom') [s.page.width, s.page.height] = PAPER[v];
            })
          }
        />
      </Own>
      {page.size === 'custom' && (
        <div className="field-pair">
          {(['width', 'height'] as const).map((side) => (
            <NumberField key={side} label={t(`props.${side}`)} unit="mm" {...RANGE.pageMm} value={page[side]} onChange={(v) => edit(`page.${side}`, (s) => void (s.page[side] = v))} />
          ))}
        </div>
      )}
      <Choice path="page.columns" label={t('props.columns')} options={[[1, 'props.columns.1'], [2, 'props.columns.2'], [3, 'props.columns.3']]} />
      {page.columns > 1 && (
        <>
          <Num path="page.gutter" label={t('props.gutter')} range={RANGE.gutterMm} unit="mm" />
          <NumberField
            row
            label={t('style.columnWidth')}
            hint={t('style.columnWidth.hint')}
            unit="mm"
            min={Math.ceil(((text - RANGE.gutterMm.max * (page.columns - 1)) / page.columns) * 10) / 10}
            max={Math.floor(((text - RANGE.gutterMm.min * (page.columns - 1)) / page.columns) * 10) / 10}
            step={0.5}
            value={Math.round(column * 10) / 10}
            onChange={(v) => edit('page.gutter', (s) => void (s.page.gutter = Math.min(RANGE.gutterMm.max, Math.max(RANGE.gutterMm.min, Math.round(((text - v * page.columns) / (page.columns - 1)) * 100) / 100))))}
          />
          <Tick path="page.backColumns" label={t('props.backOne')} on="one" off="body" />
          <Tick path="page.balance" label={t('props.balance')} />
          <Tick path="page.columnRule" label={t('style.columnRule')} />
        </>
      )}
      <Own path="page.margins" label={t('props.margins')}>
        <p className="group-label">{t('props.margins')}</p>
        <div className="field-pair">
          {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
            <NumberField key={side} label={t(`props.${page.facing && side === 'left' ? 'inner' : page.facing && side === 'right' ? 'outer' : side}`)} unit="mm" {...RANGE.marginMm} value={page.margins[side]} onChange={(v) => edit(`margin.${side}`, (s) => void (s.page.margins[side] = v))} />
          ))}
        </div>
      </Own>
      <Own path="page.firstTop" label={t('props.firstTop')}>
        <CheckField label={t('props.firstTop')} checked={page.firstTop !== null} onChange={(v) => edit('page.first', (s) => void (s.page.firstTop = v ? s.page.margins.top : null))} />
        {page.firstTop !== null && <NumberField row label={t('props.top')} unit="mm" {...RANGE.marginMm} value={page.firstTop} onChange={(v) => edit('page.firstTop', (s) => void (s.page.firstTop = v))} />}
      </Own>
      <Tick path="page.facing" label={t('props.facing')} />
    </Group>
  );
}

function FontGroup({ language }: { language: ArticleLanguage }) {
  const t = useT();
  const { style, edit } = useStyle();
  const local = useFonts((s) => s.families);
  const show = useUi((s) => s.show);
  return (
    <Group id="fonts" title={t('props.fonts')}>
      {(['body', 'heading'] as const).map((target) => (
        <Own key={target} path={`fonts.${target}`} label={t(`props.${target}Font`)}>
          <div className="field is-row">
            <span className="field-label">{t(`props.${target}Font`)}</span>
            <button
              type="button"
              className="btn font-button"
              aria-label={`${t(`props.${target}Font`)}: ${fontLabel(style.fonts[target])}`}
              onClick={() => show({ kind: 'fonts', title: t(`props.${target}Font`), chosen: style.fonts[target], choose: (font) => edit(`font.${target}`, (s) => void (s.fonts[target] = font)) })}
            >
              {fontLabel(style.fonts[target])}
            </button>
          </div>
        </Own>
      ))}
      {(['title', 'detail'] as const).map((target) => {
        const label = t(`style.font.${target}`);
        const own = style.fonts[target];
        return (
          <Own key={target} path={`fonts.${target}`} label={label}>
            <CheckField label={label} checked={own !== null} onChange={(v) => edit(`font.${target}`, (s) => void (s.fonts[target] = v ? s.fonts.heading : null))} />
            {own !== null && (
              <div className="field is-row">
                <span className="field-label">{t('props.fonts')}</span>
                <button type="button" className="btn font-button" aria-label={`${label}: ${fontLabel(own)}`} onClick={() => show({ kind: 'fonts', title: label, chosen: own, choose: (font) => edit(`font.${target}`, (s) => void (s.fonts[target] = font)) })}>
                  {fontLabel(own)}
                </button>
              </div>
            )}
          </Own>
        );
      })}
      <div className="field is-row">
        <span className="field-label">{t('props.eastAsianFont')}</span>
        <span className="field-static">{[...new Set([eastAsianFamily(style.fonts.body, language, local), eastAsianFamily(style.fonts.heading, language, local)])].join(' / ')}</span>
      </div>
      <Own path="accent" label={t('props.accent')}>
        <ColorField row label={t('props.accent')} value={style.accent} onChange={(v) => edit('accent', (s) => void (s.accent = v))} />
      </Own>
    </Group>
  );
}

function MastheadGroup({ open }: { open: boolean }) {
  const t = useT();
  const { style } = useStyle();
  return (
    <Group id="masthead" title={t('style.masthead')} open={open}>
      <Tick path="masthead.show" label={t('props.masthead')} />
      {style.masthead.show && (
        <>
          <Choice path="masthead.layout" label={t('style.arrangement')} options={[['left', 'style.masthead.left'], ['split', 'style.masthead.split'], ['center', 'style.masthead.center'], ['band', 'style.masthead.band']]} />
          {style.masthead.layout === 'split' && <Choice path="masthead.facts" label={t('style.masthead.facts')} options={[['right', 'props.right'], ['under', 'style.masthead.facts.under']]} />}
          <Tick path="masthead.showTitle" label={t('style.masthead.title')} />
          <Num path="masthead.titleSize" label={t('style.masthead.titleSize')} range={RANGE.headingSize} unit="pt" />
          <Num path="masthead.logoHeight" label={t('master.logoHeight')} range={RANGE.logoHeightMm} unit="mm" />
          <Tick path="masthead.publisher" label={t('style.masthead.publisher')} />
          <Tick path="masthead.issn" label={t('style.masthead.issn')} />
          <Tick path="masthead.issue" label={t('style.masthead.issue')} />
          <Tick path="masthead.doi" label={t('style.masthead.doi')} />
          <Num path="masthead.rule" label={t('style.ruleWidth')} range={RANGE.ruleWidth} unit="pt" />
          <Num path="masthead.after" label={t('props.after')} range={RANGE.titleGap} unit="pt" />
        </>
      )}
    </Group>
  );
}

function FrontGroup() {
  const t = useT();
  const { style } = useStyle();
  return (
    <Group id="front" title={t('props.titleGroup')}>
      <Num path="title.size" label={t('props.titleSize')} range={RANGE.titleSize} unit="pt" />
      <Num path="title.leading" label={t('props.leading')} range={RANGE.titleLeading} unit="×" />
      <Choice path="title.align" label={t('props.align')} options={ALIGN} />
      <Choice path="title.weight" label={t('style.weight')} options={WEIGHT} />
      <Tick path="title.italic" label={t('style.italic')} />
      <Choice path="title.color" label={t('style.color')} options={TINT} />
      <Num path="title.before" label={t('props.before')} range={RANGE.titleGap} unit="pt" />
      <Num path="title.after" label={t('props.after')} range={RANGE.titleGap} unit="pt" />
      <Tick path="title.showType" label={t('props.showType')} />
      {style.title.showType && <Choice path="title.typeStyle" label={t('style.typeStyle')} options={[['text', 'style.typeStyle.text'], ['badge', 'style.typeStyle.badge'], ['capitals', 'style.typeStyle.capitals'], ['ruled', 'style.typeStyle.ruled']]} />}
      {style.title.showType && (
        <>
          <Num path="title.typeSize" label={t('style.typeSize')} range={RANGE.smallSize} unit="pt" />
          <Choice path="title.typeColor" label={t('style.typeColor')} options={TINT} />
          {style.title.typeStyle === 'ruled' && <Choice path="title.typeBeside" label={t('style.typeBeside')} options={FIELDS} />}
        </>
      )}
      <p className="group-label">{t('part.authors')}</p>
      <Num path="authors.size" label={t('style.authorSize')} range={RANGE.bodySize} unit="pt" />
      <Num path="authors.noteSize" label={t('style.affiliationSize')} range={RANGE.smallSize} unit="pt" />
      <Choice path="authors.align" label={t('style.authorAlign')} options={ALIGN} />
      <Choice path="authors.place" label={t('style.authorPlace')} options={[['front', 'style.place.front'], ...(style.front.layout === 'side' ? [['beside', 'style.place.beside'] as const] : []), ['end', 'style.place.end']]} />
      <Choice path="authors.list" label={t('style.authors.list')} options={[['run', 'style.authors.list.run'], ['lines', 'style.authors.list.lines']]} />
      {style.authors.place !== 'end' && <Choice path="authors.details" label={t('style.authors.details')} options={[['under', 'style.authors.details.under'], ['beside', 'style.authors.details.beside'], ['foot', 'style.authors.details.foot'], ['column', 'style.authors.details.column']]} />}
      <Choice path="authors.weight" label={t('style.weight')} options={WEIGHT} />
      <Choice path="authors.color" label={t('style.color')} options={TINT} />
      <div className="check-row">
        <Tick path="authors.italic" label={t('format.italic')} />
        <Tick path="authors.capitals" label={t('style.capitals')} />
      </div>
      <p className="group-label">{t('part.abstract')}</p>
      <Choice path="abstract.font" label={t('style.abstract.font')} options={[['body', 'props.bodyFont'], ['heading', 'props.headingFont']]} />
      <Choice path="abstract.weight" label={t('style.weight')} options={WEIGHT} />
      <Num path="abstract.size" label={t('props.abstractSize')} range={RANGE.bodySize} unit="pt" />
      <MaybeNum path="abstract.leading" label={t('style.abstract.leading')} range={RANGE.leading} unit="×" start={style.body.leading} />
      <Choice path="abstract.color" label={t('style.color')} options={TINT} />
      <Tick path="abstract.italic" label={t('style.italic')} />
      <Choice path="abstract.columns" label={t('props.columns')} options={[[1, 'props.columns.1'], [2, 'props.columns.2']]} />
      <Num path="abstract.inset" label={t('props.abstractInset')} range={RANGE.abstractInsetMm} unit="mm" />
      {style.abstract.inset > 0 && <Choice path="abstract.insetAt" label={t('style.insetAt')} options={[['both', 'style.insetAt.both'], ['right', 'props.right']]} />}
      <Choice path="abstract.heading" label={t('style.abstractHeading')} options={[['above', 'style.abstractHeading.above'], ['run-in', 'style.abstractHeading.runIn'], ['none', 'style.place.none']]} />
      <MaybeNum path="abstract.headingSize" label={t('style.abstract.headingSize')} range={RANGE.headingSize} unit="pt" start={style.abstract.size} />
      <Choice path="abstract.parts" label={t('style.parts')} options={[['line', 'style.abstractHeading.above'], ['run-in', 'style.abstractHeading.runIn']]} />
      <Choice path="abstract.headingAlign" label={t('style.headingAlign')} options={ALIGN} />
      <Tick path="abstract.rules" label={t('props.abstractRules')} />
      <Tick path="abstract.box" label={t('style.abstractBox')} />
      <p className="group-label">{t('style.imprint')}</p>
      <Choice path="front.layout" label={t('style.arrangement')} options={[['stack', 'style.front.stack'], ['side', 'style.front.side'], ['rail', 'style.front.rail']]} />
      {style.front.layout === 'rail' && railOf(style) === null && <p className="field-note">{t('style.front.rail.hint')}</p>}
      {style.front.layout === 'side' && <Choice path="front.sideAt" label={t('style.sideAt')} options={[['left', 'style.sideAt.left'], ['right', 'style.sideAt.right']]} />}
      {style.front.layout !== 'stack' && (
        <>
          <Num path="front.sideWidth" label={t('style.sideWidth')} range={RANGE.sideMm} unit="mm" />
          <Choice path="front.sideFrom" label={t('style.sideFrom')} options={[['abstract', 'part.abstract'], ['title', 'props.titleGroup']]} />
          <Tick path="front.sideLines" label={t('style.sideLines')} />
        </>
      )}
      {style.page.columns === 3 && <Tick path="front.over" label={t('style.front.over')} on="two" off="all" />}
      <Choice path="front.dates" label={t('style.dates')} options={[['front', 'style.place.front'], ['top', 'style.place.top'], ['end', 'style.place.end'], ['none', 'style.place.none']]} />
      <Choice path="front.rights" label={t('style.rights')} options={[['front', 'style.place.front'], ['foot', 'style.place.foot'], ['none', 'style.place.none']]} />
      <Choice path="front.translations" label={t('part.translations')} options={[['stack', 'style.translations.stack'], ['columns', 'style.translations.columns']]} />
      <Tick path="front.contents" label={t('style.contents')} />
    </Group>
  );
}

function BodyGroup() {
  const t = useT();
  return (
    <Group id="body" title={t('props.bodyGroup')}>
      <Num path="body.size" label={t('props.size')} range={RANGE.bodySize} unit="pt" />
      <Num path="body.leading" label={t('props.leading')} range={RANGE.leading} unit="×" />
      <Num path="body.indent" label={t('props.indent')} range={RANGE.indentEm} unit="em" />
      <Num path="body.paragraphGap" label={t('props.paragraphGap')} range={RANGE.paragraphGap} unit="pt" />
      <Choice path="body.align" label={t('props.align')} options={[['justify', 'props.alignJustify'], ['left', 'props.alignLeft']]} />
      <Num path="body.tracking" label={t('props.tracking')} range={RANGE.tracking} unit="em" />
      <Num path="body.wordSpacing" label={t('props.wordSpacing')} range={RANGE.wordSpacing} unit="em" />
      <Num path="body.dropCap" label={t('style.dropCap')} range={RANGE.dropCap} unit="" />
      {(['kerning', 'hyphenate', 'keepLines', 'overhang', 'indentAfterHeading'] as const).map((key) => (
        <Tick key={key} path={`body.${key}`} label={t(`props.${key}`)} />
      ))}
    </Group>
  );
}

function HeadingGroup() {
  const t = useT();
  const [level, setLevel] = useState<'h1' | 'h2' | 'h3'>('h1');
  const path = <K extends string>(key: K) => `headings.${level}.${key}` as StylePath;
  return (
    <Group id="headings" title={t('props.headings')}>
      <Choice path="headings.numbering" label={t('props.numbering')} options={[['none', 'style.place.none'], ['decimal', 'style.numbering.decimal'], ['points', 'style.numbering.points'], ['roman', 'style.numbering.roman']]} />
      <SelectField row label={t('props.level')} value={level} options={([1, 2, 3] as const).map((n) => ({ value: `h${n}` as const, label: t(`format.heading${n}`) }))} onChange={setLevel} />
      <Num path={path('size')} label={t('props.size')} range={RANGE.headingSize} unit="pt" />
      <Choice path={path('align')} label={t('props.align')} options={ALIGN} />
      <Choice path={path('color')} label={t('style.color')} options={TINT} />
      <Num path={path('before')} label={t('props.before')} range={RANGE.headingGap} unit="pt" />
      <Num path={path('after')} label={t('props.after')} range={RANGE.headingGap} unit="pt" />
      <div className="check-row">
        <Tick path={path('weight')} label={t('format.bold')} on={700} off={400} />
        <Tick path={path('italic')} label={t('format.italic')} />
        <Tick path={path('capitals')} label={t('style.capitals')} />
        <Tick path={path('runIn')} label={t('style.abstractHeading.runIn')} />
      </div>
      <Tick path="headings.endings" label={t('style.endings')} on="same" off="bold" />
    </Group>
  );
}

function ObjectGroup({ open }: { open: boolean }) {
  const t = useT();
  const lines: [LayoutStyle['tables']['lines'], MessageKey][] = [['three', 'style.tables.three'], ['rows', 'style.tables.rows'], ['grid', 'style.tables.grid']];
  return (
    <Group id="objects" title={t('style.objects')} open={open}>
      <Num path="captions.size" label={t('style.captionSize')} range={RANGE.smallSize} unit="pt" />
      <Choice path="captions.figureAlign" label={t('style.figureAlign')} options={ALIGN} />
      <Choice path="captions.tableAlign" label={t('style.tableAlign')} options={ALIGN} />
      <Choice path="captions.labelColor" label={t('style.labelColor')} options={TINT} />
      <Choice path="captions.label" label={t('style.captionLabel')} options={[['plain', 'style.captionLabel.plain'], ['point', 'style.captionLabel.point'], ['bar', 'style.captionLabel.bar']]} />
      <Tick path="captions.capitals" label={t('style.captionCapitals')} />
      <p className="group-label">{t('style.tables')}</p>
      <Num path="tables.size" label={t('style.tableSize')} range={RANGE.smallSize} unit="pt" />
      <Choice path="tables.lines" label={t('style.tables.lines')} options={lines} />
      <Num path="tables.weight" label={t('style.ruleWidth')} range={RANGE.tableRule} unit="pt" />
      <Tick path="tables.headFill" label={t('style.tables.headFill')} />
      <p className="group-label">{t('style.equations')}</p>
      <Choice path="equations.align" label={t('props.align')} options={ALIGN} />
      <Choice path="equations.number" label={t('style.equationNumber')} options={[['right', 'props.right'], ['left', 'props.left']]} />
    </Group>
  );
}

function NotesGroup({ open }: { open: boolean }) {
  const t = useT();
  const { style, edit, kind } = useStyle();
  const custom = useEditor((s) => (kind === 'article' ? s.project?.master.journal.customStyle?.title : undefined));
  return (
    <Group id="references" title={t('style.notes')} open={open}>
      <Own path="references.csl" label={t('references.style')}>
        <SelectField row label={t('references.style')} value={style.references.csl ?? ''} options={[{ value: '', label: t('references.style.none') }, ...STYLES.map((s) => ({ value: s.id as string, label: s.name as string })), ...(custom || style.references.csl === 'custom' ? [{ value: 'custom', label: custom ?? t('journal.customStyle') }] : [])]} onChange={(v) => edit('references.csl', (s) => setAt(s, 'references.csl', v || null))} />
      </Own>
      {!style.references.csl && <Choice path="references.numbering" label={t('props.citations')} options={[['brackets', 'props.citations.brackets'], ['none', 'props.citations.none']]} />}
      {!style.references.csl && style.references.numbering === 'brackets' && (
        <>
          <Choice path="references.marks" label={t('style.marks')} options={[['brackets', 'style.marks.brackets'], ['superscript', 'style.marks.superscript'], ['parentheses', 'style.marks.parentheses']]} />
          <Choice path="references.label" label={t('style.referenceLabel')} options={[['brackets', 'style.marks.brackets'], ['points', 'style.marks.points']]} />
        </>
      )}
      <Choice path="references.font" label={t('style.referenceFont')} options={[['body', 'props.bodyFont'], ['detail', 'style.font.detail']]} />
      <Num path="references.size" label={t('style.referenceSize')} range={RANGE.smallSize} unit="pt" />
      <Num path="references.leading" label={t('props.leading')} range={RANGE.leading} unit="×" />
      <Num path="references.gap" label={t('style.referenceGap')} range={RANGE.paragraphGap} unit="pt" />
      <Num path="notes.size" label={t('style.noteSize')} range={RANGE.smallSize} unit="pt" />
      <Choice path="notes.rule" label={t('style.noteRule')} options={[['short', 'style.noteRule.short'], ['full', 'style.noteRule.full'], ['none', 'style.noteRule.none']]} />
    </Group>
  );
}

function RunningGroup() {
  const t = useT();
  const { style, edit } = useStyle();
  const [scope, setScope] = useState<'usual' | 'first' | 'even'>('usual');
  const needsText = [style.header, style.footer, style.first.ownHeader, style.first.ownFooter, style.even.header, style.even.footer].some((b) => b.left === 'text' || b.center === 'text' || b.right === 'text');
  return (
    <Group id="running" title={t('props.running')}>
      <SelectField row label={t('style.pages')} value={scope} options={(['usual', 'first', 'even'] as const).map((value) => ({ value, label: t(`style.pages.${value}`) }))} onChange={setScope} />
      {scope === 'usual' && (
        <>
          <BandFields path="header" title={t('props.header')} />
          <BandFields path="footer" title={t('props.footer')} />
        </>
      )}
      {scope === 'first' &&
        (['header', 'footer'] as const).map((place) => (
          <div key={place}>
            <Choice path={`first.${place}`} label={t(`props.${place}`)} options={[['none', 'style.first.none'], ['same', 'style.first.same'], ['own', 'style.first.own']]} />
            {style.first[place] === 'own' && <BandFields path={place === 'header' ? 'first.ownHeader' : 'first.ownFooter'} title={t(`props.${place}`)} />}
          </div>
        ))}
      {scope === 'even' && (
        <>
          <Tick path="even.own" label={t('style.even.own')} />
          {style.even.own ? (
            <>
              <BandFields path="even.header" title={t('props.header')} />
              <BandFields path="even.footer" title={t('props.footer')} />
            </>
          ) : (
            <p className="field-note">{t('style.even.note')}</p>
          )}
        </>
      )}
      {needsText && (
        <Own path="running.text" label={t('style.running.text')}>
          <TextField label={t('style.running.text')} value={style.running.text} onChange={(v) => edit('running.text', (s) => void (s.running.text = v.slice(0, 300)))} />
        </Own>
      )}
      <p className="group-label">{t('style.running.look')}</p>
      <Num path="running.size" label={t('props.size')} range={RANGE.smallSize} unit="pt" />
      <Choice path="running.color" label={t('style.color')} options={[['muted', 'style.color.muted'], ['ink', 'style.color.ink'], ['accent', 'style.color.accent']]} />
      <Choice path="running.pages" label={t('running.page')} options={[['plain', 'style.pageNumber.plain'], ['dashes', 'style.pageNumber.dashes'], ['total', 'style.pageNumber.total']]} />
      <Num path="running.headerGap" label={t('style.headerGap')} range={RANGE.runningGapMm} unit="mm" />
      <Num path="running.footerGap" label={t('style.footerGap')} range={RANGE.runningGapMm} unit="mm" />
    </Group>
  );
}

const FIELDS = RUNNING_FIELDS.map((value) => [value, `running.${value}`] as const);

function BandFields({ path, title }: { path: 'header' | 'footer' | 'first.ownHeader' | 'first.ownFooter' | 'even.header' | 'even.footer'; title: string }) {
  const t = useT();
  return (
    <div role="group" aria-label={title}>
      <p className="group-label">{title}</p>
      {(['left', 'center', 'right'] as const).map((side) => (
        <Choice key={side} path={`${path}.${side}`} label={t(`props.${side}`)} options={FIELDS} />
      ))}
      <Tick path={`${path}.rule`} label={t('style.bandRule')} />
    </div>
  );
}
