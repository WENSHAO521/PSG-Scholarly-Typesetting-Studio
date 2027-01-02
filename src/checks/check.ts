import { bareDoi, isValidDoi, isValidIssn } from '../document/identifiers';
import { citedTimes, entryText } from '../citation/edit';
import { duplicates } from '../citation/exchange';
import { authorName, blockContents, hasText, inlineText, isEmpty, isTextBlock, STATEMENT_KINDS, type ArticlePart, type Block, type Inline, type StatementKind } from '../document/model';
import { WORDING } from '../document/wording';
import { articleContents, brokenReferences, numberArticle } from '../document/numbering';
import { isLocal, localFamily } from '../fonts/catalog';
import { embeddingOf, mayEmbed, useFonts } from '../fonts/local';
import { parseTex } from '../math/tex';
import type { Project } from '../project/model';
import type { Produced } from '../typeset/produce';
import type { Region } from '../typeset/protocol';
import { identifier, printedArticle } from '../typeset/imprint';
import { labelPart, MM, railOf } from '../typeset/sheet';

/**
 * Looks over the finished pages and the article behind them before a PDF is made.
 * Errors mean the published article would be wrong or incomplete, so a final PDF is refused while there are any.
 */

export type Level = 'error' | 'warning' | 'info';
export type CheckKey =
  | 'typeset' | 'fonts-failed' | 'no-title' | 'missing-glyph' | 'image-missing' | 'image-undrawable' | 'cut' | 'lost' | 'overlap' | 'broken-reference' | 'formula' | 'font-missing' | 'font-forbidden' | 'page-order'
  | 'reference-uncited' | 'reference-double' | 'reference-doi' | 'reference-typed' | 'unmentioned' | 'label-twice' | 'image-cmyk' | 'no-source'
  | 'beside-column' | 'table-wide' | 'low-resolution' | 'blank-page' | 'unconfirmed' | 'doi-invalid' | 'issn-invalid' | 'unused-note' | 'engine' | 'no-journal' | 'no-author' | 'font-unknown' | 'font-no-italic' | 'font-no-bold'
  | 'fixed-over-text' | 'statement-missing' | 'identifier-missing' | 'identifier-prefix' | 'number-missing' | 'master-image'
  | 'font-preview' | 'no-doi' | 'no-license' | 'no-published' | 'no-alt' | 'front-alone' | 'long-table' | 'first-page';
export interface Finding {
  level: Level;
  key: CheckKey;
  values?: Record<string, string | number>;
  part?: ArticlePart;
  /** Physical page, from 1. */
  page?: number;
}

/** Below this a printed photograph looks soft; below half of it, blurred. */
const PRINT_DPI = 300;
/** A point of tolerance: letters may stand slightly out of their box. */
const SLACK = 1.5;

export function check(project: Project, produced: Produced | null, failure: { error: string | null; fontsFailed: boolean } = { error: null, fontsFailed: false }): Finding[] {
  const findings: Finding[] = [];
  const add = (level: Level, key: CheckKey, rest: Omit<Finding, 'level' | 'key'> = {}) => findings.push({ level, key, ...rest });
  if (failure.error) add('error', failure.fontsFailed ? 'fonts-failed' : 'typeset', { values: { message: failure.error } });
  metadata(project, add);
  fonts(project, add);
  if (produced) {
    content(project, produced, add);
    geometry(project, produced, add);
    pictures(produced, add);
    pageNumbers(project, produced, add);
    for (const message of new Set(produced.warnings.map((w) => w.message))) add('warning', 'engine', { values: { message } });
    if (produced.options.frontAlone) add('info', 'front-alone', { page: 1, part: 'title' });
    for (const id of produced.options.longTables ?? []) add('info', 'long-table', { part: { block: id }, page: pageOf(produced, `block:${id}`) });
  }
  const rank = { error: 0, warning: 1, info: 2 };
  return findings.sort((a, b) => rank[a.level] - rank[b.level] || (a.page ?? 0) - (b.page ?? 0));
}

/** Nothing stands in the way of publishing the pages as they are. */
export const isReady = (findings: readonly Finding[]) => !findings.some((f) => f.level === 'error');

type Add = (level: Level, key: CheckKey, rest?: Omit<Finding, 'level' | 'key'>) => void;
const pageOf = ({ inspection }: Produced, id: string) => {
  const region = inspection.regions.find((r) => r.id === id);
  return region && region.page + 1;
};
const allBlocks = ({ article }: Project): { block: Block; part: ArticlePart }[] => [
  ...article.abstract.map((block) => ({ block, part: 'abstract' as const })),
  ...article.translations.flatMap((t) => t.abstract.map((block) => ({ block, part: 'translations' as const }))),
  ...article.body.map((block) => ({ block, part: { block: block.id } })),
  ...article.statements.flatMap((s) => s.content.map((block) => ({ block, part: { statement: s.id } }))),
];

