import { blockContents, type Article, type ArticlePart, type Inline } from '../document/model';

/** Every part of the article that cites a work, in reading order. */
export function citePlaces(article: Article, id: string): ArticlePart[] {
  const cites = (contents: readonly (readonly Inline[])[]) => contents.some((content) => content.some((run) => 'cite' in run && run.cite.includes(id)));
  const places: ArticlePart[] = [];
  const add = (part: ArticlePart, contents: readonly (readonly Inline[])[]) => cites(contents) && places.push(part);
  add('title', [article.title, article.subtitle]);
  add('abstract', article.abstract.flatMap(blockContents));
  add('translations', article.translations.flatMap((x) => [x.title, ...x.abstract.flatMap(blockContents)]));
  for (const block of article.body) add({ block: block.id }, blockContents(block));
  for (const s of article.statements) add({ statement: s.id }, s.content.flatMap(blockContents));
  for (const n of article.notes) add({ note: n.id }, [n.content]);
  return places;
}
