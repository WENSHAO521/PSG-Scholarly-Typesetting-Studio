import { memo } from 'react';
import { samePart, type ArticleLanguage, type ArticlePart } from '../document/model';
import { usePage } from '../typeset/pages';
import type { PageInfo, Region } from '../typeset/protocol';
import { labelPart } from '../typeset/sheet';

export interface Guides {
  left: number;
  right: number;
  top: number;
  bottom: number;
  columns: number;
  gutter: number;
}

interface Props {
  run: number;
  index: number;
  info: PageInfo;
  regions: readonly Region[];
  language: ArticleLanguage;
  selection: ArticlePart | null;
  guides: Guides | null;
  onSelect: (part: ArticlePart) => void;
}

/** One page: the engine's own drawing, and over it the places a click can lead to. This component decides nothing about the page. */
export const PageView = memo(function PageView({ run, index, info, regions, language, selection, guides, onSelect }: Props) {
  const { drawn, current } = usePage(run, index);
  return (
    <>
      {drawn && <img className="page-image" src={drawn.url} alt="" draggable={false} data-current={current} />}
      <svg className="page-overlay" viewBox={`0 0 ${info.width} ${info.height}`} aria-hidden="true">
        {guides && <GuideLines info={info} guides={guides} />}
        {regions.map((region, i) => {
          const part = labelPart(region.id);
          if (!part) return null;
          const chosen = selection !== null && samePart(part, selection);
          return (
            <g key={i}>
              {chosen && <rect className="page-selection" x={region.x - 9} y={region.y} width={2} height={region.height} />}
              <rect className="page-region" data-part={region.id} x={region.x - 2} y={region.y - 1} width={region.width + 4} height={region.height + 2} onClick={() => onSelect(part)} />
            </g>
          );
        })}
      </svg>
      <div className="visually-hidden page-text" lang={language}>
        {drawn?.text}
      </div>
    </>
  );
});

function GuideLines({ info, guides: { left, right, top, bottom, columns, gutter } }: { info: PageInfo; guides: Guides }) {
  const width = (info.width - left - right - gutter * (columns - 1)) / columns;
  const height = info.height - top - bottom;
  return (
    <g className="page-guides">
      {Array.from({ length: columns }, (_, i) => (
        <rect key={i} x={left + i * (width + gutter)} y={top} width={Math.max(0, width)} height={Math.max(0, height)} />
      ))}
    </g>
  );
}