function metadata(project: Project, add: Add) {
  const { article, master } = project;
  const { publication } = article;
  if (isEmpty(article.title)) add('error', 'no-title', { part: 'title' });
  if (!article.authors.some((a) => authorName(a))) add('warning', 'no-author', { part: 'authors' });
  if (!master.journal.title.trim() && !master.logo) add('warning', 'no-journal');
  for (const key of ['issn', 'eissn'] as const) if (master.journal[key].trim() && !isValidIssn(master.journal[key])) add('warning', 'issn-invalid', { values: { issn: master.journal[key] } });
  const { identifier: policy } = master.journal;
  const printed = identifier(publication.doi, policy.scheme);
  if (policy.scheme !== 'none' && !printed) add(policy.required ? 'error' : 'info', policy.required ? 'identifier-missing' : 'no-doi', { part: 'publication' });
  else if (printed && policy.prefix.trim() && !bareDoi(publication.doi).startsWith(policy.prefix.trim())) add('warning', 'identifier-prefix', { part: 'publication', values: { prefix: policy.prefix.trim() } });
  if (policy.scheme === 'doi' && printed && !isValidDoi(publication.doi)) add('warning', 'doi-invalid', { part: 'publication', values: { doi: publication.doi } });
  if (master.journal.locator === 'number' && !publication.articleNumber.trim()) add('warning', 'number-missing', { part: 'publication' });
  for (const kind of STATEMENT_KINDS) {
    if (!master.journal.statements[kind]?.requiredFor.includes(article.type)) continue;
    // Author contributions are also written from the roles under Authors.
    const filled = article.statements.some((s) => s.kind === kind && hasText(s.content)) || (kind === 'credit' && article.statements.some((s) => s.kind === kind) && article.authors.some((a) => a.roles.length));
    if (!filled) add('error', 'statement-missing', { part: 'statements', values: { name: WORDING[article.language].statements[kind as Exclude<StatementKind, 'other'>] ?? kind } });
  }
  if (!publication.license && !master.journal.rights.license) add('info', 'no-license', { part: 'publication' });
  if (!publication.published.trim()) add('info', 'no-published', { part: 'publication' });
  const unconfirmed = project.origin?.unconfirmed.length ?? 0;
  if (unconfirmed) add('warning', 'unconfirmed', { values: { n: unconfirmed } });

  const { missing, unusedNotes } = brokenReferences(article);
  if (missing) {
    const at = allBlocks(project).find(({ block }) => brokenIn(project, block));
    add('error', 'broken-reference', { values: { n: missing }, part: at?.part });
  }
  for (const id of unusedNotes) add('warning', 'unused-note', { part: { note: id } });

  const times = citedTimes(article);
  const uncited = article.references.filter((r) => !times.has(r.id) && entryText(r));
  if (uncited.length) add('warning', 'reference-uncited', { values: { n: uncited.length }, part: { reference: uncited[0]!.id } });
  for (const { ids } of duplicates(article.references.map((r) => ({ id: r.id, item: r.item, wording: inlineText(r.content) })))) add('warning', 'reference-double', { part: { reference: ids[1] } });
  for (const r of article.references) if (r.item?.DOI && !isValidDoi(r.item.DOI)) add('warning', 'reference-doi', { values: { doi: r.item.DOI }, part: { reference: r.id } });
  const typed = project.master.style.references.csl ? article.references.filter((r) => !r.item) : [];
  if (typed.length) add('info', 'reference-typed', { values: { n: typed.length }, part: { reference: typed[0]!.id } });

  const { labels } = numberArticle(article);
  const mentioned = new Set([...articleContents(article), ...article.notes.map((n) => n.content)].flatMap((content) => content.flatMap((run) => ('xref' in run ? [run.xref] : []))));
  const words = [...articleContents(article)].map(inlineText).join('\n');
  const seen = new Set<string>();
  const unstated: { label: string; id: string }[] = [];
  for (const block of article.body) {
    const label = labels.get(block.id);
    if (!label) continue;
    if (seen.has(label)) add('warning', 'label-twice', { values: { label }, part: { block: block.id } });
    seen.add(label);
    if (block.type !== 'equation' && 'source' in block === false && 'rights' in block === false) unstated.push({ label, id: block.id });
    // A mention that is only typed still tells the reader where to look.
    if (block.type !== 'equation' && !mentioned.has(block.id) && !words.includes(label)) add('info', 'unmentioned', { values: { label }, part: { block: block.id } });
  }

  if (unstated.length) add('info', 'no-source', { values: { label: unstated.map((u) => u.label).join(', ') }, part: { block: unstated[0]!.id } });

  const formulas = new Map<string, ArticlePart>();
  const look = (content: readonly Inline[], part: ArticlePart) => content.forEach((run) => 'math' in run && parseTex(run.math).unknown.forEach((name) => formulas.set(name, part)));
  look(article.title, 'title');
  allBlocks(project).forEach(({ block, part }) => blockContents(block).forEach((content) => look(content, part)));
  article.notes.forEach((n) => look(n.content, { note: n.id }));
  for (const [name, part] of formulas) add('error', 'formula', { values: { name }, part });
  for (const { block, part } of allBlocks(project)) if (block.type === 'figure' && block.images.some((i) => !i.alt.trim())) add('info', 'no-alt', { part });
}

