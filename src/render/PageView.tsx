import { memo, useSyncExternalStore } from 'react';
import { samePart, type ArticleLanguage, type ArticlePart } from '../document/model';
import { cssFont } from '../layout/measure';
import type { Fragment, Page, PageItem, PageSize } from '../layout/model';
import { resourceUrl, subscribeResources } from './resourceUrls';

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
  if (item.type === 'image') return <ResourceImage item={item} />;
  return (
    <g className={item.source ? 'page-line is-linked' : 'page-line'} data-item={index} transform={`translate(${item.x} ${item.y})`} fill={item.color} opacity={item.placeholder ? 0.55 : undefined}>
      {item.line.fragments.map((fragment, i) => (
        <Text key={i} fragment={fragment} />
      ))}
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
    if (item.type !== 'text' || !item.source || !samePart(item.source, selection)) continue;
    const size = Math.max(0, ...item.line.fragments.map((f) => f.size));
    top = Math.min(top, item.y - size);
    bottom = Math.max(bottom, item.y + size * 0.3);
    left = Math.min(left, item.x);
  }
  return bottom > top ? <rect className="page-selection" x={left - 10} y={top} width={2} height={bottom - top} /> : null;
}

function ResourceImage({ item }: { item: Extract<PageItem, { type: 'image' }> }) {
  const url = useSyncExternalStore(subscribeResources, () => resourceUrl(item.resource));
  return url ? <image x={item.x} y={item.y} width={item.width} height={item.height} href={url} /> : null;
}
