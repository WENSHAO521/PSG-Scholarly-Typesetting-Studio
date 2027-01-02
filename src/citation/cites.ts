import type { Article, Inline } from '../document/model';
import { articleContents } from '../document/numbering';

type Cite = Extract<Inline, { cite: string[] }>;
/** All citations in reading order, those inside notes where the note is referred to. */
export function citationsIn(article: Article): { cite: Cite; note: string | null }[] {
  const notes = new Map(article.notes.map((n) => [n.id, n.content]));
  const seen = new Set<string>();
  const found: { cite: Cite; note: string | null }[] = [];
  const walk = (content: readonly Inline[], note: string | null) => {
    for (const run of content) {
      if ('cite' in run) found.push({ cite: run, note });
      else if ('note' in run && !seen.has(run.note)) {
        seen.add(run.note);
        walk(notes.get(run.note) ?? [], run.note);
      }
    }
  };
  for (const content of articleContents(article)) walk(content, null);
  for (const n of article.notes) if (!seen.has(n.id)) walk(n.content, n.id);
  return found;
}