function brokenIn({ article }: Project, block: Block) {
  const ids = new Set([...article.references.map((r) => r.id), ...article.body.map((b) => b.id), ...article.notes.map((n) => n.id)]);
  return blockContents(block).some((content) => content.some((run) => ('cite' in run && run.cite.some((id) => !ids.has(id))) || ('xref' in run && !ids.has(run.xref)) || ('note' in run && !ids.has(run.note))));
}

function fonts(project: Project, add: Add) {
  const { master, article } = project;
  const { families } = useFonts.getState();
  const contents = [article.title, article.subtitle, ...allBlocks(project).flatMap(({ block }) => blockContents(block)), ...article.notes.map((n) => n.content), ...article.references.map((r) => r.content)];
  const uses = (mark: 'italic') => contents.some((content) => content.some((run) => 'marks' in run && run.marks?.includes(mark)));
  for (const font of new Set([master.style.fonts.body, master.style.fonts.heading])) {
    if (!isLocal(font)) continue;
    const name = localFamily(font);
    const family = families.get(name);
    if (!family) {
      add('error', 'font-missing', { values: { font: name } });
      continue;
    }
    const kinds = new Set(family.faces.map(embeddingOf));
    if ([...kinds].some((k) => !mayEmbed(k))) add('error', 'font-forbidden', { values: { font: name } });
    else if (kinds.has('preview')) add('info', 'font-preview', { values: { font: name } });
    else if (kinds.has('unknown')) add('warning', 'font-unknown', { values: { font: name } });
    // Nothing is slanted or thickened by force, so emphasis would be lost.
    if (uses('italic') && !family.faces.some((f) => f.style !== 'normal')) add('warning', 'font-no-italic', { values: { font: name } });
    if (!family.faces.some((f) => f.weight >= 600 || f.variable)) add('warning', 'font-no-bold', { values: { font: name } });
  }
}

