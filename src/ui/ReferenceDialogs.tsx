import { useMemo, useState } from 'react';
import { findDoi, lookUp, type Lookup } from '../citation/doi';
import { dateText, entryText, FIELDS, nameText, readDate, readNames } from '../citation/edit';
import { duplicates, EXTENSION, FORMATS, guessFormat, readReferences, writeReferences, type Format, type Read } from '../citation/exchange';
import { DATE_FIELDS, ITEM_TYPES, itemSchema, NAME_FIELDS, TEXT_FIELDS, type DateField, type Item, type ItemDate, type ItemType, type Name, type NameField, type TextField as TextFieldName } from '../citation/model';
import { wordItem } from '../citation/apply';
import { bareDoi, isValidDoi } from '../document/identifiers';
import { inlineText, newId, plain, type Inline, type Reference } from '../document/model';
import { useT, type MessageKey } from '../i18n';
import { download, pickFile } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { editArticle } from './article/rich';
import { CancelButton, Dialog } from './dialog';
import { SelectField, TextAreaField, TextField } from './fields';
import { Icon } from './Icon';

/** The data of one work, and lists of works that come from or go to other programs. */

type Field = NameField | DateField | TextFieldName;
type Draft = { type: ItemType } & Partial<Record<Field, string>>;
const isName = (field: Field): field is NameField => (NAME_FIELDS as readonly string[]).includes(field);
const isDate = (field: Field): field is DateField => (DATE_FIELDS as readonly string[]).includes(field);
const ALL: Field[] = [...NAME_FIELDS, ...DATE_FIELDS, ...TEXT_FIELDS];
const fieldKey = (field: Field) => `item.${field}` as MessageKey;

function toDraft(item: Item): Draft {
  const draft: Draft = { type: item.type };
  for (const field of ALL) {
    const value = item[field];
    if (value !== undefined) draft[field] = isName(field) ? (value as Name[]).map(nameText).join('\n') : isDate(field) ? dateText(value as ItemDate) : (value as string);
  }
  return draft;
}
function fromDraft(draft: Draft, before: Item | undefined): Item {
  const item: Record<string, unknown> = { type: draft.type };
  for (const field of ALL) {
    const value = draft[field]?.trim();
    if (!value) continue;
    if (isName(field)) item[field] = readNames(value, before?.[field]);
    else if (isDate(field)) item[field] = before?.[field] && dateText(before[field]) === value ? before[field] : readDate(value);
    else item[field] = field === 'DOI' ? bareDoi(value) : value;
  }
  return itemSchema.parse(item);
}

/** The style that words an entry of an article whose citations follow none. */
const PLAIN_STYLE = 'apa';

