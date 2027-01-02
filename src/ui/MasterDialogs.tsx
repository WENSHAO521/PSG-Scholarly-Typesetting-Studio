import { MAX_STYLE_SIZE, STYLES } from '../citation/list';
import { useEffect, useState } from 'react';
import { ARTICLE_TYPES, LICENSES, STATEMENT_KINDS } from '../document/model';
import { isValidIssn } from '../document/identifiers';
import { useT, type MessageKey } from '../i18n';
import { DATE_FORMATS, DATE_KINDS, IDENTIFIER_SCHEMES, type Journal, type JournalProfile, type JournalSection } from '../master/journal';
import { FONT_IDS, type FontId } from '../master/model';
import { missingFonts } from '../master/file';
import { currentId } from '../master/presets';
import type { Template } from '../master/template';
import { useFonts } from '../fonts/local';
import { allTemplates, applyJournal, keepJournal, makeJournal, removeJournal, useLibrary } from '../state/library';
import { finishMasterImport, type OpenedMaster } from '../state/masters';
import { pickFile } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { newId } from '../document/model';
import { listTemplateVersions } from '../storage/db';
import { MasterVersionsList } from './DesignerPanel';
import { CancelButton, Dialog } from './dialog';
import { CheckField, ColorField, Group, SelectField, TextField } from './fields';
import { fontLabel } from './FontsDialog';
import { Icon } from './Icon';
import { ImageField, useLoadedLibrary } from './MasterPanel';
import { useTemplateName } from './names';

export function MasterVersionsDialog({ id }: { id: string }) {
  const t = useT();
  const [versions, setVersions] = useState<Template[] | null>(null);
  useEffect(() => void listTemplateVersions(id).then(setVersions, () => setVersions([])), [id]);
  return (
    <Dialog size="wide" title={t('designer.versions')} actions={<CancelButton />}>
      <p className="field-note">{t('designer.versions.note')}</p>
      {versions && <MasterVersionsList versions={versions} onDone={() => useUi.getState().show(null)} />}
    </Dialog>
  );
}