/** Everything the article holds has to be somewhere on the pages. */
function content(project: Project, { inspection, options }: Produced, add: Add) {
  const placed = new Set(inspection.regions.map((r) => r.id));
  const article = printedArticle(project.article, project.master.journal);
  const expect = (id: string, part: ArticlePart) => placed.has(id) || add('error', 'lost', { part });
  const { unusedNotes } = brokenReferences(article);
  for (const block of article.body) {
    if (isTextBlock(block) ? !isEmpty(block.content) : block.type === 'equation' ? block.tex.trim() : true) expect(`block:${block.id}`, { block: block.id });
  }
  for (const note of article.notes) if (!unusedNotes.includes(note.id)) expect(`note:${note.id}`, { note: note.id });
  for (const r of article.references) if (!isEmpty(r.content)) expect(`reference:${r.id}`, { reference: r.id });

  const glyphs = new Map<string, Set<string>>();
  for (const { id, text } of inspection.missing) for (const c of text.trim()) glyphs.set(id, (glyphs.get(id) ?? new Set()).add(c));
  for (const [id, chars] of glyphs) {
    const list = [...chars].slice(0, 6).map((c) => `${c} U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join(', ');
    add('error', 'missing-glyph', { values: { chars: list }, part: labelPart(id) ?? undefined, page: pageOf({ inspection } as Produced, id) });
  }
  for (const image of [project.master.logo, project.master.publisherLogo]) if (image && options.undrawable?.has(image.resource)) add('warning', 'master-image');
  for (const { block, part } of allBlocks(project)) {
    if (block.type !== 'figure') continue;
    if (!block.images.length) add('error', 'image-missing', { part });
    for (const image of block.images) {
      if (options.cmyk?.has(image.resource)) add('info', 'image-cmyk', { part });
      const why = options.undrawable?.get(image.resource);
      if (why === null) add('error', 'image-missing', { part });
      else if (why) add('error', 'image-undrawable', { part, values: { type: why } });
    }
  }
}

function geometry(project: Project, { inspection, options }: Produced, add: Add) {
  const { page } = project.master.style;
  const reach = railOf(project.master.style)?.reach ?? 0;
  const tables = new Set(project.article.body.filter((b) => b.type === 'table').map((b) => `block:${b.id}`));
  const ground = new Set(project.master.style.fixed.filter((e) => e.kind === 'box' || e.kind === 'rule').map((e) => `~fixed-${e.id}`));
  const beside = new Set(['~mark', '~initial']);
  const told = new Set<string>();
  const once = (level: Level, key: CheckKey, r: Region) => {
    const name = `${key} ${r.id}`;
    if (told.has(name)) return;
    told.add(name);
    add(level, key, { part: labelPart(r.id) ?? undefined, page: r.page + 1 });
  };
  inspection.cut.forEach((r) => once('error', tables.has(r.id) ? 'table-wide' : 'cut', r));
  const byPage: Region[][] = inspection.pages.map(() => []);
  for (const r of inspection.regions) byPage[r.page]!.push(r);
  byPage.forEach((regions, i) => {
    const info = inspection.pages[i]!;
    const mirrored = page.facing && info.number % 2 === 0;
    // Title and publication details stand over and in the margin column of the first page, which is the outer one on facing pages.
    const column = i === 0 ? reach : 0;
    const outer = page.facing && !mirrored;
    const left = (mirrored ? page.margins.right : page.margins.left) * MM - (outer ? 0 : column);
    const right = info.width - (mirrored ? page.margins.left : page.margins.right) * MM + (outer ? column : 0);
    const bottom = info.height - page.margins.bottom * MM;
    const text = regions.filter((r) => !r.id.startsWith('~'));
    // Punctuation may hang into the margin where the master asks for it.
    const slack = project.master.style.body.overhang ? project.master.style.body.size : SLACK;
    for (const r of text) {
      if (r.x + r.width > right + slack || r.x < left - slack || r.y + r.height > bottom + SLACK + 2) once(r.y + r.height > info.height ? 'error' : 'warning', tables.has(r.id) ? 'table-wide' : 'beside-column', r);
    }
    // Two parts of the article at the same place. Parts that belong together share a label.
    for (let a = 0; a < regions.length; a += 1) {
      for (let b = a + 1; b < regions.length; b += 1) {
        const [p, q] = [regions[a]!, regions[b]!];
        // Coloured boxes and lines of a master are meant to lie under the text.
        // The number of a note and a large first letter stand beside what they belong to.
        if (p.id === q.id || beside.has(p.id) || beside.has(q.id) || ground.has(p.id) || ground.has(q.id)) continue;
        const wide = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x);
        const high = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
        if (wide > 3 && high > 3) once(p.id.startsWith('~fixed-') || q.id.startsWith('~fixed-') ? 'warning' : 'error', p.id.startsWith('~fixed-') || q.id.startsWith('~fixed-') ? 'fixed-over-text' : 'overlap', p.id.startsWith('~') ? q : p);
      }
    }
    if (info.empty && !(options.placeholders && inspection.pages.length === 1)) add('warning', 'blank-page', { page: i + 1 });
  });
}

function pictures({ inspection }: Produced, add: Add) {
  for (const image of inspection.images) {
    const part = labelPart(image.id);
    if (!part) continue;
    if (image.vector) continue;
    const dpi = Math.round(Math.min(image.pixelWidth / (image.width / 72), image.pixelHeight / (image.height / 72)));
    if (dpi < PRINT_DPI) add('warning', 'low-resolution', { part, page: image.page + 1, values: { dpi } });
  }
}

function pageNumbers({ article, master }: Project, { inspection }: Produced, add: Add) {
  const { pages } = inspection;
  const wrong = pages.findIndex((p, i) => p.number !== article.publication.firstPage + i);
  if (wrong >= 0) add('error', 'page-order', { page: wrong + 1 });
  // Left at 1 in an article that belongs to an issue, the first page was probably never entered.
  if (master.journal.locator === 'pages' && article.publication.firstPage === 1 && article.publication.volume.trim() && !article.publication.articleNumber.trim()) add('info', 'first-page', { part: 'publication' });
}
