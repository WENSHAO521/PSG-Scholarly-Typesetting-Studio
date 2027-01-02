# Architecture

A static React application. Everything happens in the browser: there is no server part.

```
article (document/) ─┐
journal master       ├─► typeset/sheet ─► typesetting engine ─► pages on screen (SVG)
(master/)            │   a description     Typst in a worker     PDF file
adjustments ─────────┘   in plain data          ▲                inspection ─► checks/, page links
fonts and pictures ─────────────────────────────┘
```

The rule that holds it together: **content, design, resources and drawing do not know about each other.** An article never says how it looks, a master never holds article text, and the preview, the checks and the PDF file all come from one and the same typesetting result.

## Modules

| Folder | Responsibility | Depends on |
| --- | --- | --- |
| `src/document` | The article: schema, numbering, sections, tables, wording, identifiers, sample articles ([document-model.md](document-model.md)) | – |
| `src/master` | Masters and journals: schemas, value ranges, the group standard, the built-in masters, inheritance, `.psgmst` files ([journal-masters.md](journal-masters.md)) | document, files, fonts |
| `src/resources` | Images and imported manuscripts, identified by the SHA-256 of their content | – |
| `src/files` | Unpacking ZIP containers within limits; the verified container that project and master files share | – |
| `src/math` | The formula language and its symbols | – |
| `src/docx` | Reading Word files into a neutral list of paragraphs, in a worker | files, resources |
| `src/import` | Recognising what each paragraph is and building the article ([manuscript-import.md](manuscript-import.md)) | docx, document |
| `src/project` | A project (article + its own copy of a master + where it came from), the `.psgsts` file, conversion of older versions | document, master, resources |
| `src/typeset` | Turning article and master into data for the engine (`sheet.ts`), the template that sets it (`template.typ`), the worker and its protocol, producing pages and PDF files (`produce.ts`) | document, master, math, fonts |
| `engine` | The Rust crate around the Typst compiler, built into `src/typeset/engine` | – |
| `src/fonts` | Which fonts exist, which come first per language, loading exactly the needed files and slices, fonts added by the user and what their licences allow | typeset |
| `src/checks` | What has to be right before an article is published | typeset result, document, master |
| `src/editor` | The rich text editors (ProseMirror) for blocks and for single lines, and their conversion to and from the article | document |
| `src/storage` | IndexedDB | project, master, resources |
| `src/state` | Open project with undo history, the library of masters and journals, the drawing board with an undo history of its own, autosave, opening and exchanging projects, the import in progress, theme, window layout | all of the above |
| `src/i18n` | Interface languages. The article language is separate | – |
| `src/ui` | Shell, panels, dialogs | all |

Schemas are written with Zod; types are derived from them, so a stored or opened project is always checked against exactly what the code expects.

## Typesetting engine

