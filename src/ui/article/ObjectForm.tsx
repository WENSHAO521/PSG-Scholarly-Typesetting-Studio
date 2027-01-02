import { useEffect, useState, useSyncExternalStore } from 'react';
import { newId, type BlockOf, type Crop, type FigureImage } from '../../document/model';
import { useT } from '../../i18n';
import { mathmlToTex, toMathml, writeMathml } from '../../math/mathml';
import { parseTex } from '../../math/tex';
import { resourceShown, subscribeResources } from '../../resources/urls';
import { canPrint, imageResource, imageSize, isVector, MAX_IMAGE_BYTES, RESOURCE_TYPES, sniffImage, unsafePicture, type ResourceType } from '../../resources/resource';
import { pickFile } from '../../state/session';
import { useUi } from '../../state/ui';
import { loadResource, saveResource } from '../../storage/db';
import { CheckField, NumberField, SelectField, TextAreaField, TextField } from '../fields';
import { Icon } from '../Icon';
import { MathView } from '../MathView';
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

/** Reads a picture the user chose and keeps it. Null when it is no picture this app can print. */
export async function pickImage(): Promise<FigureImage | 'unsafe' | null | undefined> {
  const file = await pickFile('image/png,image/jpeg,image/tiff,.tif,.tiff,image/svg+xml,application/pdf,image/webp,image/gif,image/bmp');
  if (!file) return undefined;
  const bytes = file.size <= MAX_IMAGE_BYTES ? new Uint8Array(await file.arrayBuffer()) : null;
  const type = bytes && sniffImage(bytes);
  if (bytes && type && unsafePicture(bytes, type)) return 'unsafe';
  const resource = bytes && (await imageResource(bytes, MAX_IMAGE_BYTES, canPrint));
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
      else if (image === 'unsafe') setError(t('figure.unsafe'));
      // A new file shows something else, so only what was written about the picture stays.
      else if (image)
        change(block, `image.${Date.now()}`, (b) => {
          const before = replace === undefined ? undefined : b.images[replace];
          if (!before) b.images.push(image);
          else b.images.splice(replace!, 1, { ...image, alt: before.alt, ...(before.id && { id: before.id }), ...(before.caption && { caption: before.caption }) });
        });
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
              {block.images.length > 1 && (
                <RichField
                  label={t('figure.partCaption')}
                  value={image.caption ?? []}
                  onChange={(v) =>
                    change(block, `part.${i}`, (b) => {
                      if (v.length) b.images[i]!.caption = v;
                      else delete b.images[i]!.caption;
                    })
                  }
                />
              )}
              <PictureShape block={block} image={image} i={i} />
              <div className="btn-row">
                <ToolButton label={t('list.up', { name: `${i + 1}` })} icon="up" disabled={i === 0} onClick={() => change(block, `order.${Date.now()}`, (b) => void b.images.splice(i - 1, 0, ...b.images.splice(i, 1)))} />
                <ToolButton label={t('list.down', { name: `${i + 1}` })} icon="down" disabled={i === block.images.length - 1} onClick={() => change(block, `order.${Date.now()}`, (b) => void b.images.splice(i + 1, 0, ...b.images.splice(i, 1)))} />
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
      {block.images.length > 1 && (
        <div className="field-pair">
          <SelectField
            label={t('figure.parts')}
            value={block.parts ?? ''}
            options={[{ value: '', label: t('figure.parts.none') }, { value: 'A', label: 'A, B, C' }, { value: 'a', label: 'a, b, c' }, { value: '(a)', label: '(a), (b), (c)' }]}
            onChange={(v) =>
              change(block, 'parts', (b) => {
                if (!v) delete b.parts;
                else {
                  b.parts = v as 'A';
                  // Cross-references name a part by its id, whatever its letter becomes.
                  b.images.forEach((image) => (image.id ??= newId()));
                }
              })
            }
          />
          <SelectField
            label={t('figure.columns')}
            value={block.columns ?? 0}
            options={[{ value: 0, label: t('figure.columns.auto') }, ...Array.from({ length: Math.min(6, block.images.length) }, (_, n) => ({ value: n + 1, label: String(n + 1) }))]}
            onChange={(v) =>
              change(block, 'columns', (b) => {
                if (v) b.columns = v;
                else delete b.columns;
              })
            }
          />
        </div>
      )}
      <RichField label={t('field.caption')} value={block.caption} onChange={(v) => change(block, 'caption', (b) => void (b.caption = v))} breaks />
      <LabelField block={block} />
      <CreditFields block={block} />
    </>
  );
}

function CreditFields({ block }: { block: BlockOf<'figure' | 'table'> }) {
  const t = useT();
  const set = (key: 'source' | 'rights') => (v: string) =>
    change(block, key, (b) => {
      if (v) b[key] = v;
      else delete b[key];
    });
  return (
    <>
      <TextField label={t('field.source')} hint={t('field.source.hint')} value={block.source ?? ''} onChange={set('source')} />
      <TextField label={t('field.rights')} value={block.rights ?? ''} onChange={set('rights')} />
    </>
  );
}

