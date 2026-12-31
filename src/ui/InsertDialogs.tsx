import { useState } from 'react';
import { flushSync } from 'react-dom';
import { inlineText, newId, SAFE_LINK, type Inline } from '../document/model';
import { insertInline, run, selectNode, setLink } from '../editor/commands';
import { useT } from '../i18n';
import { parseTex } from '../math/tex';
import { useEditor } from '../state/store';
import { useUi, type Dialog as DialogState } from '../state/ui';
import { editArticle, useDescribeObject, useLabels } from './article/rich';
import { CancelButton, Dialog } from './dialog';
import { TextAreaField, TextField } from './fields';

/** Dialogs that put a citation, a cross-reference, a formula or a link at the caret, or change the one selected there. */

type Of<K extends DialogState['kind']> = Extract<DialogState, { kind: K }>;

/**
 * While a dialog is open the editor behind it cannot take the focus, so it has to be gone before the change is made.
 * At once, not a moment later: what the user types next belongs after the change.
 */
const closeNow = () => flushSync(() => useUi.getState().show(null));

function apply(at: number | null, ...content: Inline[]) {
  closeNow();
  useEditor.getState().together(() => {
    if (at !== null) run(selectNode(at));
    run(insertInline(...content));
  });
}

const Actions = ({ label, disabled }: { label: string; disabled?: boolean }) => (
  <>
    <CancelButton />
    <button type="submit" className="btn btn-primary" disabled={disabled}>
      {label}
    </button>
  </>
);

export function CiteDialog({ dialog }: { dialog: Of<'cite'> }) {
  const t = useT();
  const references = useEditor((s) => s.project!.article.references);
  const [ids, setIds] = useState(dialog.ids);
  const [text, setText] = useState(dialog.text);
  const [filter, setFilter] = useState('');
  const [added, setAdded] = useState('');
  const shown = references.map((reference, i) => ({ reference, i, text: inlineText(reference.content) })).filter((r) => r.text.toLowerCase().includes(filter.trim().toLowerCase()) || ids.includes(r.reference.id));
  const addReference = () => {
    const entry = added.trim();
    if (!entry) return;
    const id = newId();
    editArticle(`references.add.${id}`, (a) => void a.references.push({ id, content: [{ text: entry }] }));
    setIds([...ids, id]);
    setAdded('');
  };
  return (
    <Dialog size="wide" title={t(dialog.at === null ? 'cite.title' : 'cite.change')} onSubmit={() => ids.length && apply(dialog.at, { cite: ids, ...(text.trim() && { text }) })} actions={<Actions label={t(dialog.at === null ? 'insert.insert' : 'insert.apply')} disabled={!ids.length} />}>
      {references.length > 6 && <TextField label={t('cite.filter')} value={filter} onChange={setFilter} />}
      {references.length === 0 && <p className="field-note">{t('references.none')}</p>}
      <ul className="pick-list">
        {shown.map(({ reference, i, text: entry }) => (
          <li key={reference.id}>
            <label>
              <input type="checkbox" checked={ids.includes(reference.id)} onChange={(e) => setIds(references.map((r) => r.id).filter((id) => (id === reference.id ? e.target.checked : ids.includes(id))))} />
              <span className="num">{i + 1}</span>
              <span>{entry || t('structure.untitled')}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="add-row">
        <TextField label={t('cite.new')} value={added} onChange={setAdded} />
        <button type="button" className="btn" disabled={!added.trim()} onClick={addReference}>
          {t('cite.addNew')}
        </button>
      </div>
      <TextField label={t('insert.wording')} hint={t('insert.wording.hint')} value={text} onChange={setText} />
    </Dialog>
  );
}

export function CrossReferenceDialog({ dialog }: { dialog: Of<'xref'> }) {
  const t = useT();
  const body = useEditor((s) => s.project!.article.body);
  const { labels } = useLabels();
  const describe = useDescribeObject();
  const [id, setId] = useState(dialog.id);
  const [text, setText] = useState(dialog.text);
  const targets = body.filter((b) => ['heading', 'figure', 'table', 'equation'].includes(b.type) && !(b.type === 'equation' && b.unnumbered));
  return (
    <Dialog size="wide" title={t(dialog.at === null ? 'xref.title' : 'xref.change')} onSubmit={() => id && apply(dialog.at, { xref: id, ...(text.trim() && { text }) })} actions={<Actions label={t(dialog.at === null ? 'insert.insert' : 'insert.apply')} disabled={!targets.some((b) => b.id === id)} />}>
      {targets.length === 0 && <p className="field-note">{t('xref.none')}</p>}
      <ul className="pick-list">
        {targets.map((block) => (
          <li key={block.id}>
            <label style={{ paddingLeft: block.type === 'heading' ? 6 + (block.level - 1) * 14 : 20 }}>
              <input type="radio" name="target" checked={id === block.id} onChange={() => setId(block.id)} />
              <span>{block.type === 'heading' ? [labels.numbering.headings.get(block.id), inlineText(block.content)].filter(Boolean).join(' ') || t('structure.untitled') : describe(block)}</span>
            </label>
          </li>
        ))}
      </ul>
      <TextField label={t('insert.wording')} hint={t('insert.wording.hint')} value={text} onChange={setText} />
    </Dialog>
  );
}

export function FormulaDialog({ dialog }: { dialog: Of<'formula'> }) {
  const t = useT();
  const [tex, setTex] = useState(dialog.tex);
  const { unknown } = parseTex(tex);
  return (
    <Dialog title={t(dialog.at === null ? 'formula.title' : 'formula.change')} onSubmit={() => tex.trim() && apply(dialog.at, { math: tex.trim() })} actions={<Actions label={t(dialog.at === null ? 'insert.insert' : 'insert.apply')} disabled={!tex.trim()} />}>
      <TextAreaField label={t('field.tex')} hint={t('field.tex.hint')} error={unknown.length ? t('field.tex.unknown', { commands: [...new Set(unknown)].join(' ') }) : null} rows={4} maxLength={50_000} value={tex} onChange={setTex} />
    </Dialog>
  );
}

export function LinkDialog({ dialog }: { dialog: Of<'link'> }) {
  const t = useT();
  const [href, setHref] = useState(dialog.href);
  const address = href.trim();
  const valid = !address || SAFE_LINK.test(address);
  const submit = () => {
    if (!valid) return;
    closeNow();
    run(setLink(address));
  };
  return (
    <Dialog title={t('link.title')} onSubmit={submit} actions={<Actions label={t(dialog.href && !address ? 'link.remove' : 'insert.apply')} disabled={!valid || (!address && !dialog.href)} />}>
      <TextField label={t('link.address')} hint={t('link.hint')} error={valid ? null : t('link.invalid')} placeholder="https://" inputMode="url" value={href} onChange={setHref} />
    </Dialog>
  );
}
