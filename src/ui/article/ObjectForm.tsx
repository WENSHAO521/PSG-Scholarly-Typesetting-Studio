import { useState, useSyncExternalStore } from 'react';
import type { BlockOf, FigureImage } from '../../document/model';
import { useT } from '../../i18n';
import { parseTex } from '../../math/tex';
import { resourceShown, subscribeResources } from '../../render/resourceUrls';
import { imageResource, imageSize, MAX_IMAGE_BYTES } from '../../resources/resource';
import { pickFile } from '../../state/session';
import { useUi } from '../../state/ui';
import { saveResource } from '../../storage/db';
import { CheckField, NumberField, TextAreaField, TextField } from '../fields';
import { Icon } from '../Icon';
import { ToolButton } from '../Toolbar';
import { editArticle, RichField } from './rich';

type ObjectBlock = BlockOf<'figure' | 'table' | 'equation'>;

const change = <T extends ObjectBlock>(block: T, key: string, recipe: (block: T) => void) =>
  editArticle(`body.${block.id}.${key}`, (a) => {
    const at = a.body.findIndex((b) => b.id === block.id);
    const target = a.body[at];
    if (target?.type === block.type) recipe(target as T);
  });

/** What the text editor only names: the pictures, captions, cells and formulas of the selected block. */
export function ObjectForm({ block }: { block: ObjectBlock }) {
  const t = useT();
  return (
    <section className="object-form" aria-label={t(`object.${block.type}`)} key={block.id}>
      <h3>{t(`object.${block.type}`)}</h3>
      {block.type === 'figure' && <FigureForm block={block} />}
      {block.type === 'table' && <TableForm block={block} />}
      {block.type === 'equation' && <EquationForm block={block} />}
    </section>
  );
}

function LabelField({ block, disabled }: { block: ObjectBlock; disabled?: boolean }) {
  const t = useT();
  if (disabled) return null;
  return (
    <TextField
      label={t('field.label')}
      hint={t('field.label.hint')}
      value={block.label ?? ''}
      onChange={(v) =>
        change(block, 'label', (b) => {
          if (v) b.label = v;
          else delete b.label;
        })
      }
    />
  );
}

/** Reads a picture the user chose and keeps it. Null when it is no picture a browser can draw. */
export async function pickImage(): Promise<FigureImage | null | undefined> {
  const file = await pickFile('image/png,image/jpeg,image/webp,image/gif,image/bmp');
  if (!file) return undefined;
  const resource = file.size <= MAX_IMAGE_BYTES ? await imageResource(new Uint8Array(await file.arrayBuffer())) : null;
  if (!resource) return null;
  const size = imageSize(resource.bytes) ?? (await decodedSize(resource.bytes, resource.type));
  if (!size) return null;
  await saveResource(resource);
  return { resource: resource.id, ...size, alt: '' };
}

/** Null when the browser cannot decode the image. */
export async function decodedSize(bytes: Uint8Array<ArrayBuffer>, type: string) {
  try {
    const bitmap = await createImageBitmap(new Blob([bytes], { type }));
    const { width, height } = bitmap;
    bitmap.close();
    return width > 0 && height > 0 && width <= 20_000 && height <= 20_000 ? { width, height } : null;
  } catch {
    return null;
  }
}

function FigureForm({ block }: { block: BlockOf<'figure'> }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const add = async (replace?: number) => {
    setError(null);
    try {
      const image = await pickImage();
      if (image === null) setError(t('figure.invalid'));
      else if (image) change(block, `image.${Date.now()}`, (b) => void (replace === undefined ? b.images.push(image) : b.images.splice(replace, 1, { ...image, alt: b.images[replace]!.alt })));
    } catch {
      setError(t('error.storage'));
    }
  };
  return (
    <>
      {block.images.length === 0 && <p className="field-note">{t('figure.empty')}</p>}
      <ul className="figure-images">
        {block.images.map((image, i) => (
          <li key={`${image.resource}.${i}`}>
            <Thumbnail image={image} />
            <div>
              <TextField label={t('figure.alt')} hint={t('figure.alt.hint')} value={image.alt} onChange={(v) => change(block, `alt.${i}`, (b) => void (b.images[i]!.alt = v))} />
              <NumberField
                row
                label={t('figure.width')}
                unit="px"
                min={16}
                max={4_000}
                step={1}
                value={Math.round(image.width)}
                onChange={(v) =>
                  change(block, `width.${i}`, (b) => {
                    const target = b.images[i]!;
                    target.height = Math.max(1, (target.height * v) / target.width);
                    target.width = v;
                  })
                }
              />
              <div className="btn-row">
                <button type="button" className="btn btn-small" onClick={() => void add(i)}>
                  {t('figure.replace')}
                </button>
                <button type="button" className="btn btn-small" onClick={() => change(block, `remove.${i}`, (b) => void b.images.splice(i, 1))}>
                  {t('figure.remove')}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-small" onClick={() => void add()}>
        <Icon name="plus" />
        {t('figure.add')}
      </button>
      {error && (
        <p className="field-note is-error" role="alert">
          {error}
        </p>
      )}
      <RichField label={t('field.caption')} value={block.caption} onChange={(v) => change(block, 'caption', (b) => void (b.caption = v))} breaks />
      <LabelField block={block} />
    </>
  );
}

function Thumbnail({ image }: { image: FigureImage }) {
  const shown = useSyncExternalStore(subscribeResources, () => resourceShown(image.resource));
  return shown?.url ? <img src={shown.url} alt="" /> : <span className="no-image">{shown?.type.replace(/^image\//, '').toUpperCase() ?? '…'}</span>;
}

function TableForm({ block }: { block: BlockOf<'table'> }) {
  const t = useT();
  const show = useUi((s) => s.show);
  return (
    <>
      <p className="field-static">{t('table.size', { rows: block.rows.length, columns: block.columns.length })}</p>
      <button type="button" className="btn" onClick={() => show({ kind: 'table', id: block.id })}>
        <Icon name="table" />
        {t('table.edit')}
      </button>
      <RichField label={t('field.caption')} value={block.caption} onChange={(v) => change(block, 'caption', (b) => void (b.caption = v))} breaks />
      <RichField label={t('field.tableNotes')} value={block.notes} onChange={(v) => change(block, 'notes', (b) => void (b.notes = v))} breaks />
      <LabelField block={block} />
    </>
  );
}

function EquationForm({ block }: { block: BlockOf<'equation'> }) {
  const t = useT();
  const unknown = parseTex(block.tex).unknown;
  return (
    <>
      <TextAreaField
        label={t('field.tex')}
        hint={t('field.tex.hint')}
        error={unknown.length ? t('field.tex.unknown', { commands: [...new Set(unknown)].join(' ') }) : null}
        rows={4}
        maxLength={50_000}
        value={block.tex}
        onChange={(v) =>
          change(block, 'tex', (b) => {
            b.tex = v;
            // The formula Word stored no longer says the same.
            delete b.omml;
          })
        }
      />
      <CheckField
        label={t('field.numbered')}
        checked={!block.unnumbered}
        onChange={(on) =>
          change(block, `numbered.${on}`, (b) => {
            if (on) delete b.unnumbered;
            else b.unnumbered = true;
          })
        }
      />
      <LabelField block={block} disabled={block.unnumbered} />
    </>
  );
}

export function RemoveButton({ block }: { block: ObjectBlock }) {
  const t = useT();
  return <ToolButton label={t('object.remove')} icon="trash" onClick={() => editArticle(`body.remove.${block.id}`, (a) => void (a.body = a.body.filter((b) => b.id !== block.id)))} />;
}
