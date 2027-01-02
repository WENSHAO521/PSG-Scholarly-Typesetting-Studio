import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useT } from '../i18n';
import { RANGE, type FixedElement } from '../master/model';
import { useDesigner } from '../state/designer';
import type { PageInfo, Region } from '../typeset/protocol';
import { MM } from '../typeset/sheet';

/** Edges closer than this line up. In millimetres. */
const SNAP = 1.5;
const half = (value: number) => Math.round(value * 2) / 2;
const tenth = (value: number) => Math.round(value * 10) / 10;
type Side = 'top' | 'bottom' | 'left' | 'right';

/** Opens the settings behind a part of the page. */
export function showSettings(group: string) {
  const element = document.querySelector<HTMLDetailsElement>(`.properties details[data-group="${group}"]`);
  if (!element) return;
  element.open = true;
  element.scrollIntoView({ block: 'start' });
  element.querySelector('summary')?.focus();
}
export const GROUP_OF: Record<string, string> = { title: 'front', authors: 'front', abstract: 'front', keywords: 'front', translations: 'front', publication: 'masthead', notes: 'references', references: 'references', statements: 'body' };

const standsOn = (e: FixedElement, index: number, number: number) => e.pages === 'all' || (e.pages === 'first' && index === 0) || (e.pages === 'later' && index > 0) || (e.pages === 'odd' && number % 2 === 1) || (e.pages === 'even' && number % 2 === 0);

/**
 * What can be taken hold of on a page while a master is designed: its margins and the elements at fixed places.
 * The text itself cannot be dragged, because where it stands follows from the settings on every page.
 */
