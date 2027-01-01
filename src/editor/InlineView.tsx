import type { ReactNode } from 'react';
import type { Inline, Mark } from '../document/model';
import { toInlineNodes } from './convert';
import type { Labels } from './labels';

const TAGS = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', sup: 'sup', sub: 'sub' } as const;

/** Inline content as it looks in an editor, without being one. */
export function InlineView({ content, labels }: { content: readonly Inline[]; labels: Labels }) {
  return content.map((run, i) => <Run key={i} run={run} labels={labels} />);
}

function Run({ run, labels }: { run: Inline; labels: Labels }) {
  const kind = 'math' in run ? 'math' : 'note' in run ? 'note' : 'cite' in run ? 'cite' : 'xref' in run ? 'xref' : null;
  const wrap = (inner: ReactNode, marks: readonly Mark[] = []) =>
    marks.reduceRight<ReactNode>((child, mark) => {
      const Tag = TAGS[mark];
      return <Tag>{child}</Tag>;
    }, inner);
  if (kind) return wrap(<span className={`mention is-${kind}`} data-label={labels.mention(toInlineNodes([run])[0]!)} />, 'marks' in run ? run.marks : undefined);
  const { text, marks, href } = run as Extract<Inline, { text: string }>;
  return href ? <span className="link">{wrap(text, marks)}</span> : wrap(text, marks);
}
