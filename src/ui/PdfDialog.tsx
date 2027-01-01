import { useState } from 'react';
import { isReady } from '../checks/check';
import { useT } from '../i18n';
import { fileNameFor } from '../project/file';
import { useFindings, useResult } from '../state/result';
import { download } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { producePdf } from '../typeset/produce';
import { FindingList } from './CheckPanel';
import { CancelButton, Dialog } from './dialog';
import { CheckField, SelectField, TextField } from './fields';

/** `1-3, 7` as ranges of physical pages; null when it cannot be read that way. */
export function readPages(text: string, count: number): [number, number][] | null {
  const ranges: [number, number][] = [];
  for (const part of text.split(/[,，、;\s]+/).filter(Boolean)) {
    const match = /^(\d+)(?:[-–](\d+))?$/.exec(part);
    const from = Number(match?.[1]);
    const to = Number(match?.[2] ?? from);
    if (!match || from < 1 || to < from || to > count) return null;
    ranges.push([from, to]);
  }
  return ranges.length ? ranges : null;
}

/** A proof may have problems and says what it is on every page; a final file may not. */
export function PdfDialog() {
  const t = useT();
  const { result, busy } = useResult();
  const findings = useFindings();
  const ready = isReady(findings);
  const [kind, setKind] = useState<'final' | 'proof'>(ready ? 'final' : 'proof');
  const [mark, setMark] = useState(true);
  const [words, setWords] = useState(t('pdf.watermark.default'));
  const [scope, setScope] = useState<'all' | 'some'>('all');
  const [pages, setPages] = useState('');
  const [archive, setArchive] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const count = result?.inspection.pages.length ?? 0;
  const ranges = scope === 'all' ? [] : readPages(pages, count);
  const errors = findings.filter((f) => f.level === 'error');
  // Embedding a font against its licence is out of the question for a proof as well.
  const forbidden = errors.some((f) => f.key === 'font-forbidden');
  const blocked = busy || !result || !ranges || forbidden || (kind === 'final' && !ready);

  const create = async () => {
    const { project } = useEditor.getState();
    if (!project || !result || !ranges || blocked || working) return;
    setWorking(true);
    setProblem(null);
    try {
      const pdf = await producePdf(project, result, { watermark: kind === 'proof' && mark ? words.trim() || null : null, pages: ranges, standards: archive ? ['a-2a', 'ua-1'] : [] });
      if (kind === 'final' && !pdf.matches) return setProblem(t('pdf.mismatch'));
      const name = `${fileNameFor(project.name).replace(/\.psgsts$/, '')}${kind === 'proof' ? '-proof' : ''}.pdf`;
      download(name, pdf.data, 'application/pdf');
      useUi.getState().show(null);
      useUi.getState().notify(t('notice.exported', { file: name }));
    } catch (error) {
      console.warn('PDF not created', error);
      setProblem(t(archive ? 'pdf.failed.archive' : 'pdf.failed', { message: readable(error) }));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Dialog
      size="wide"
      title={t('pdf.title')}
      onSubmit={() => void create()}
      actions={
        <>
          <CancelButton />
          <button type="submit" className="btn btn-primary" disabled={blocked || working}>
            {working ? t('pdf.working') : t('pdf.create')}
          </button>
        </>
      }
    >
      <fieldset className="choice">
        <legend className="field-label">{t('pdf.kind')}</legend>
        {(['final', 'proof'] as const).map((k) => (
          <label key={k} className="choice-item">
            <input type="radio" name="pdf-kind" checked={kind === k} onChange={() => setKind(k)} />
            <span>
              <strong>{t(`pdf.${k}`)}</strong>
              <span>{t(`pdf.${k}.hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {kind === 'proof' && (
        <>
          <CheckField label={t('pdf.watermark')} checked={mark} onChange={setMark} />
          {mark && <TextField label={t('pdf.watermark.words')} value={words} onChange={setWords} />}
        </>
      )}
      <SelectField row label={t('pdf.pages')} value={scope} options={(['all', 'some'] as const).map((value) => ({ value, label: t(`pdf.pages.${value}`, { n: count }) }))} onChange={setScope} />
      {scope === 'some' && <TextField label={t('pdf.pages.which')} hint={t('pdf.pages.hint', { n: count })} error={pages.trim() && !ranges ? t('pdf.pages.invalid', { n: count }) : null} value={pages} onChange={setPages} />}
      <div>
        <CheckField label={t('pdf.archive')} checked={archive} onChange={setArchive} />
        <p className="field-note">{t('pdf.archive.hint')}</p>
      </div>
      {errors.length > 0 && (kind === 'final' || forbidden) && (
        <div>
          <p className="field-note is-error" role="alert">
            {t(forbidden ? 'pdf.forbidden' : 'pdf.blocked', { n: errors.length })}
          </p>
          <FindingList findings={errors.slice(0, 6)} onPick={() => useUi.getState().show(null)} />
        </div>
      )}
      {problem && (
        <p className="field-note is-error" role="alert">
          {problem}
        </p>
      )}
    </Dialog>
  );
}

/** The engine reports a list of problems as JSON. */
function readable(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  try {
    return (JSON.parse(message) as { message: string }[]).slice(0, 3).map((p) => p.message).join('; ');
  } catch {
    return message;
  }
}