export function DesignLayer({ index, info, regions }: { index: number; info: PageInfo; regions: readonly Region[] }) {
  const t = useT();
  const board = useDesigner((s) => s.board)!;
  const chosen = useDesigner((s) => s.chosen);
  const edit = useDesigner((s) => s.edit);
  const svg = useRef<SVGSVGElement>(null);
  const [lines, setLines] = useState<{ x?: number; y?: number }>({});
  const drag = useRef<{ key: string; x: number; y: number; move: (dx: number, dy: number, free: boolean) => void } | null>(null);
  const { page, fixed } = board.style;
  const [width, height] = [info.width / MM, info.height / MM];
  const mirrored = page.facing && info.number % 2 === 0;
  const left = mirrored ? page.margins.right : page.margins.left;
  const right = mirrored ? page.margins.left : page.margins.right;
  const top = index === 0 && page.firstTop !== null ? page.firstTop : page.margins.top;

  const begin = (event: PointerEvent, key: string, move: (dx: number, dy: number, free: boolean) => void) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    drag.current = { key: `${key}.${Date.now()}`, x: event.clientX, y: event.clientY, move };
  };
  const onMove = (event: PointerEvent) => {
    const { current } = drag;
    if (!current || !svg.current) return;
    const scale = width / svg.current.getBoundingClientRect().width;
    current.move((event.clientX - current.x) * scale, (event.clientY - current.y) * scale, event.altKey);
  };
  const end = () => {
    drag.current = null;
    setLines({});
  };

  const dragMargin = (side: Side) => (event: PointerEvent) => {
    const own: Side = mirrored && side === 'left' ? 'right' : mirrored && side === 'right' ? 'left' : side;
    const first = side === 'top' && index === 0 && page.firstTop !== null;
    const start = first ? page.firstTop! : page.margins[own];
    begin(event, `margin.${own}`, (dx, dy) => {
      const by = side === 'left' ? dx : side === 'right' ? -dx : side === 'top' ? dy : -dy;
      const value = Math.min(RANGE.marginMm.max, Math.max(RANGE.marginMm.min, half(start + by)));
      edit(drag.current!.key, (b) => void (first ? (b.style.page.firstTop = value) : (b.style.page.margins[own] = value)));
    });
  };

  /** The nearest line that one of the element's edges or its middle comes close to. */
  const snapTo = (at: number, size: number, targets: readonly number[]) => {
    let best: { at: number; line: number; off: number } | null = null;
    for (const target of targets) {
      for (const part of [0, size / 2, size]) {
        const off = Math.abs(at + part - target);
        if (off < SNAP && (!best || off < best.off)) best = { at: target - part, line: target, off };
      }
    }
    return best;
  };
  const limit = (value: number) => Math.min(RANGE.placeMm.max, Math.max(0, tenth(value)));
  const dragElement = (element: FixedElement) => (event: PointerEvent) => {
    useDesigner.setState({ chosen: element.id });
    const others = fixed.filter((e) => e.id !== element.id && standsOn(e, index, info.number));
    const xs = [0, left, width / 2, width - right, width, ...others.flatMap((e) => [e.x, e.x + e.width])];
    const ys = [0, top, height / 2, height - page.margins.bottom, height, ...others.flatMap((e) => [e.y, e.y + e.height])];
    begin(event, `fixed.${element.id}.move`, (dx, dy, free) => {
      const [sx, sy] = free ? [null, null] : [snapTo(element.x + dx, element.width, xs), snapTo(element.y + dy, element.height, ys)];
      setLines({ x: sx?.line, y: sy?.line });
      edit(drag.current!.key, (b) => {
        const e = b.style.fixed.find((f) => f.id === element.id);
        if (e) Object.assign(e, { x: limit(sx?.at ?? half(element.x + dx)), y: limit(sy?.at ?? half(element.y + dy)) });
      });
    });
  };
  const resize = (element: FixedElement) => (event: PointerEvent) =>
    begin(event, `fixed.${element.id}.size`, (dx, dy) =>
      edit(drag.current!.key, (b) => {
        const e = b.style.fixed.find((f) => f.id === element.id);
        if (e) Object.assign(e, { width: Math.min(450, Math.max(1, half(element.width + dx))), ...(element.kind === 'rule' ? {} : { height: Math.min(450, Math.max(1, half(element.height + dy))) }) });
      }),
    );
  const onKeyDown = (element: FixedElement) => (event: KeyboardEvent) => {
    const step = event.shiftKey ? 5 : 0.5;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      edit(`fixed.remove.${element.id}`, (b) => void (b.style.fixed = b.style.fixed.filter((e) => e.id !== element.id)));
    }
    if (!by) return;
    event.preventDefault();
    edit(`fixed.${element.id}.nudge`, (b) => {
      const e = b.style.fixed.find((f) => f.id === element.id);
      if (e) Object.assign(e, { x: limit(e.x + by[0]!), y: limit(e.y + by[1]!) });
    });
  };

  const margins: [Side, number, number, number, number][] = [
    ['left', left, 0, left, height],
    ['right', width - right, 0, width - right, height],
    ['top', 0, top, width, top],
    ['bottom', 0, height - page.margins.bottom, width, height - page.margins.bottom],
  ];
  const nameOf = (e: FixedElement) => (e.kind === 'field' ? t(`running.${e.field}`) : t(`fixed.${e.kind}`));
  return (
    <svg ref={svg} className="design-layer" viewBox={`0 0 ${width} ${height}`} role="group" aria-label={t('designer.layer')} onPointerMove={onMove} onPointerUp={end} onPointerCancel={end}>
      {regions.filter((r) => r.id === '~header' || r.id === '~footer').map((r, i) => (
        <rect key={i} className="page-region" x={r.x / MM - 1} y={r.y / MM - 1} width={r.width / MM + 2} height={r.height / MM + 2} onClick={() => showSettings('running')} />
      ))}
      {margins.map(([side, x1, y1, x2, y2]) => (
        <g key={side} className="design-margin">
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
          <line className={`design-grip is-${side === 'left' || side === 'right' ? 'x' : 'y'}`} data-margin={side} x1={x1} y1={y1} x2={x2} y2={y2} onPointerDown={dragMargin(side)}>
            <title>{t('designer.margin', { side: t(`props.${side}`) })}</title>
          </line>
        </g>
      ))}
      {fixed.filter((e) => standsOn(e, index, info.number)).map((e) => (
        <g key={e.id} className={`design-element${e.id === chosen ? ' is-chosen' : ''}`}>
          {/* Thin rules get a wider place to take hold of. */}
          <rect x={e.x - Math.max(0, 1.5 - e.width) / 2} y={e.y - Math.max(0, 1.5 - e.height) / 2} width={Math.max(1.5, e.width)} height={Math.max(1.5, e.height)} tabIndex={0} role="button" aria-label={nameOf(e)} aria-pressed={e.id === chosen} data-fixed={e.id} onPointerDown={dragElement(e)} onKeyDown={onKeyDown(e)} onFocus={() => useDesigner.setState({ chosen: e.id })} />
          {e.id === chosen && <rect className="design-handle" x={e.x + e.width - 1} y={e.y + e.height - 1} width={2} height={2} onPointerDown={resize(e)} />}
        </g>
      ))}
      {lines.x !== undefined && <line className="design-snap" x1={lines.x} y1={0} x2={lines.x} y2={height} />}
      {lines.y !== undefined && <line className="design-snap" x1={0} y1={lines.y} x2={width} y2={lines.y} />}
    </svg>
  );
}