/** What of a picture is shown, and whether it still has the proportions of its file. */
function PictureShape({ block, image, i }: { block: BlockOf<'figure'>; image: FigureImage; i: number }) {
  const t = useT();
  const [file, setFile] = useState<{ id: string; type: ResourceType; size: { width: number; height: number } | null } | null>(null);
  useEffect(() => {
    let current = true;
    void loadResource(image.resource).then((r) => current && r && setFile({ id: r.id, type: r.type, size: imageSize(r.bytes) }));
    return () => void (current = false);
  }, [image.resource]);
  const known = file?.id === image.resource ? file : null;
  const crop = image.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const set = (side: keyof Crop) => (percent: number) =>
    change(block, `crop.${i}.${side}`, (b) => {
      const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[side] as keyof Crop;
      const next = { ...crop, [side]: Math.min(percent / 100, 0.95 - crop[opposite]) };
      if (Object.values(next).some((v) => v > 0)) b.images[i]!.crop = next;
      else delete b.images[i]!.crop;
    });
  const stretched = known?.size && Math.abs((image.width / image.height) * (known.size.height / known.size.width) - 1) > 0.02;
  const name = known ? RESOURCE_TYPES[known.type].toUpperCase() : '';
  return (
    <>
      {known && <p className="field-note">{isVector(known.type) ? t('figure.vector', { type: name }) : known.size ? t('figure.facts', { type: name, width: known.size.width, height: known.size.height }) : name}</p>}
      {stretched && (
        <p className="field-note is-error">
          {t('check.image-stretched')}{' '}
          <button type="button" className="link-button" onClick={() => change(block, `ratio.${i}`, (b) => void (b.images[i]!.height = Math.max(1, (b.images[i]!.width * known.size!.height) / known.size!.width)))}>
            {t('figure.proportion.restore')}
          </button>
        </p>
      )}
      <details className="roles" open={image.crop !== undefined || undefined}>
        <summary>{t('figure.crop')}</summary>
        <div className="crop">
          {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
            <NumberField key={side} row label={t(`figure.crop.${side}`)} unit="%" min={0} max={90} step={1} value={Math.round(crop[side] * 1000) / 10} onChange={set(side)} />
          ))}
        </div>
        <p className="field-note">{t('figure.crop.note')}</p>
      </details>
    </>
  );
}

function Thumbnail({ image }: { image: FigureImage }) {
  const shown = useSyncExternalStore(subscribeResources, () => resourceShown(image.resource));
  const { crop } = image;
  // The same part of the picture as on the page.
  const inset = crop && `inset(${[crop.top, crop.right, crop.bottom, crop.left].map((v) => `${v * 100}%`).join(' ')})`;
  return shown?.url ? <img src={shown.url} alt="" style={inset ? { clipPath: inset } : undefined} /> : <span className="no-image">{shown?.type.replace(/^image\//, '').toUpperCase() ?? '…'}</span>;
}

function TableForm({ block }: { block: BlockOf<'table'> }) {
  const t = useT();
  const editTable = useUi((s) => s.editTable);
  return (
    <>
      <p className="field-static">{t('table.size', { rows: block.rows.length, columns: block.columns.length })}</p>
      <button type="button" className="btn" onClick={() => editTable(block.id)}>
        <Icon name="table" />
        {t('table.edit')}
      </button>
      <RichField label={t('field.caption')} value={block.caption} onChange={(v) => change(block, 'caption', (b) => void (b.caption = v))} breaks />
      <RichField label={t('field.tableNotes')} value={block.notes} onChange={(v) => change(block, 'notes', (b) => void (b.notes = v))} breaks />
      <LabelField block={block} />
      <CreditFields block={block} />
    </>
  );
}

function EquationForm({ block }: { block: BlockOf<'equation'> }) {
  const t = useT();
  const { unknown, node } = parseTex(block.tex);
  const [mathml, setMathml] = useState<string | null>(null);
  const [lost, setLost] = useState<string[]>([]);
  const convert = () => {
    let made: { tex: string; lost: string[] };
    try {
      made = mathmlToTex(mathml ?? '');
    } catch {
      made = { tex: '', lost: ['XML'] };
    }
    setLost(made.lost);
    if (made.lost.length || !made.tex) return;
    setMathml(null);
    change(block, `mathml.${Date.now()}`, (b) => {
      b.tex = made.tex;
      delete b.omml;
    });
  };
  return (
    <>
      {block.tex.trim() && (
        <div className="formula-preview" role="group" aria-label={t('equation.preview')}>
          <MathView element={toMathml(node, true)} />
        </div>
      )}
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
      <div className="btn-row">
        <button type="button" className="btn btn-small" aria-expanded={mathml !== null} onClick={() => setMathml(mathml === null ? '' : null)}>
          {t('equation.mathml')}
        </button>
        <button type="button" className="btn btn-small" disabled={!block.tex.trim() || unknown.length > 0} onClick={() => void navigator.clipboard.writeText(writeMathml(toMathml(node, true)))}>
          {t('equation.mathml.copy')}
        </button>
      </div>
      {mathml !== null && (
        <>
          <TextAreaField label={t('equation.mathml.label')} error={lost.length ? t('equation.mathml.failed', { names: lost.join(', ') }) : null} rows={4} maxLength={200_000} value={mathml} onChange={setMathml} />
          <button type="button" className="btn btn-small" disabled={!mathml.trim()} onClick={convert}>
            {t('equation.mathml.convert')}
          </button>
        </>
      )}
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
