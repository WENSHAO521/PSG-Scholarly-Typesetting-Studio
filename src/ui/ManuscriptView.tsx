import { memo, useEffect, useMemo, type MouseEvent, type ReactNode } from 'react';
import { blockSourceText, isBlank, type Manuscript, type SourceBlock, type SourceInline } from '../docx/manuscript';
import type { Assignment, Role } from '../import/recognise';
import { useT, type Translate } from '../i18n';
import { canDraw, type Resource } from '../resources/resource';
import type { Mark } from '../document/model';

/** The manuscript as Word had it, block by block. The import review and the comparison with the original both use it. */

const TAGS = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', sup: 'sup', sub: 'sub' } as const;

function useImageUrls(images: readonly Resource[]): Map<string, string> {
  const urls = useMemo(() => new Map(images.filter((i) => canDraw(i.type)).map((i) => [i.id, URL.createObjectURL(new Blob([i.bytes], { type: i.type }))])), [images]);
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls]);
  return urls;
}

interface Props {
  manuscript: Manuscript;
  images: readonly Resource[];
  /** Blocks from the first to the second are marked. */
  range: [number, number] | null;
  onPick: (index: number, extend: boolean) => void;
  roles?: readonly Assignment[];
  /** What stands beside the picked block. */
  control?: ReactNode;
  only?: ReadonlySet<number>;
}

export function ManuscriptView({ manuscript, images, range, onPick, roles, control, only }: Props) {
  const t = useT();
  const urls = useImageUrls(images);
  const notes = useMemo(() => new Map(manuscript.notes.map((n, i) => [n.id, i + 1])), [manuscript]);
  const [from, to] = range ? [Math.min(...range), Math.max(...range)] : [-1, -1];
  let place = 'body';
  return (
    <div className="manuscript">
      {manuscript.blocks.map((block, i) => {
        if (isBlank(block) || (only && !only.has(i))) return null;
        const heading = block.place !== place ? block.place : null;
        place = block.place;
        const role = roles?.[i];
        return (
          <div key={i} data-block={i} className={`source${i >= from && i <= to ? ' is-picked' : ''}${role?.role === 'left-out' ? ' is-left-out' : ''}${role?.confidence === 'unsure' ? ' is-unsure' : ''}`}>
            {heading && <p className="source-place">{t(`source.${heading as SourceBlock['place']}`)}</p>}
            <button type="button" className="source-pick" aria-pressed={i >= from && i <= to} aria-label={`${role ? `${roleName(role.role, t)}: ` : ''}${blockSourceText(block).slice(0, 80)}`} onClick={(e: MouseEvent) => onPick(i, e.shiftKey)}>
              {role && <span className={`role is-${role.confidence}`}>{roleName(role.role, t)}</span>}
            </button>
            <Content block={block} manuscript={manuscript} urls={urls} notes={notes} t={t} />
            {i === to && control}
          </div>
        );
      })}
      {manuscript.notes.length > 0 && !only && (
        <section className="source-notes">
          <p className="source-place">{t('part.notes')}</p>
          {manuscript.notes.map((note, i) => (
            <p key={note.id}>
              <sup>{i + 1}</sup> <Runs content={note.content} manuscript={manuscript} urls={urls} notes={notes} t={t} />
            </p>
          ))}
        </section>
      )}
    </div>
  );
}

export function roleName(role: Role, t: Translate): string {
  if (role.startsWith('statement:')) return t(`statement.${role.slice(10) as 'funding'}`);
  return t(`role.${role as Exclude<Role, `statement:${string}`>}`);
}

interface Drawing {
  manuscript: Manuscript;
  urls: Map<string, string>;
  notes: Map<string, number>;
  t: Translate;
}

const Content = memo(function Content({ block, ...drawing }: { block: SourceBlock } & Drawing) {
  if (block.table) {
    return (
      <table className="cells is-small">
        <tbody>
          {block.table.rows.map((row, y) => (
            <tr key={y} className={y < block.table!.headerRows ? 'is-header' : undefined}>
              {row.map((cell, x) => (
                <td key={x} colSpan={cell.colSpan} rowSpan={cell.rowSpan} style={{ textAlign: cell.align }}>
                  <Runs content={cell.content} {...drawing} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  const large = block.heading !== null || block.size >= 14;
  return (
    <p className={`source-text${large ? ' is-large' : ''}`} style={{ textAlign: block.align === 'justify' ? 'left' : block.align, paddingLeft: block.list ? (block.list.level - 1) * 16 : undefined }}>
      {block.list && <span className="source-marker">{block.list.label || '•'} </span>}
      <Runs content={block.content} {...drawing} />
    </p>
  );
});

function Runs({ content, manuscript, urls, notes, t }: { content: readonly SourceInline[] } & Drawing) {
  return content.map((run, i) => {
    if ('math' in run) return <code key={i}>{run.math}</code>;
    if ('note' in run) return <sup key={i}>{notes.get(run.note)}</sup>;
    if ('picture' in run) {
      const picture = manuscript.pictures[run.picture]!;
      const url = picture.resource && urls.get(picture.resource);
      return url ? <img key={i} src={url} alt={picture.alt} style={{ width: picture.width }} /> : <span key={i} className="no-image">{t('source.noImage', { name: picture.name || t('object.figure') })}</span>;
    }
    if ('object' in run) return <span key={i} className="no-image">{t('source.object', { name: run.object })}</span>;
    const inner = (run.marks ?? []).reduceRight<ReactNode>((child, mark: Mark) => {
      const Tag = TAGS[mark];
      return <Tag>{child}</Tag>;
    }, run.text);
    return <span key={i} className={run.href ? 'link' : undefined}>{inner}</span>;
  });
}
