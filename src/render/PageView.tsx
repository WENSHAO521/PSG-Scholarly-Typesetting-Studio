import { memo, useSyncExternalStore } from 'react';
import { samePart, type ArticleLanguage, type ArticlePart } from '../document/model';
import { cssFont } from '../layout/measure';
import type { Fragment, Page, PageItem, PageSize, Shape } from '../layout/model';
import { resourceShown, subscribeResources } from './resourceUrls';

/** Draws one laid-out page as SVG. Every measure comes from the layout; this component decides nothing about the page. */
export const PageView = memo(function PageView({ page, size, language, selection, onSelect, label }: { page: Page; size: PageSize; language: ArticleLanguage; selection: ArticlePart | null; onSelect: (part: ArticlePart) => void; label: string }) {
  return (
    <svg
      className="page-svg"
      viewBox={`0 0 ${size.width} ${size.height}`}
      lang={language}
      role="img"
      aria-label={label}
      onClick={(event) => {
        const index = (event.target as Element).closest('[data-item]')?.getAttribute('data-item');
        const source = index ? page.items[Number(index)]?.source : undefined;
        if (source) onSelect(source);
      }}
    >
      {selection && <SelectionBar items={page.items} selection={selection} />}
      {page.items.map((item, i) => (
        <Item key={i} index={i} item={item} />
      ))}
    </svg>
  );
});

function Item({ item, index }: { item: PageItem; index: number }) {
  if (item.type === 'rule') return <rect x={item.x} y={item.y} width={item.width} height={item.thickness} fill={item.color} />;
  if (item.type === 'image') return <ResourceImage item={item} index={index} />;
  if (item.type === 'frame') return <Frame item={item} index={index} />;
  return (
    <g className={item.source ? 'page-line is-linked' : 'page-line'} data-item={index} transform={`translate(${item.x} ${item.y})`} fill={item.color} opacity={item.placeholder ? 0.55 : undefined}>
      {item.line.fragments.map((fragment, i) => (
        <Text key={i} fragment={fragment} />
      ))}
      {item.line.shapes?.map((shape, i) => (
        <Drawn key={i} shape={shape} color={item.color} />
      ))}
    </g>
  );
}

/** Fraction bars, roots and brackets of formulas. */
const Drawn = ({ shape, color }: { shape: Shape; color: string }) =>
  shape.type === 'rule' ? <rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} /> : <path d={shape.d} transform={`translate(${shape.x} ${shape.y})`} fill="none" stroke={color} strokeWidth={shape.width} strokeLinejoin="round" strokeLinecap="round" />;

/** The place of a picture that is missing or cannot be drawn. */
function Frame({ item, index, note }: { item: { x: number; y: number; width: number; height: number; color?: string; source?: ArticlePart }; index: number; note?: string }) {
  return (
    <g className={item.source ? 'page-frame is-linked' : 'page-frame'} data-item={index}>
      <rect x={item.x + 0.25} y={item.y + 0.25} width={Math.max(0, item.width - 0.5)} height={Math.max(0, item.height - 0.5)} fill="#f4f5f2" stroke={item.color ?? '#8a918c'} strokeWidth={0.5} strokeDasharray="3 2" />
      {note && (
        <text x={item.x + item.width / 2} y={item.y + item.height / 2 + 3} textAnchor="middle" fill="#5a6068" style={{ font: '9px "Source Sans 3", sans-serif' }}>
          {note}
        </text>
      )}
    </g>
  );
}

function Text({ fragment }: { fragment: Fragment }) {
  return (
    <text
      x={fragment.x}
      y={fragment.dy}
      style={{
        font: cssFont(fragment.font, `${fragment.size}px`),
        letterSpacing: fragment.letterSpacing ? `${fragment.letterSpacing}px` : undefined,
        wordSpacing: fragment.wordSpacing ? `${fragment.wordSpacing}px` : undefined,
        textDecoration: fragment.decoration,
      }}
    >
      {fragment.text}
    </text>
  );
}

/** A bar in the margin beside the selected part, so the text itself keeps its true appearance. */
function SelectionBar({ items, selection }: { items: readonly PageItem[]; selection: ArticlePart }) {
  let top = Infinity;
  let bottom = -Infinity;
  let left = Infinity;
  for (const item of items) {
    if (!item.source || !samePart(item.source, selection)) continue;
    const size = item.type === 'text' ? Math.max(0, ...item.line.fragments.map((f) => f.size), item.line.ascent ?? 0) : 0;
    const below = item.type === 'text' ? Math.max(size * 0.3, item.line.descent ?? 0) : item.type === 'rule' ? item.thickness : item.height;
    top = Math.min(top, item.y - size);
    bottom = Math.max(bottom, item.y + below);
    left = Math.min(left, item.x);
  }
  return bottom > top ? <rect className="page-selection" x={left - 10} y={top} width={2} height={bottom - top} /> : null;
}

function ResourceImage({ item, index }: { item: Extract<PageItem, { type: 'image' }>; index: number }) {
  const shown = useSyncExternalStore(subscribeResources, () => resourceShown(item.resource));
  if (!shown) return null;
  if (!shown.url) return <Frame item={item} index={index} note={shown.type.replace(/^image\//, '').toUpperCase()} />;
  return <image className={item.source ? 'is-linked' : undefined} data-item={index} x={item.x} y={item.y} width={item.width} height={item.height} href={shown.url} preserveAspectRatio="none" />;
}