Pages are set by [Typst](https://github.com/typst/typst) 0.15.1 (Apache-2.0), compiled to WebAssembly through a small crate of our own in [`engine/`](../engine) and run in a web worker.

### Why Typst

| Considered | Result |
| --- | --- |
| The engine of PSG Book Cover Studio | Not usable here. Its text pages are laid out by the browser's CSS and become a PDF through the print dialog, so positions are never known to the app, and preview and file cannot be compared. |
| Extending the line breaker of Phases 01 and 02 | It had one column and no hyphenation, kerning, complex scripts or PDF writer. Each of these is a project of its own, and mature ones exist. |
| The published web build of Typst (typst.ts) | About 28 MB, above the 25 MiB that Cloudflare Pages accepts per file, and it does not report what the checks and the page links need. |
| TeX in WebAssembly | Needs a distribution of packages and fonts many times this size, and takes text as code. |
| **Typst through a crate of our own** | Columns, floats over all columns, footnotes, hyphenation, optimal line breaking, widow and orphan control, CJK, bidi and complex scripts, formulas, repeated table headers, tagged PDF with subset fonts, and checks against PDF/A and PDF/UA while writing. One file of 23.9 MB. |

### How a page comes about

1. **`sheet.ts`** turns article, master and adjustments into data: what stands where, in which style, in which order. It is a pure function.
2. **`template.typ`** sets whatever that data describes. The article reaches the engine only as `/article.json`. No text of an article is ever read as Typst code, so a manuscript cannot run anything.
3. The engine returns an **inspection**: for every page its size, printed number and a digest of everything drawn; for every part of the article the places where it stands; pictures with their size in print; characters without a glyph; text outside the page.
4. **`produce.ts`** looks at the inspection and, where needed, sets the article again: front matter too long to stand above the columns gets pages of its own, a full-width table longer than a page gets single-column pages, and the columns of the last page are levelled.

The pages on screen are the engine's own drawings, as images. A transparent layer over them leads a click to its part of the article, and the other way round.

**Preview and PDF** start from the same description. After writing a PDF, the app compares its page digests with those on screen and refuses a final file that differs. The same state of a project always gives the same file, byte for byte.

Only pages near the visible area are drawn. The engine keeps what has not changed, and typing never waits for it, because it runs in a worker; the previous pages stay until the new ones are ready.

### PDF files and standards

Every PDF has selectable text, embedded font subsets, vector drawings, links, bookmarks, document properties and the printed page numbers. A whole document is tagged for screen readers; a file with only some of the pages is not, because the engine cannot tag a part.

| Standard | State |
| --- | --- |
| PDF/A-2a, PDF/UA-1 | Optional. The engine refuses to write a file that breaks their rules, and CI validates sample files in four languages, and of every built-in master, with [veraPDF](https://verapdf.org). That covers what a machine can check: whether descriptions of pictures make sense is for people to judge, and an article's own file should be validated before it is called conformant. |
| PDF/X, ICC profiles, CMYK | Not available. The engine writes RGB and has no PDF/X export. A printer who needs PDF/X has to convert the file. |

### Fonts

All fonts are bundled, so a page breaks the same way on every computer and no font service learns what is being typeset. Latin fonts are whole variable files. Chinese and Korean fonts consist of about a hundred slices per weight; `fonts/load.ts` finds which slices hold the characters of the article, and the worker joins them into one font (`fonts/sfnt.ts`). Arabic, Hebrew, Devanagari, Thai and symbols load when an article has such characters. For a PDF the joined fonts hold exactly the article's slices, so the file does not depend on what was open before.

The article language decides which Chinese or Korean font comes first, because the same character has different regional shapes. In Chinese, punctuation comes from the Chinese font and is full width.

Users can add their own TTF, OTF and TTC files. They stay in this browser's storage. Projects hold only the name, so nobody passes on a commercial font by accident. The app reads the permissions in the font (`fsType` in its `OS/2` table): a font that forbids embedding or subsetting can be seen in the preview but is never written into a PDF.

### Rebuilding the engine

`engine/build.sh` needs Rust and two tools, and takes a few minutes; `npm run build` uses the result that is checked in. Change the template or `sheet.ts` without rebuilding. After a new version of Typst, regenerate `LICENSES.txt` with `cargo about generate about.hbs`.

## State and storage

One store holds the open project and a single undo history. ProseMirror's own history is left out, so Undo steps back through text and layout changes in the order they happened.

Edits are written to IndexedDB half a second after the last change and when the page is hidden or closed. If the browser refuses, the title bar says so and the changes stay queued. The open project holds a [Web Lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API), so a second tab cannot open it and overwrite the first.

Masters, their last fifty versions, journals and the group standard are records of their own. A project never refers to them: it holds complete copies, so nothing that happens in the library can change an article.

The state of a project at opening, and about every ten minutes of work, is kept as an earlier version, up to twelve. *File › Earlier versions* restores one; a stored project that can no longer be read offers them too.

Opening a file never touches the open project until the file has been checked completely; see [project-file.md](project-file.md).

## Privacy

No code sends article content anywhere, and `public/_headers` forbids connections to other origins except Crossref and DataCite, which `src/citation/doi.ts` asks about a DOI when somebody presses the button. The browser tests fail on any request that leaves the app's own address, is not a plain `GET`, or on any error in the console, including policy violations.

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

- **Typesetting and PDF.** See [Why Typst](#why-typst).
- **Project files.** Book Cover Studio saves JSON. A ZIP container suits articles that will carry figures, and lets every part be verified.
- **Editor.** Book Cover Studio edits Markdown. Journal editors paste from Word, so the body uses a rich-text editor.
- **Hosting.** Book Cover Studio runs on Cloudflare Workers with one proxy endpoint. This app needs no endpoint and is configured for Cloudflare Pages.

Its fonts come from the same [Fontsource](https://fontsource.org) packages (SIL Open Font License 1.1). None of its images, cover masters or ICC profiles are used.

## Where the next features attach

No empty modules were created for these; the notes say where they would go.

- **Structured references:** fields beside the wording in `references`, filled by a parser or from Crossref after a deliberate user action, and citation styles over them.
- **JATS XML and HTML:** converters from `Article` along the tables in [document-model.md](document-model.md). They need no layout. MathML can walk the tree that `math/tex.ts` returns.
- **OJS:** exchanges files that the outputs above produce. It is the first feature that would contact a server, so it must be a deliberate user action and needs a change to the content security policy.
