import type { Node } from 'prosemirror-model';
import { citeKey, type Styled } from '../citation/apply';
import type { Article } from '../document/model';
import { citationForm, numberArticle, referenceText, UNRESOLVED, type Numbering } from '../document/numbering';
import type { JournalMaster } from '../master/model';
import { readMore } from './convert';

/** What notes, citations and cross-references show at the moment. Shared by every editor on screen. */
export interface Labels {
  numbering: Numbering;
  mention: (node: Node) => string;
  /** As the citation style words them, by `citeKey`. */
  citations: ReadonlyMap<string, string> | null;
}

/** A citation of a note style is a whole note, which would bury the text being written. */
const LONGEST = 48;

let known: { article: Article; style: string; styled: Styled | null; labels: Labels } | null = null;

/** `styled` comes from the pages on screen, so what it does not know yet shows in the plain form for a moment. */
export function labelsFor(article: Article, master: JournalMaster, styled: Styled | null): Labels {
  const style = styled?.kind === 'numeric' ? 'brackets' : styled ? 'none' : citationForm(master.style.references);
  if (known?.article === article && known.style === style && known.styled === styled) return known.labels;
  const numbering = numberArticle(article);
  // A note style puts notes of its own between those of the article.
  const notes = styled?.kind === 'note' ? numberArticle(styled.article).notes : null;
  const mention = (node: Node): string => {
    const { attrs } = node;
    const text = (attrs.text as string | null) ?? undefined;
    switch (node.type.name) {
      case 'note':
        return String(notes?.get(attrs.note as string) ?? numbering.notes.get(attrs.note as string) ?? UNRESOLVED);
      case 'cite': {
        const cite = attrs.cite as string[];
        const worded = text === undefined ? styled?.labels.get(citeKey({ cite, ...readMore(attrs.more as string | null) })) : undefined;
        if (worded) return worded.length > LONGEST ? `${worded.slice(0, LONGEST - 1).trimEnd()}…` : worded;
        return referenceText({ cite, text }, numbering, article.references, style);
      }
      case 'xref':
        return referenceText({ xref: attrs.xref as string, part: (attrs.part as string | null) ?? undefined, text }, numbering, article.references, style);
      default:
        return (attrs.tex as string) || '∑';
    }
  };
  known = { article, style, styled, labels: { numbering, mention, citations: styled?.labels ?? null } };
  return known.labels;
}

/** Changes exactly when any label may read differently, so editors redraw no more often than that. */
export function labelsKey({ numbering, citations }: Labels, article: Article): string {
  return JSON.stringify([[...numbering.notes], [...numbering.mentions], article.references.length && [...numbering.references.keys()], citations && [...citations]]);
}
