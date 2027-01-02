import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ArticlePart } from '../document/model';
import { useT } from '../i18n';
import type { Project } from '../project/model';
import { useEditor } from '../state/store';
import { useView, ZOOM } from '../state/view';
import { usePage } from '../typeset/pages';
import type { PageInfo, Region, Typeset } from '../typeset/protocol';
import { MM, partLabel } from '../typeset/sheet';
import { DesignLayer, GROUP_OF, showSettings } from './DesignLayer';
import { PageView, type Guides } from './PageView';

function groupOf(part: ArticlePart, { article }: Project): string {
  if (typeof part === 'string') return GROUP_OF[part] ?? 'body';
  if ('note' in part || 'reference' in part) return 'references';
  if ('statement' in part) return 'body';
  const block = article.body.find((b) => b.id === part.block);
  return block?.type === 'heading' ? 'headings' : block && ['figure', 'table', 'equation'].includes(block.type) ? 'objects' : 'body';
}

/** Keep in step with .pages in shell.css. */
const GUTTER = 24;
/** CSS pixels per point. */
const PX = 96 / 72;

/** The pages, scrolling vertically, one or two beside each other. Only those near the visible area are drawn, so length costs nothing. */
export function Workspace({ project, result, busy, error, designing = false }: { project: Project; result: Typeset | null; busy: boolean; error: string | null; designing?: boolean }) {
  const t = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const { zoom, report, spread, thumbnails, guides: showGuides, goal } = useView();
  const selection = useEditor((s) => s.selection);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [visible, setVisible] = useState({ first: 0, last: 1 });

  const pages = result?.inspection.pages;
  const count = pages?.length ?? 0;
  const { page: paper } = project.master.style;
  const width = (pages?.[0]?.width ?? paper.width * MM) * PX;
  const height = (pages?.[0]?.height ?? paper.height * MM) * PX;
  // In a facing view odd page numbers stand on the right, as in a printed issue.
  const offset = spread && (pages?.[0]?.number ?? 1) % 2 === 1 ? 1 : 0;
  const across = spread ? 2 : 1;
  const rows = Math.ceil((count + offset) / across);
  const fitWidth = (viewport.width - 2 * GUTTER) / (width * across);
  const fitPage = Math.min(fitWidth, (viewport.height - 2 * GUTTER) / height);
  const wanted = zoom === 'width' ? Math.min(fitWidth, 2) : zoom === 'page' ? fitPage : zoom;
  const scale = viewport.width ? Math.min(ZOOM.max, Math.max(ZOOM.min, wanted)) : 1;
  const stride = height * scale + GUTTER;

  useLayoutEffect(() => {
    const element = scroller.current!;
    const measure = () => setViewport({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const onScroll = useCallback(() => {
    const element = scroller.current;
    if (!element || !count) return;
    centre.current = (element.scrollLeft + element.clientWidth / 2) / element.scrollWidth;
    const top = element.scrollTop - GUTTER;
    const first = Math.max(0, Math.floor((top - element.clientHeight * 0.75) / stride));
    const last = Math.min(rows - 1, Math.floor((top + 1.75 * element.clientHeight) / stride));
    setVisible((v) => (v.first === first && v.last === last ? v : { first, last }));
    const row = Math.floor((top + element.clientHeight / 2) / stride);
    report({ page: Math.min(count, Math.max(1, row * across - offset + 1)), count });
  }, [count, rows, across, offset, stride, report]);

  // Zooming keeps the same place of the article in view; a page wider than the window starts out centred.
  const shownStride = useRef(stride);
  const centre = useRef(0.5);
  useLayoutEffect(() => {
    const element = scroller.current!;
    if (shownStride.current !== stride) {
      const middle = element.clientHeight / 2;
      element.scrollTop = ((element.scrollTop + middle - GUTTER) / shownStride.current) * stride + GUTTER - middle;
      shownStride.current = stride;
      element.scrollLeft = centre.current * element.scrollWidth - element.clientWidth / 2;
    }
    report({ scale });
    onScroll();
  }, [stride, scale, report, onScroll]);

  useEffect(() => {
    scroller.current!.scrollTop = 0;
  }, [project.id]);

  // Going to a page by number, from the status bar or a thumbnail.
  useEffect(() => {
    if (goal) scroller.current!.scrollTop = Math.floor((goal.page - 1 + offset) / across) * stride + (goal.y ? Math.max(0, goal.y * PX * scale - 80) : 0) + (goal.page > 1 ? GUTTER / 2 : 0);
    // Only a new goal moves the pages, not a new zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal]);

  const byPage = useMemo(() => {
    const list: Region[][] = (pages ?? []).map(() => []);
    result?.inspection.regions.forEach((r) => list[r.page]?.push(r));
    return list;
  }, [result, pages]);

  // Bring a part selected or moved elsewhere into view, once, as soon as it has been laid out.
  const sought = useRef<ArticlePart | null>(null);
  useEffect(() => {
    sought.current = selection;
    // A break moves the part to another page; the view goes along.
  }, [selection, project.adjustments]);
  useEffect(() => {
    const element = scroller.current!;
    const target = sought.current && result?.inspection.regions.find((r) => r.id === partLabel(sought.current!));
    if (!target) return;
    sought.current = null;
    const y = GUTTER + Math.floor((target.page + offset) / across) * stride + target.y * PX * scale;
    const margin = Math.min(80, element.clientHeight / 4);
    if (y < element.scrollTop + margin || y > element.scrollTop + element.clientHeight - margin) element.scrollTop = y - element.clientHeight / 3;
  }, [selection, result, stride, scale, across, offset]);

  // Ctrl or Command with the wheel zooms the pages instead of the whole interface.
  useEffect(() => {
    const element = scroller.current!;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const next = useView.getState().scale * Math.exp(-event.deltaY / 400);
      useView.getState().setZoom(Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, next)) * 100) / 100);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const guidesOf = (info: PageInfo): Guides | null => {
    if (!showGuides) return null;
    const { margins, gutter, columns, facing } = paper;
    const mirrored = facing && info.number % 2 === 0;
    return { left: (mirrored ? margins.right : margins.left) * MM, right: (mirrored ? margins.left : margins.right) * MM, top: margins.top * MM, bottom: margins.bottom * MM, columns, gutter: gutter * MM };
  };

  const selectPart = useEditor((s) => s.select);
  // While a master is designed, a click on a part of the page leads to the settings behind it.
  const select = useCallback((part: ArticlePart) => (designing ? showSettings(groupOf(part, project)) : selectPart(part)), [designing, selectPart, project]);
  return (
    <main className="workspace" aria-label={t('preview.label')}>
      {thumbnails && result && <Thumbnails result={result} />}
      <div className="pages-scroll" ref={scroller} onScroll={onScroll} tabIndex={0} role="region" aria-label={t('preview.label')} aria-busy={busy}>
        {result && pages ? (
          <div className="pages">
            {Array.from({ length: rows }, (_, row) => (
              <div className="page-row" key={row}>
                {Array.from({ length: across }, (_, i) => {
                  const index = row * across + i - offset;
                  const info = pages[index];
                  if (!info) return spread && <div key={i} className="page-blank" style={{ width: width * scale, height: height * scale }} />;
                  return (
                    <div className="page" key={i} role="group" aria-label={t('preview.page', { n: index + 1, total: count })} style={{ width: info.width * PX * scale, height: info.height * PX * scale }}>
                      {row >= visible.first && row <= visible.last && <PageView run={result.run} index={index} info={info} regions={byPage[index]!} language={project.article.language} selection={designing ? null : selection} guides={guidesOf(info)} onSelect={select} />}
                      {designing && row >= visible.first && row <= visible.last && <DesignLayer index={index} info={info} regions={byPage[index]!} />}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <p className={`pages-note${error ? ' is-error' : ''}`} role="status">
            {error ? t('status.failed', { message: error }) : t('preview.preparing')}
          </p>
        )}
      </div>
    </main>
  );
}

const THUMB = { width: 84, gap: 14 };

/** Small pictures of all pages. They are the same drawings as the pages themselves, so nothing is drawn twice. */
function Thumbnails({ result }: { result: Typeset }) {
  const t = useT();
  const { page: current, goTo } = useView();
  const list = useRef<HTMLDivElement>(null);
  const { pages } = result.inspection;
  const height = (THUMB.width * pages[0]!.height) / pages[0]!.width;
  const stride = height + THUMB.gap + 18;
  const [visible, setVisible] = useState({ first: 0, last: 8 });
  const onScroll = useCallback(() => {
    const element = list.current!;
    setVisible({ first: Math.floor(element.scrollTop / stride) - 1, last: Math.ceil((element.scrollTop + element.clientHeight) / stride) + 1 });
  }, [stride]);
  useLayoutEffect(onScroll, [onScroll, pages.length]);
  useEffect(() => {
    const element = list.current!;
    const top = (current - 1) * stride;
    if (top < element.scrollTop || top + stride > element.scrollTop + element.clientHeight) element.scrollTop = top - element.clientHeight / 3;
  }, [current, stride]);
  return (
    <nav className="thumbnails" aria-label={t('view.thumbnails')} ref={list} onScroll={onScroll}>
      {pages.map((info, i) => (
        <button type="button" key={i} className="thumbnail" style={{ height: stride }} aria-current={current === i + 1 ? 'page' : undefined} aria-label={t('preview.page', { n: i + 1, total: pages.length })} onClick={() => goTo(i + 1)}>
          <span className="thumbnail-sheet" style={{ width: THUMB.width, height }}>
            {i >= visible.first && i <= visible.last && <Thumbnail run={result.run} index={i} />}
          </span>
          <span className="num">{info.number}</span>
        </button>
      ))}
    </nav>
  );
}

function Thumbnail({ run, index }: { run: number; index: number }) {
  const { drawn } = usePage(run, index);
  return drawn && <img src={drawn.url} alt="" draggable={false} />;
}
