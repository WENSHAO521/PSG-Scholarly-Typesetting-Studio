# PSG Scholarly Typesetting Studio · 全景學術排版工作室

Typesetting for scholarly journal articles, in the browser. Editors import a Word manuscript or write an article, choose a journal master or design one, see the finished pages as they work, and export them as a PDF file.

Developed by Panorama Scholarly Group Limited for journal editorial offices and publishers. Part of the PSG tool series with [PSG Book Cover Studio](https://github.com/WENSHAO521/PSG-Book-Cover-Studio-).

**Status: 0.1.0-dev.** The first development version. Look over every PDF before you publish it, and keep an exported copy of every project.

- **Web first.** A static web application; nothing to install.
- **Local first.** Projects live in the browser's own storage and are saved as you type. A `.psgsts` file moves a project to another computer.
- **Private.** Article text never leaves the browser. There is no server, no account and no analytics. The content security policy lets the page contact only the site it came from and, for looking up a DOI when you press the button, Crossref and DataCite, which receive that DOI and nothing else.

## What it does today

| Area | Included in 0.1.0-dev |
| --- | --- |
| Manuscripts | Import of Word files (`.docx`) with a review of the recognised structure, a check for lost text, and comparison with the original at any time |
| Article | Article types; title, subtitle, running title; authors, affiliations, ORCID iD, CRediT roles; plain or structured abstract; keywords; title, abstract and keywords in other languages; statements; publication details |
| Body | Six heading levels, paragraphs, lists, quotations, figures, tables, equations, appendices; footnotes and endnotes; citations and cross-references that follow the numbering |
| Editing | Section tree with add, move, change level and remove; rich text; table editor; one undo history; autosave and earlier versions |
| Pages | A4, A5, US Letter and custom sizes; one, two or three columns, mixed in one article; facing pages; footnotes; figures and tables in a column or across all; tables that continue with their header; formulas; hyphenation, kerning, widow and orphan control; running heads and folios; manual breaks |
| Scripts | Western, Chinese, Korean, Greek and Cyrillic; Arabic, Hebrew, Devanagari and Thai in an article in one of the four languages |
| Fonts | Bundled open fonts; your own TTF, OTF and TTC files, with their embedding permissions checked |
| Preview | Continuous pages, two pages side by side, thumbnails, page numbers to jump to, margins and columns; a click leads from the page to the text and back |
| Checks | Errors, warnings and information about missing text, glyphs, pictures, resolution, overflow, references and publication details, each leading to its place |
| PDF | The same pages as on screen: selectable text, embedded font subsets, links, bookmarks, document properties; proofs with a watermark; chosen pages; PDF/A-2a and PDF/UA-1 on request |
| Journal masters | A library of thirty masters, twelve of them rebuilt from published journal pages and eighteen of our own design ([what they are based on](docs/TEMPLATE_LIBRARY.md)), shown as the engine prints them, with search and filters; a drawing board to design masters on real pages, with margins and fixed elements to drag; a group standard under all of them; versions; `.psgmst` files to pass a master on |
| Journals | Profiles with names, ISSN, logos, colour and fonts, default master, sections with masters of their own, and rules for identifiers, article numbers, dates, licences and statements |
| Projects | New, open, save, import, export (`.psgsts`); files of earlier versions still open |
| Interface | English, 简体中文, 繁體中文, 한국어; light, dark and system themes |

Not included yet: PDF/X and CMYK for print shops, structured reference data, JATS XML, HTML output, OJS. See [CHANGELOG.md](CHANGELOG.md) for known limitations.

## Development

Node 22.22, 24.15 or 26 and later.

```sh
npm ci
npm run dev        # development server
npm run typecheck
npm run lint
npm test           # unit tests
npm run build      # type check and production build into dist/
npm run e2e        # browser tests against the build; first run: npx playwright install chromium firefox webkit
```

`npm run e2e` serves `dist/` with Cloudflare's local Pages emulator, so the browser tests run under the same response headers as the deployed site. Run the build first. The tests read finished PDF files with Poppler (`pdftotext`, `pdffonts`, `pdfinfo`), which has to be installed. `PDF_SAMPLES=folder npm test` also writes sample files, and `scripts/validate-pdf.sh folder` checks them with veraPDF in Docker.

The typesetting engine is checked in ready to use. [docs/architecture.md](docs/architecture.md#rebuilding-the-engine) says how to rebuild it.

## Documentation

- [Architecture](docs/architecture.md): modules, the typesetting engine and why it was chosen, PDF standards, fonts, storage, and what was reused from where
- [References, figures, tables and formulas](docs/citations.md): data of references, citation styles, pictures, table data and MathML
- [Document model](docs/document-model.md): what an article consists of, how it relates to JATS, the formula language
- [Importing Word manuscripts](docs/manuscript-import.md): how a manuscript is read, recognised and checked, and how hostile files are handled
- [Journal masters](docs/journal-masters.md): the three levels, the built-in masters, journals, and `.psgmst` files
- [Project file format](docs/project-file.md): the `.psgsts` container
- [Deployment](docs/deployment.md): Cloudflare Pages

## Licence

[AGPL-3.0-only](LICENSE), with the attribution in [NOTICE](NOTICE). Third-party software and fonts keep their own licences; each build lists them in `/third-party-licenses.txt`.