export function ReferenceDialog({ id }: { id: string | null }) {
  const t = useT();
  const { article } = useEditor((s) => s.project!);
  const reference = article.references.find((r) => r.id === id);
  const wording = reference ? inlineText(reference.content).trim() : '';
  const [draft, setDraft] = useState<Draft>(() => (reference?.item ? toDraft(reference.item) : { type: 'article-journal', ...(findDoi(wording) ? { DOI: findDoi(wording)! } : {}) }));
  const [lookup, setLookup] = useState<Lookup | 'busy' | null>(null);
  const [all, setAll] = useState(false);
  const usual = FIELDS[draft.type];
  const more = ALL.filter((f) => !usual.includes(f) && (all || draft[f]?.trim()));
  const set = (field: Field) => (value: string) => setDraft({ ...draft, [field]: value });
  const doi = draft.DOI?.trim() ?? '';
  const empty = !draft.title?.trim() && !draft['container-title']?.trim();

  const ask = async () => {
    setLookup('busy');
    const answer = await lookUp(doi);
    setLookup(answer);
    // What somebody typed is not replaced; differences are listed below.
    if (answer.found) setDraft((d) => ({ ...toDraft(answer.item), ...Object.fromEntries(Object.entries(d).filter(([k, v]) => k !== 'type' && v.trim())), type: wording || reference?.item || !empty ? d.type : answer.item.type }));
  };
  const theirs = lookup !== 'busy' && lookup?.found ? toDraft(lookup.item) : null;
  const different = theirs ? ALL.filter((f) => f !== 'DOI' && theirs[f] && draft[f]?.trim() && theirs[f] !== draft[f]?.trim()) : [];

  const save = async () => {
    if (empty) return;
    const item = fromDraft(draft, reference?.item);
    const { article: now, master } = useEditor.getState().project!;
    const { csl } = master.style.references;
    const style = csl === 'custom' ? (master.journal.customStyle ?? PLAIN_STYLE) : (csl ?? PLAIN_STYLE);
    // An entry that an author typed keeps its words until somebody asks for others.
    const made = !reference || !wording || (reference.item && inlineText(await wordItem(reference.item, style, now.language)) === wording);
    const content = made ? await wordItem(item, style, now.language).catch((): Inline[] => plain(entryText({ id: '', content: [], item }))) : reference.content;
    const target = id ?? newId();
    useUi.getState().show(null);
    editArticle(`references.${target}.item`, (a) => {
      const at = a.references.find((r) => r.id === target);
      if (at) Object.assign(at, { item, content });
      else a.references.push({ id: target, content, item });
    });
    useEditor.getState().select({ reference: target });
  };

  const input = (field: Field) => {
    const label = t(fieldKey(field));
    const value = draft[field] ?? '';
    if (isName(field)) return <TextAreaField key={field} label={label} hint={field === usual[0] ? t('item.names.hint') : undefined} rows={Math.min(6, Math.max(field === 'author' ? 2 : 1, value.split('\n').length))} maxLength={200_000} value={value} onChange={set(field)} />;
    const wrong = field === 'DOI' && value.trim() && !isValidDoi(value) ? t('item.DOI.wrong') : field === 'PMID' && value.trim() && !/^\d{1,9}$/.test(value.trim()) ? t('item.PMID.wrong') : null;
    return <TextField key={field} label={label} hint={field === 'issued' ? t('item.date.hint') : undefined} error={wrong} value={value} onChange={set(field)} />;
  };
  return (
    <Dialog
      size="wide"
      title={t(reference ? 'item.edit' : 'item.new')}
      onSubmit={() => void save()}
      actions={
        <>
          <CancelButton />
          <button type="submit" className="btn btn-primary" disabled={empty}>
            {t('insert.apply')}
          </button>
        </>
      }
    >
      {wording && <p className="item-wording" lang={article.language}>{wording}</p>}
      <SelectField label={t('item.type')} value={draft.type} options={ITEM_TYPES.map((value) => ({ value, label: t(`item.type.${value}`) }))} onChange={(type) => setDraft({ ...draft, type })} />
      <div className="item-lookup">
        {input('DOI')}
        <button type="button" className="btn" disabled={!isValidDoi(doi) || lookup === 'busy'} onClick={() => void ask()}>
          {t(lookup === 'busy' ? 'item.lookup.busy' : 'item.lookup')}
        </button>
      </div>
      <p className="field-note" role="status">
        {lookup === null || lookup === 'busy' ? t('item.lookup.note') : lookup.found ? t('item.lookup.found', { agency: lookup.agency }) : t(lookup.reason === 'unknown' ? 'item.lookup.unknown' : 'item.lookup.offline')}
      </p>
      {theirs && different.length > 0 && (
        <div className="item-different">
          <p>{t('item.lookup.different')}</p>
          <ul>
            {different.map((field) => (
              <li key={field}>
                <span>{t(fieldKey(field))}</span>
                <span>{theirs[field]}</span>
                <button type="button" className="btn btn-small" aria-label={t('item.lookup.useField', { field: t(fieldKey(field)) })} onClick={() => set(field)(theirs[field]!)}>
                  {t('item.lookup.use')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="item-fields">{[...usual.filter((f) => f !== 'DOI'), ...more].map(input)}</div>
      {!all && (
        <button type="button" className="btn btn-small" onClick={() => setAll(true)}>
          {t('item.moreFields')}
        </button>
      )}
    </Dialog>
  );
}

const FORMAT_NAMES: Record<Format, string> = { bibtex: 'BibTeX', ris: 'RIS', 'csl-json': 'CSL JSON' };
const formats = FORMATS.map((value) => ({ value, label: FORMAT_NAMES[value] }));

export function ReferencesInDialog() {
  const t = useT();
  const references = useEditor((s) => s.project!.article.references);
  const [text, setText] = useState('');
  const [format, setFormat] = useState<Format>('bibtex');
  const [read, setRead] = useState<Read | 'failed' | null>(null);
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState(false);

  /** Entries that the article already has, by their place in the file. */
  const known = (items: readonly Item[]) => {
    const pairs = duplicates([...references.map((r) => ({ id: r.id, item: r.item, wording: inlineText(r.content) })), ...items.map((item, i) => ({ id: `in ${i}`, item, wording: '' }))]);
    return new Map(pairs.flatMap(({ ids: [a, b] }) => (b.startsWith('in ') ? [[Number(b.slice(3)), a] as const] : [])));
  };
  const look = async (source: string, as: Format) => {
    setBusy(true);
    const found = await readReferences(source, as).catch(() => 'failed' as const);
    setBusy(false);
    setRead(found);
    setLeft(new Set(found === 'failed' ? [] : known(found.items).keys()));
  };
  const open = async () => {
    const file = await pickFile('.bib,.bibtex,.ris,.json,.enw,.txt');
    if (!file) return;
    const source = await file.text();
    const as = guessFormat(file.name, source);
    setText(source.length > 200_000 ? '' : source);
    setFormat(as);
    await look(source, as);
  };
  const items = useMemo(() => (read && read !== 'failed' ? read.items : []), [read]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the list cannot change while the dialog is open
  const same = useMemo(() => known(items), [items]);
  const chosen = items.filter((_, i) => !left.has(i));
  const add = async () => {
    if (!chosen.length) return;
    setBusy(true);
    const { article, master } = useEditor.getState().project!;
    const { csl } = master.style.references;
    const style = csl === 'custom' ? (master.journal.customStyle ?? PLAIN_STYLE) : (csl ?? PLAIN_STYLE);
    const made: Reference[] = [];
    for (const item of chosen) made.push({ id: newId(), item, content: await wordItem(item, style, article.language).catch((): Inline[] => plain(entryText({ id: '', content: [], item }))) });
    useUi.getState().show(null);
    editArticle(`references.add.${made[0]!.id}`, (a) => void a.references.push(...made));
    useUi.getState().notify(t('references.in.done', { n: made.length }));
  };
  const dropped = read && read !== 'failed' ? [...new Set(read.dropped.flatMap((d) => d.fields))] : [];
  return (
    <Dialog
      size="wide"
      title={t('references.in.title')}
      onSubmit={() => void add()}
      actions={
        <>
          <CancelButton />
          <button type="submit" className="btn btn-primary" disabled={!chosen.length || busy}>
            {t('references.in.add', { n: chosen.length })}
          </button>
        </>
      }
    >
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => void open()}>
          <Icon name="open" />
          {t('references.in.file')}
        </button>
      </div>
      <TextAreaField label={t('references.in.paste')} rows={5} maxLength={200_000} value={text} onChange={setText} />
      <div className="add-row">
        <SelectField label={t('references.format')} value={format} options={formats} onChange={setFormat} />
        <button type="button" className="btn" disabled={!text.trim() || busy} onClick={() => void look(text, format)}>
          {t('references.in.read')}
        </button>
      </div>
      <div role="status">
        {read === 'failed' && <p className="field-note is-error">{t('references.in.failed', { format: FORMAT_NAMES[format] })}</p>}
        {read && read !== 'failed' && (
          <>
            <p className="field-note">{t('references.in.found', { n: read.items.length })}</p>
            {read.failed > 0 && <p className="field-note is-error">{t('references.in.unread', { n: read.failed })}</p>}
            {dropped.length > 0 && <p className="field-note">{t('references.in.dropped', { fields: dropped.slice(0, 12).join(', ') })}</p>}
          </>
        )}
      </div>
      <ul className="pick-list">
        {items.slice(0, 500).map((item, i) => (
          <li key={i}>
            <label>
              <input type="checkbox" checked={!left.has(i)} onChange={(e) => setLeft(new Set(e.target.checked ? [...left].filter((n) => n !== i) : [...left, i]))} />
              <span>
                {entryText({ id: '', content: [], item })}
                {same.has(i) && <em className="pick-note">{t('references.in.known', { n: references.findIndex((r) => r.id === same.get(i)) + 1 })}</em>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

export function ReferencesOutDialog() {
  const t = useT();
  const { article, name } = useEditor((s) => s.project!);
  const [format, setFormat] = useState<Format>('bibtex');
  const items = article.references.flatMap(({ id, item }, i) => (item ? [{ id: citeName(item, i) || id, item }] : []));
  const typed = article.references.length - items.length;
  const save = async () => {
    if (!items.length) return;
    const text = await writeReferences(items, format);
    useUi.getState().show(null);
    download(`${name}.${EXTENSION[format]}`, new TextEncoder().encode(text), format === 'csl-json' ? 'application/json' : 'text/plain');
  };
  return (
    <Dialog
      title={t('references.out.title')}
      onSubmit={() => void save()}
      actions={
        <>
          <CancelButton />
          <button type="submit" className="btn btn-primary" disabled={!items.length}>
            {t('references.out.save', { n: items.length })}
          </button>
        </>
      }
    >
      <SelectField label={t('references.format')} value={format} options={formats} onChange={setFormat} />
      {typed > 0 && <p className="field-note">{t('references.out.typed', { n: typed })}</p>}
    </Dialog>
  );
}

/** `lee2024-3`: a key that BibTeX accepts and a person can recognise. */
function citeName(item: Item, i: number): string {
  const first = item.author?.[0] ?? item.editor?.[0];
  const name = first ? ('literal' in first ? first.literal : first.family) : '';
  return `${name.normalize('NFKD').replace(/[^A-Za-z]/g, '').toLowerCase() || 'ref'}${/\d{4}/.exec(dateText(item.issued))?.[0] ?? ''}-${i + 1}`;
}
