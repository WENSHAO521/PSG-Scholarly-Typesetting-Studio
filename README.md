# PSG Scholarly Typesetting Studio · 全景學術排版工作室

Typesetting for scholarly journal articles, in the browser. Editors write or paste an article, choose a journal master, and see the finished A4 pages as they work.

Developed by Panorama Scholarly Group Limited for journal editorial offices and publishers. Part of the PSG tool series with [PSG Book Cover Studio](https://github.com/WENSHAO521/PSG-Book-Cover-Studio-).

**Status: 0.1.0-dev.** The first development version. It is not ready for production use: there is no PDF output yet.

- **Web first.** A static web application; nothing to install.
- **Local first.** Projects live in the browser's own storage and are saved as you type. A `.psgsts` file moves a project to another computer.
- **Private.** Article text never leaves the browser. There is no server, no account, no analytics and no third-party request, and the content security policy lets the page contact only the site it came from.

## What it does today

| Area | Included in 0.1.0-dev |
| --- | --- |
| Article | Title, subtitle, running title, authors with affiliations and ORCID iD, abstract, keywords, publication details |
| Body | Paragraphs, three heading levels, block quotations; bold, italic, superscript, subscript; pasting from word processors |
| Pages | A4, single column, justified or left aligned; Chinese, Korean and Western line breaking; widow, orphan and heading control; running heads and folios |
| Journal master | Page margins, fonts, sizes, spacing, headings, abstract, running heads, accent colour; journal title, ISSN and logo; three built-in masters and your own |
| Projects | New, open, save, import, export (`.psgsts`), autosave in IndexedDB, undo and redo across text and layout |
| Interface | English, 简体中文, 繁體中文, 한국어; light, dark and system themes |

Not included yet: PDF output, DOCX import, two columns, lists, tables, figures, equations, footnotes, citations and references, JATS XML, HTML output, OJS. See [CHANGELOG.md](CHANGELOG.md) for known limitations.

## Development

Node 22.22, 24.15 or 26 and later.

```sh
npm ci
npm run dev        # development server
npm run typecheck
npm run lint
npm test           # unit tests
npm run build      # type check and production build into dist/
npm run e2e        # browser tests against the build; first run: npx playwright install chromium
```

`npm run e2e` serves `dist/` with Cloudflare's local Pages emulator, so the browser tests run under the same response headers as the deployed site. Run the build first.

## Documentation

- [Architecture](docs/architecture.md): modules, layout engine, fonts, storage, and what was reused from where
- [Project file format](docs/project-file.md): the `.psgsts` container
- [Deployment](docs/deployment.md): Cloudflare Pages

## Licence

[AGPL-3.0-only](LICENSE), with the attribution in [NOTICE](NOTICE). Third-party software and fonts keep their own licences; each build lists them in `/third-party-licenses.txt`.
