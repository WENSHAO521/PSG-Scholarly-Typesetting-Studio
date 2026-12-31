# Architecture

A static React application. Everything happens in the browser: there is no server part.

```
article (document/) ─┐
                     ├─► layout/compose ─► pages of positioned text ─► render/PageView (SVG)
journal master ──────┘         ▲
(master/)                      └── text metrics (layout/measure, fonts/load)
```

The rule that holds it together: **content, design, resources and drawing do not know about each other.** An article never says how it looks, a master never holds article text, and the layout result is plain data that any output can draw.

## Modules

| Folder | Responsibility | Depends on |
| --- | --- | --- |
| `src/document` | The article: schema, numbering, sections, tables, wording, identifiers, sample articles ([document-model.md](document-model.md)) | – |
| `src/master` | The journal master: schema, value ranges, built-in masters | – |
| `src/resources` | Images and imported manuscripts, identified by the SHA-256 of their content | – |
| `src/files` | Unpacking ZIP containers within limits | – |
| `src/math` | The formula language and its symbols | – |
| `src/docx` | Reading Word files into a neutral list of paragraphs, in a worker | files, resources |
| `src/import` | Recognising what each paragraph is and building the article ([manuscript-import.md](manuscript-import.md)) | docx, document |
| `src/project` | A project (article + its own copy of a master + where it came from), the `.psgsts` file, conversion of older versions | document, master, resources |
| `src/layout` | Line breaking, tables, formulas, pages, running heads. Pure functions; `useLayout` connects them to React | document, master, math, font catalogue |
| `src/fonts` | Which fonts exist, which come first per language, loading exactly the needed slices | – |
| `src/render` | Draws laid-out pages | layout result |
| `src/editor` | The rich text editors (ProseMirror) for blocks and for single lines, and their conversion to and from the article | document |
| `src/storage` | IndexedDB | project, master, resources |
| `src/state` | Open project with undo history, autosave, opening and exchanging projects, the import in progress, theme, window layout | all of the above |
| `src/i18n` | Interface languages. The article language is separate | – |
| `src/ui` | Shell, panels, dialogs | all |

Schemas are written with Zod; types are derived from them, so a stored or opened project is always checked against exactly what the code expects.

## Layout engine

`layoutArticle(article, master, measure, placeholders)` returns pages of text fragments, rules and images in points, with text placed on its baseline. It has no access to the DOM. Its only view of fonts is `measure(text, font)`, which the app implements with a canvas and the tests with fixed widths.

1. **Segments** (`segment.ts`). Text is cut where a line may break: after spaces and hyphens for Western text, between spacing units for Korean, between characters for Chinese, except before closing and after opening punctuation. Long addresses may break after `/`, `.` and similar.
2. **Lines** (`paragraph.ts`). Lines are filled one after another. Justified lines share the remaining space between word spaces and, at a quarter of the rate, gaps between Chinese characters. Unspaced Western words inside Chinese get a 0.2 em gap.
3. **Blocks** (`front.ts`, `blocks.ts`, `math.ts`). Each part of the article becomes a stack of lines, boxes and rules with places where a page may end. Tables break between rows and repeat their header rows; formulas are set with STIX Two Math.
4. **Pages** (`paginate.ts`). Footnotes take their room from the page that refers to them. At least two lines of a paragraph stay together at the foot and head of a page, and a heading stays with the first two lines after it.
5. **Running heads and folios** (`compose.ts`) are added to finished pages.

Lines of an unchanged paragraph are cached, so typing costs one paragraph plus page filling.

### Fonts

All fonts are bundled, so a page breaks the same way on every computer and no font service learns what is being typeset. Chinese and Korean fonts consist of about a hundred slices per weight. After a layout, `fonts/load.ts` looks up which slice of which family holds each character, loads those, and repeats the layout if anything new arrived. Characters that no bundled font has are listed in the status bar.

The article language decides which Chinese or Korean font comes first, because the same character has different regional shapes.

## State and storage

One store holds the open project and a single undo history. ProseMirror's own history is left out, so Undo steps back through text and layout changes in the order they happened.

Edits are written to IndexedDB half a second after the last change and when the page is hidden or closed. If the browser refuses, the title bar says so and the changes stay queued. The open project holds a [Web Lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API), so a second tab cannot open it and overwrite the first.

The state of a project at opening, and about every ten minutes of work, is kept as an earlier version, up to twelve. *File › Earlier versions* restores one; a stored project that can no longer be read offers them too.

Opening a file never touches the open project until the file has been checked completely; see [project-file.md](project-file.md).

## Privacy

No code sends article content anywhere, and `public/_headers` forbids connections to other origins. The browser tests fail on any request that leaves the app's own address, is not a plain `GET`, or on any error in the console, including policy violations.

## What was reused

[PSG Book Cover Studio](https://github.com/WENSHAO521/PSG-Book-Cover-Studio-) (commit `7938308`, AGPL-3.0-only, © Panorama Scholarly Group Limited) is the model for this app's stack, look and local-first design.

| Here | Adapted from | What changed |
| --- | --- | --- |
| `src/styles/tokens.css` | `src/styles/tokens.css` | Same colours, type and motion; fewer tokens, smaller controls and radii |
| `src/state/store.ts` | `src/ui/store.ts` | Same undo model with joined edits; one article instead of a book |
| `src/state/autosave.ts` | `src/ui/saver.ts` | Keeps changes queued when storing fails |
| `src/state/theme.ts` | `src/ui/theme.ts` | – |
| `src/ui/Icon.tsx` | `src/ui/fields.tsx` | Some icon shapes |
| `vite.config.ts` | `vite.config.ts` | The step that drops `.woff` files |

Written anew, because the two products differ:

- **Layout.** Book Cover Studio lets the browser's CSS break lines and then splits the result into pages. This app computes positions itself, so that the preview, a later PDF writer and other outputs share one result, and so that layout can be tested without a browser.
- **PDF.** Book Cover Studio's text PDFs come from the browser's print dialog and are then finished with `pdf-lib` (links, images, page boxes, PDF/X). None of that applies before this app has its own output. `pdf-lib` or a comparable library can draw this app's layout result directly.
- **Project files.** Book Cover Studio saves JSON. A ZIP container suits articles that will carry figures, and lets every part be verified.
- **Editor.** Book Cover Studio edits Markdown. Journal editors paste from Word, so the body uses a rich-text editor.
- **Hosting.** Book Cover Studio runs on Cloudflare Workers with one proxy endpoint. This app needs no endpoint and is configured for Cloudflare Pages.

Its fonts come from the same [Fontsource](https://fontsource.org) packages (SIL Open Font License 1.1). None of its images, cover masters or ICC profiles are used.

## Where the next features attach

No empty modules were created for these; the notes say where they would go.

- **PDF output:** a second consumer of `LayoutResult`, beside `render/`. It needs the bundled fonts as embeddable files.
- **Two columns:** `paginate` fills one area per page today; columns make that a list of areas, and full-width items need to interrupt it.
- **Structured references:** fields beside the wording in `references`, filled by a parser or from Crossref after a deliberate user action, and citation styles over them.
- **JATS XML and HTML:** converters from `Article` along the tables in [document-model.md](document-model.md). They need no layout. MathML can walk the tree that `math/tex.ts` returns.
- **Quality checks:** functions over `Article`, `JournalMaster` and `LayoutResult`. The missing-character, broken-reference and unconfirmed-metadata warnings are the first of them.
- **OJS:** exchanges files that the outputs above produce. It is the first feature that would contact a server, so it must be a deliberate user action and needs a change to the content security policy.
