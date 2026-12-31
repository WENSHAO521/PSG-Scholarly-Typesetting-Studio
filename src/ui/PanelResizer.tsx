import { useRef } from 'react';
import { useT } from '../i18n';
import { PANEL, useView, type Side } from '../state/view';

/** The edge between a panel and the pages: drag it, use the arrow keys, or double-click to restore the default width. */
export function PanelResizer({ side }: { side: Side }) {
  const t = useT();
  const width = useView((s) => (side === 'left' ? s.leftWidth : s.rightWidth));
  const setWidth = useView((s) => s.setWidth);
  const start = useRef<{ x: number; width: number } | null>(null);
  const direction = side === 'left' ? 1 : -1;
  return (
    <div
      className={`resizer is-${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={t(side === 'left' ? 'common.resizeLeft' : 'common.resizeRight')}
      aria-valuemin={PANEL[side].min}
      aria-valuemax={PANEL[side].max}
      aria-valuenow={width}
      tabIndex={0}
      onDoubleClick={() => setWidth(side, PANEL[side].initial)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        setWidth(side, width + (e.key === 'ArrowRight' ? 16 : -16) * direction);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, width };
      }}
      onPointerMove={(e) => {
        if (start.current) setWidth(side, start.current.width + (e.clientX - start.current.x) * direction);
      }}
      onLostPointerCapture={() => (start.current = null)}
    />
  );
}
