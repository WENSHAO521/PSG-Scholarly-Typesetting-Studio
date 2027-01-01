import { useEffect, useMemo, useState } from 'react';
import { FILES, FONTS, isLocal, localFamily } from '../fonts/catalog';
import { addFont, embeddingOf, mayEmbed, removeFamily, useFonts, type Embedding, type FontProblem } from '../fonts/local';
import { covers } from '../fonts/ranges';
import { unpackFace } from '../fonts/sfnt';
import { useT } from '../i18n';
import { FONT_IDS, type BuiltInFont, type FontId } from '../master/model';
import { pickFile } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import type { StoredFont } from '../storage/db';
import type { FontFace as Face } from '../typeset/protocol';
import { CancelButton, Dialog } from './dialog';
import { TextField } from './fields';
import { Icon } from './Icon';

export const fontLabel = (font: FontId) => (isLocal(font) ? localFamily(font) : FONTS[font as BuiltInFont].family);

interface Row {
  id: FontId;
  name: string;
  faces: Face[];
  files: StoredFont[];
  embedding: Embedding;
}
const SAMPLES: [string, number][] = [['Aa', 0x61], ['αβ', 0x3b1], ['Жж', 0x436], ['简', 0x7b80], ['繁', 0x7e41], ['か', 0x304b], ['한', 0xd55c], ['ع', 0x639], ['א', 0x5d0], ['∑', 0x2211]];

/** Bundled fonts and the ones added to this browser: search, see and choose. */
export function FontsDialog({ target }: { target: 'body' | 'heading' }) {
  const t = useT();
  const families = useFonts((s) => s.families);
  const chosen = useEditor((s) => s.project?.master.style.fonts[target]);
  const [find, setFind] = useState('');
  const [sample, setSample] = useState('');
  const [problem, setProblem] = useState<FontProblem | 'storage' | null>(null);
  const rows = useMemo((): Row[] => {
    const bundled = FONT_IDS.map((id): Row => ({ id, name: FONTS[id].family, faces: [], files: [], embedding: 'installable' }));
    const own = [...families.values()].map(({ family, faces, files }): Row => ({ id: `local:${family}`, name: family, faces, files, embedding: faces.map(embeddingOf).find((e) => !mayEmbed(e)) ?? embeddingOf(faces[0]!) }));
    return [...bundled, ...own.sort((a, b) => a.name.localeCompare(b.name))].filter((r) => r.name.toLowerCase().includes(find.trim().toLowerCase()));
  }, [families, find]);
  const choose = (font: FontId) => {
    useEditor.getState().edit(`style.font.${target}`, (draft) => void (draft.master.style.fonts[target] = font));
    useUi.getState().show(null);
  };
  const add = async () => {
    const file = await pickFile('.ttf,.otf,.ttc,.otc');
    if (!file) return;
    const added = await addFont(file).catch(() => ({ problem: 'storage' as const }));
    setProblem('problem' in added ? added.problem : null);
    if (!('problem' in added)) setFind('');
  };
  return (
    <Dialog
      size="wide"
      title={t('fonts.title', { use: t(`props.${target}Font`) })}
      actions={
        <>
          <button type="button" className="btn" onClick={() => void add()}>
            <Icon name="plus" />
            {t('fonts.add')}
          </button>
          <CancelButton />
        </>
      }
    >
      <div className="field-pair">
        <TextField label={t('fonts.find')} value={find} onChange={setFind} />
        <TextField label={t('fonts.sample')} value={sample} placeholder={t('fonts.sample.default')} onChange={setSample} />
      </div>
      {problem && (
        <p className="field-note is-error" role="alert">
          {t(problem === 'storage' ? 'error.storage' : `fonts.problem.${problem}`)}
        </p>
      )}
      <ul className="font-list">
        {rows.map((row) => (
          <FontRow key={row.id} row={row} chosen={row.id === chosen} sample={sample.trim() || t('fonts.sample.default')} onChoose={() => choose(row.id)} />
        ))}
      </ul>
      {rows.length === 0 && <p className="field-note">{t('fonts.none')}</p>}
      <p className="field-note">{t('fonts.note')}</p>
    </Dialog>
  );
}

function FontRow({ row, chosen, sample, onChoose }: { row: Row; chosen: boolean; sample: string; onChoose: () => void }) {
  const t = useT();
  const family = useSampleFont(row);
  const { name, faces, embedding } = row;
  const scripts = faces.length ? SAMPLES.filter(([, c]) => faces.some((f) => covers(f.coverage, c))).map(([s]) => s) : SAMPLES.filter(([, c]) => c < 0x500).map(([s]) => s);
  const remove = () => {
    if (window.confirm(t('fonts.removeConfirm', { name }))) void removeFamily(name);
  };
  return (
    <li className={chosen ? 'is-current' : undefined}>
      <button type="button" className="font-choice" aria-pressed={chosen} onClick={onChoose}>
        <span className="font-name">
          <strong>{name}</strong>
          <span>{faces.length ? t('fonts.faces', { n: faces.length }) : t('fonts.bundled')}</span>
        </span>
        <span className="font-sample" ref={(e) => void (e && (e.style.fontFamily = family ? `"${family}"` : ''))}>
          {sample}
        </span>
        <span className="font-facts">
          <span>{scripts.join(' ')}</span>
          <span className={mayEmbed(embedding) && embedding !== 'unknown' ? undefined : 'is-warning'}>{t(`fonts.embedding.${embedding}`)}</span>
        </span>
      </button>
      {faces.length > 0 && (
        <button type="button" className="tool" aria-label={t('fonts.remove', { name })} title={t('fonts.remove', { name })} onClick={remove}>
          <Icon name="trash" />
        </button>
      )}
    </li>
  );
}

/** Loads the font into this page under a name of its own, only to show the sample. */
function useSampleFont({ id, name, files }: Row): string | null {
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    const family = `sample ${id}`;
    const source = files[0];
    void (async () => {
      const data = source ? unpackFace(source.bytes, source.faces.findIndex((f) => f.family === name)) : await (await fetch(FILES[name]!.upright)).arrayBuffer();
      const face = await new FontFace(family, data).load();
      if (!current) return;
      document.fonts.add(face);
      setReady(family);
    })().catch((error: unknown) => console.warn('No sample of this font', error));
    return () => {
      current = false;
      document.fonts.forEach((f) => f.family.replace(/["']/g, '') === family && document.fonts.delete(f));
    };
  }, [id, name, files]);
  return ready;
}
