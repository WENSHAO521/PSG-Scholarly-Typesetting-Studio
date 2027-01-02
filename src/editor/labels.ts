import type { Article } from '../document/model';
import { citationForm, numberArticle, referenceText, UNRESOLVED, type Numbering } from '../document/numbering';
import type { JournalMaster } from '../master/model';
import type { Node } from 'prosemirror-model';

/** What notes, citations and cross-references show at the moment. Shared by every editor on screen. */
export interface Labels {
  numbering: Numbering;
  mention: (node: Node) => string;
}

let known: { article: Article; style: string; labels: Labels } | null = null;

export function labelsFor(article: Article, master: JournalMaster): Labels {
  const style = citationForm(master.style.references);
  if (known?.article === article && known.style === style) return known.labels;
  const numbering = numberArticle(article);
  const mention = (node: Node): string => {
    const { attrs } = node;
    const text = (attrs.text as string | null) ?? undefined;
    switch (node.type.name) {
      case 'note':
        return String(numbering.notes.get(attrs.note as string) ?? UNRESOLVED);
      case 'cite':
        return referenceText({ cite: attrs.cite as string[], text }, numbering, article.references, style);
      case 'xref':
        return referenceText({ xref: attrs.xref as string, text }, numbering, article.references, style);
      default:
        return (attrs.tex as string) || '∑';
    }
  };
  known = { article, style, labels: { numbering, mention } };
  return known.labels;
}

/** Changes exactly when any label may read differently, so editors redraw no more often than that. */
export function labelsKey({ numbering }: Labels, article: Article): string {
  return JSON.stringify([[...numbering.notes], [...numbering.mentions], article.references.length && [...numbering.references.keys()]]);
}