/** Shown when a master file cannot simply be taken in: the library has that master already, or a font is missing. */
export function ImportMasterDialog({ opened }: { opened: OpenedMaster }) {
  const t = useT();
  const { templates } = useLibrary();
  const families = useFonts((s) => s.families);
  const { file } = opened;
  const known = templates.find((m) => m.id === file.template.id);
  const missing = missingFonts(file);
  const [mode, setMode] = useState<'copy' | 'replace'>('copy');
  const [substitutes, setSubstitutes] = useState<ReadonlyMap<string, FontId>>(new Map());
  const fonts: FontId[] = [...FONT_IDS, ...[...families.keys()].map((f): FontId => `local:${f}`)];
  return (
    <Dialog
      size="wide"
      title={t('designer.import.title', { name: file.template.name })}
      onSubmit={() => void finishMasterImport(opened, { asCopy: known !== undefined && mode === 'copy', substitutes: new Map([...substitutes].filter(([id, font]) => id !== font)) })}
      actions={
        <>
          <CancelButton />
          <button type="submit" className="btn btn-primary">
            {t('designer.import')}
          </button>
        </>
      }
    >
      {known && (
        <fieldset className="choice">
          <legend className="visually-hidden">{t('designer.import.known', { name: known.name })}</legend>
          <p>{t('designer.import.known', { name: known.name })}</p>
          {(['copy', 'replace'] as const).map((value) => (
            <label className="choice-item" key={value}>
              <input type="radio" name="mode" checked={mode === value} onChange={() => setMode(value)} />
              <span>
                <strong>{t(`designer.import.${value}`)}</strong>
                <span>{t(`designer.import.${value}.note`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {missing.length > 0 && (
        <section>
          <h3>{t('designer.import.fonts')}</h3>
          <p className="field-note">{t('designer.import.fonts.note')}</p>
          {missing.map((font) => (
            <div key={font.id}>
              <SelectField
                row
                label={font.family}
                value={substitutes.get(font.id) ?? (font.id as FontId)}
                options={[{ value: font.id as FontId, label: t('designer.import.fonts.keep') }, ...fonts.map((value) => ({ value, label: fontLabel(value) }))]}
                onChange={(v) => setSubstitutes((s) => new Map(s).set(font.id, v))}
              />
              {(font.copyright || font.license) && <p className="field-note">{[font.copyright, font.license].filter(Boolean).join(' ')}</p>}
            </div>
          ))}
        </section>
      )}
    </Dialog>
  );
}

/** Journals of this browser: what each of them is called, prints and asks for, and the master of every section. */
export function JournalsDialog({ id }: { id: string | null }) {
  const t = useT();
  const { journals } = useLoadedLibrary();
  const { show, notify } = useUi();
  const project = useEditor((s) => s.project);
  const [draft, setDraft] = useState<JournalProfile | null>(() => useLibrary.getState().journals.find((j) => j.id === id) ?? null);
  const stored = journals.find((j) => j.id === draft?.id);
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(stored);
  const choose = (next: JournalProfile | null) => {
    if (!dirty || window.confirm(t('journal.discard'))) setDraft(next && structuredClone(next));
  };
  const save = async (): Promise<JournalProfile | null> => {
    if (!draft) return null;
    try {
      const kept = await keepJournal(draft);
      setDraft(kept);
      notify(t('journal.saved', { name: kept.journal.title || t('journal.unnamed') }));
      return kept;
    } catch (error) {
      console.error('Saving the journal failed', error);
      show({ kind: 'error', message: t('error.storage'), untouched: false });
      return null;
    }
  };
  const remove = async () => {
    if (!draft || !window.confirm(t('journal.deleteConfirm', { name: draft.journal.title || t('journal.unnamed') }))) return;
    await removeJournal(draft.id);
    setDraft(null);
  };
  return (
    <Dialog
      size="full"
      title={t('journal.title')}
      onSubmit={() => void save()}
      mayClose={() => !dirty || window.confirm(t('journal.discard'))}
      actions={
        <>
          {stored && (
            <button type="button" className="btn btn-danger" onClick={() => void remove()}>
              {t('master.delete')}
            </button>
          )}
          {project && draft && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                void save().then((kept) => {
                  if (!kept) return;
                  applyJournal(kept);
                  show(null);
                })
              }
            >
              {t('journal.use')}
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={!dirty}>
            {t('file.save')}
          </button>
        </>
      }
    >
      <div className="journals">
        <nav aria-label={t('journal.title')}>
          <ul>
            {journals.map((j) => (
              <li key={j.id}>
                <button type="button" className="outline-item" aria-current={j.id === draft?.id || undefined} onClick={() => choose(j)}>
                  <span className="outline-label">{j.journal.title || t('journal.unnamed')}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-small" onClick={() => choose(makeJournal())}>
            <Icon name="plus" />
            {t('journal.add')}
          </button>
        </nav>
        {draft ? <JournalForm key={draft.id} profile={draft} onChange={setDraft} /> : <p className="field-note">{t('journal.choose')}</p>}
      </div>
    </Dialog>
  );
}

function JournalForm({ profile, onChange }: { profile: JournalProfile; onChange: (profile: JournalProfile) => void }) {
  const t = useT();
  const nameOf = useTemplateName();
  const templates = allTemplates(useLibrary());
  const families = useFonts((s) => s.families);
  const { journal } = profile;
  const set = (change: Partial<Journal>) => onChange({ ...profile, journal: { ...journal, ...change } });
  const masters = [{ value: '', label: t('journal.master.none') }, ...templates.map((m) => ({ value: m.id, label: nameOf(m) }))];
  const fonts = [{ value: '', label: t('journal.fromMaster') }, ...[...FONT_IDS, ...[...families.keys()].map((f): FontId => `local:${f}`)].map((value) => ({ value: value as string, label: fontLabel(value as FontId) }))];
  const issn = (key: 'issn' | 'eissn') => (journal[key].trim() && !isValidIssn(journal[key]) ? t('master.issn.invalid') : null);
  const changeSection = (i: number, change: Partial<JournalSection>) => set({ sections: journal.sections.map((s, n) => (n === i ? { ...s, ...change } : s)) });
  const types = ARTICLE_TYPES.map((value) => ({ value, label: t(`type.${value}`) }));
  return (
    <div className="journal-form">
      <Group title={t('master.identity')}>
        <TextField label={t('master.journalTitle')} value={journal.title} onChange={(title) => set({ title })} />
        <TextField label={t('journal.abbreviation')} value={journal.abbreviation} onChange={(abbreviation) => set({ abbreviation })} />
        <div className="field-pair">
          <TextField label={t('master.issn')} value={journal.issn} error={issn('issn')} onChange={(v) => set({ issn: v })} />
          <TextField label={t('master.eissn')} value={journal.eissn} error={issn('eissn')} onChange={(eissn) => set({ eissn })} />
        </div>
        <TextField label={t('master.publisher')} value={journal.publisher} onChange={(publisher) => set({ publisher })} />
        <TextField label={t('master.website')} inputMode="url" value={journal.website} onChange={(website) => set({ website })} />
      </Group>
      <Group title={t('journal.brand')}>
        <ImageField label={t('master.logo')} image={profile.logo} onChange={(logo) => onChange({ ...profile, logo })} />
        <ImageField label={t('journal.publisherLogo')} image={profile.publisherLogo} onChange={(publisherLogo) => onChange({ ...profile, publisherLogo })} />
        <CheckField label={t('journal.ownColor')} checked={journal.brand.accent !== null} onChange={(v) => set({ brand: { ...journal.brand, accent: v ? '#1f3a4d' : null } })} />
        {journal.brand.accent !== null && <ColorField row label={t('props.accent')} value={journal.brand.accent} onChange={(accent) => set({ brand: { ...journal.brand, accent } })} />}
        <SelectField row label={t('props.bodyFont')} value={journal.brand.body ?? ''} options={fonts} onChange={(v) => set({ brand: { ...journal.brand, body: (v || null) as FontId | null } })} />
        <SelectField row label={t('props.headingFont')} value={journal.brand.heading ?? ''} options={fonts} onChange={(v) => set({ brand: { ...journal.brand, heading: (v || null) as FontId | null } })} />
      </Group>
      <Group title={t('journal.masters')}>
        <SelectField label={t('journal.master')} value={currentId(journal.master ?? '')} options={masters} onChange={(v) => set({ master: v || null })} />
        <p className="group-label">{t('journal.sections')}</p>
        {journal.sections.map((section, i) => (
          <fieldset className="card" key={section.id}>
            <legend>{section.name || t('journal.unnamed')}</legend>
            <div className="card-tools">
              <button type="button" className="btn btn-small" onClick={() => set({ sections: journal.sections.filter((s) => s.id !== section.id) })}>
                {t('journal.removeSection')}
              </button>
            </div>
            <TextField label={t('journal.sectionName')} value={section.name} onChange={(name) => changeSection(i, { name })} />
            <div className="field-pair">
              <SelectField label={t('field.articleType')} value={section.type ?? ''} options={[{ value: '', label: t('journal.anyType') }, ...types]} onChange={(v) => changeSection(i, { type: (v || null) as JournalSection['type'] })} />
              <SelectField label={t('new.master')} value={currentId(section.master ?? '')} options={[{ ...masters[0]!, label: t('journal.sameMaster') }, ...masters.slice(1)]} onChange={(v) => changeSection(i, { master: v || null })} />
            </div>
          </fieldset>
        ))}
        <button type="button" className="btn btn-small" onClick={() => set({ sections: [...journal.sections, { id: newId(), name: '', type: null, master: null }] })}>
          <Icon name="plus" />
          {t('journal.addSection')}
        </button>
      </Group>
      <Group title={t('journal.policy')}>
        <SelectField
          label={t('references.style')}
          value={journal.citationStyle ?? journal.citations ?? ''}
          options={[
            { value: '', label: t('journal.fromMaster') },
            ...STYLES.map((s) => ({ value: s.id as string, label: s.name as string })),
            ...(journal.customStyle ? [{ value: 'custom', label: journal.customStyle.title }] : []),
            { value: 'brackets', label: `${t('references.style.none')}: ${t('props.citations.brackets')}` },
            { value: 'none', label: `${t('references.style.none')}: ${t('props.citations.none')}` },
          ]}
          onChange={(v) => set(v === 'brackets' || v === 'none' ? { citations: v, citationStyle: null } : { citations: null, citationStyle: (v || null) as Journal['citationStyle'] })}
        />
        <CustomStyle journal={journal} set={set} />
        <SelectField label={t('journal.locator')} value={journal.locator} options={[{ value: 'pages', label: t('journal.locator.pages') }, { value: 'number', label: t('journal.locator.number') }]} onChange={(locator) => set({ locator })} />
        <TextField label={t('journal.issuePattern')} hint={t('journal.issuePattern.hint')} value={journal.issuePattern} onChange={(issuePattern) => set({ issuePattern })} />
        <SelectField label={t('journal.identifier')} value={journal.identifier.scheme} options={IDENTIFIER_SCHEMES.map((value) => ({ value, label: value === 'none' ? t('running.none') : { doi: 'DOI', handle: 'Handle', ark: 'ARK' }[value] }))} onChange={(scheme) => set({ identifier: { ...journal.identifier, scheme } })} />
        {journal.identifier.scheme !== 'none' && (
          <>
            <TextField label={t('journal.prefix')} hint={t('journal.prefix.hint')} value={journal.identifier.prefix} onChange={(prefix) => set({ identifier: { ...journal.identifier, prefix } })} />
            <CheckField label={t('journal.identifier.required')} checked={journal.identifier.required} onChange={(required) => set({ identifier: { ...journal.identifier, required } })} />
          </>
        )}
        <p className="group-label">{t('journal.rights')}</p>
        <SelectField label={t('field.license')} value={journal.rights.license} options={LICENSES.map((value) => ({ value, label: t(`license.${value || 'none'}` as MessageKey) }))} onChange={(license) => set({ rights: { ...journal.rights, license } })} />
        {journal.rights.license === 'custom' && <TextField label={t('field.licenseText')} value={journal.rights.licenseText} onChange={(licenseText) => set({ rights: { ...journal.rights, licenseText } })} />}
        <TextField label={t('field.copyright')} hint={t('journal.rights.hint')} value={journal.rights.copyright} onChange={(copyright) => set({ rights: { ...journal.rights, copyright } })} />
        <p className="group-label">{t('journal.dates')}</p>
        <div className="check-row">
          {DATE_KINDS.map((kind) => (
            <CheckField key={kind} label={t(`field.${kind}`)} checked={journal.dates.show.includes(kind)} onChange={(v) => set({ dates: { ...journal.dates, show: DATE_KINDS.filter((k) => (k === kind ? v : journal.dates.show.includes(k))) } })} />
          ))}
        </div>
        <SelectField label={t('journal.dateFormat')} hint={t('journal.dateFormat.hint')} value={journal.dates.format} options={DATE_FORMATS.map((value) => ({ value, label: t(`journal.dateFormat.${value}`) }))} onChange={(format) => set({ dates: { ...journal.dates, format } })} />
      </Group>
      <Group title={t('journal.statements')}>
        <p className="field-note">{t('journal.statements.note')}</p>
        {STATEMENT_KINDS.filter((k) => k !== 'other').map((kind) => {
          const rule = journal.statements[kind] ?? { show: true, requiredFor: [] };
          const change = (next: Partial<typeof rule>) => set({ statements: { ...journal.statements, [kind]: { ...rule, ...next } } });
          return (
            <fieldset className="card" key={kind}>
              <legend>{t(`statement.${kind}`)}</legend>
              <CheckField label={t('journal.statements.show')} checked={rule.show} onChange={(show) => change({ show })} />
              <details>
                <summary>{t('journal.statements.required', { n: rule.requiredFor.length })}</summary>
                <div className="check-row">
                  {types.map(({ value, label }) => (
                    <CheckField key={value} label={label} checked={rule.requiredFor.includes(value)} onChange={(v) => change({ requiredFor: ARTICLE_TYPES.filter((x) => (x === value ? v : rule.requiredFor.includes(x))) })} />
                  ))}
                </div>
              </details>
            </fieldset>
          );
        })}
      </Group>
    </div>
  );
}

/** A CSL file of the journal's own. It travels with the journal and with every project that uses it. */
function CustomStyle({ journal, set }: { journal: Journal; set: (next: Partial<Journal>) => void }) {
  const t = useT();
  const [error, setError] = useState<MessageKey | null>(null);
  const open = async () => {
    const file = await pickFile('.csl,.xml');
    if (!file) return;
    const { readStyle, StyleFileError } = await import('../citation/styles');
    try {
      if (file.size > MAX_STYLE_SIZE * 4) throw new StyleFileError('too-large');
      const xml = await file.text();
      const { title, kind } = readStyle(xml);
      const { tryStyle } = await import('../citation/apply');
      await tryStyle(xml);
      set({ customStyle: { title: title.slice(0, 300), kind, xml }, citationStyle: 'custom', citations: null });
      setError(null);
    } catch (e) {
      setError(`journal.customStyle.${e instanceof StyleFileError ? e.reason : 'unusable'}`);
    }
  };
  return (
    <div className="field">
      <div className="btn-row">
        <button type="button" className="btn btn-small" onClick={() => void open()}>
          <Icon name="open" />
          {t('journal.customStyle.open')}
        </button>
        {journal.customStyle && (
          <button type="button" className="btn btn-small" onClick={() => set({ customStyle: null, ...(journal.citationStyle === 'custom' ? { citationStyle: null } : {}) })}>
            {t('journal.customStyle.remove')}
          </button>
        )}
      </div>
      {error ? <p className="field-note is-error" role="alert">{t(error)}</p> : <p className="field-note">{t('journal.customStyle.hint')}</p>}
    </div>
  );
}
