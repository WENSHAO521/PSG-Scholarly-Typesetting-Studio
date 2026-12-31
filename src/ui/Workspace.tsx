import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { samePart, type ArticlePart } from '../document/model';
import { useT } from '../i18n';
import type { LayoutResult, Page } from '../layout/model';
import { PX_PER_PT } from '../layout/units';
import type { Project } from '../project/model';
import { PageView } from '../render/PageView';
import { useEditor } from '../state/store';
import { useView, ZOOM } from '../state/view';

/** Keep in step with .pages in shell.css. */
const GUTTER = 24;

/** The pages, scrolling vertically. Only pages near the visible area are drawn, so length costs nothing. */
export function Workspace({ project, layout, busy }: { project: Project; layout: LayoutResult | null; busy: boolean }) {
  const t = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const zoom = useView((s) => s.zoom);
  const report = useView((s) => s.report);
  const selection = useEditor((s) => s.selection);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [visible, setVisible] = useState({ first: 0, last: 2 });

  const width = (layout?.size.width ?? 595) * PX_PER_PT;
  const height = (layout?.size.height ?? 842) * PX_PER_PT;
  const fitWidth = (viewport.width - 2 * GUTTER) / width;
  const fitPage = Math.min(fitWidth, (viewport.height - 2 * GUTTER) / height);
  const wanted = zoom === 'width' ? Math.min(fitWidth, 2) : zoom === 'page' ? fitPage : zoom;
  const scale = viewport.width ? Math.min(ZOOM.max, Math.max(ZOOM.min, wanted)) : 1;
  const stride = height * scale + GUTTER;
  const count = layout?.pages.length ?? 0;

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
    const first = Math.max(0, Math.floor((top - element.clientHeight) / stride));
    const last = Math.min(count - 1, Math.floor((top + 2 * element.clientHeight) / stride));
    setVisible((v) => (v.first === first && v.last === last ? v : { first, last }));
    report({ page: Math.min(count, Math.max(1, Math.floor((top + element.clientHeight / 2) / stride) + 1)) });
  }, [count, stride, report]);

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

  // Bring a part selected elsewhere into view, once, as soon as it has been laid out.
  const sought = useRef<ArticlePart | null>(null);
  useEffect(() => {
    sought.current = selection;
  }, [selection]);
  useEffect(() => {
    const element = scroller.current!;
    const target = sought.current && layout && find(layout, sought.current);
    if (!target) return;
    sought.current = null;
    const y = GUTTER + target.page * stride + target.y * PX_PER_PT * scale;
    const margin = Math.min(80, element.clientHeight / 4);
    if (y < element.scrollTop + margin || y > element.scrollTop + element.clientHeight - margin) element.scrollTop = y - element.clientHeight / 3;
  }, [selection, layout, stride, scale]);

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

  const select = useEditor((s) => s.select);
  return (
    <main className="workspace" aria-label={t('preview.label')}>
      <div className="pages-scroll" ref={scroller} onScroll={onScroll} tabIndex={0} role="region" aria-label={t('preview.label')} aria-busy={busy}>
        {layout ? (
          <div className="pages">
            {layout.pages.map((page, i) => (
              <div className="page" key={i} style={{ width: width * scale, height: height * scale }}>
                {i >= visible.first && i <= visible.last && <PageView page={page} size={layout.size} language={project.article.language} selection={shows(page, selection) ? selection : null} onSelect={select} label={t('preview.page', { n: i + 1, total: count })} />}
              </div>
            ))}
          </div>
        ) : (
          <p className="pages-note" role="status">
            {t('preview.preparing')}
          </p>
        )}
      </div>
    </main>
  );
}

const shows = (page: Page, part: ArticlePart) => page.items.some((item) => item.source && samePart(item.source, part));

function find(layout: LayoutResult, part: ArticlePart): { page: number; y: number } | null {
  for (const [page, { items }] of layout.pages.entries()) {
    const item = items.find((i) => i.source && samePart(i.source, part));
    if (item) return { page, y: item.y };
  }
  return null;
}
