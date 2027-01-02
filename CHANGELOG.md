# Changelog

## 0.1.0-dev · unreleased

Development version. The template library adds thirty masters, twelve of them rebuilt from published journal pages. Phase 04 adds the journal master system: nine built-in masters, a drawing board, journal profiles and master files. Phase 03 replaced the layout engine of the first two phases with a full typesetting engine and added PDF output, on top of the structured document and Word import of Phase 02 and the application shell of Phase 01.

### Added in Phase 05 (in progress)

- References hold data: sixteen kinds of work with their names, dates and identifiers, import and export of BibTeX, RIS and CSL-JSON, a search for entries listed twice, and a lookup of DOIs at Crossref and DataCite that starts only with a button.
- Citation styles through CSL and citeproc-js: APA, AMA, Chicago, Harvard, Vancouver, IEEE, MLA and GB/T 7714, as default of a journal, for one article, or from a CSL file of the journal. Citations can name pages and stand in the sentence or in notes.
- Figures take TIFF, SVG and PDF files, can be cropped without touching the file, have lettered parts with captions of their own, state source and rights, and can have a page to themselves.
- Tables are filled from CSV, TSV or the clipboard, align numbers at the decimal point, and can depart from the lines of the master.
- Formulas can be taken from MathML and copied as MathML, and are previewed while they are typed.
- Checks for uncited, doubled and mistyped references, figures the text does not mention, labels used twice, CMYK pictures and missing sources.

### Added with the template library

- Twelve layouts rebuilt from published pages, PSG-R01 to PSG-R12, measured on one article each of Nature, Nature Communications, Science, Cell, International Journal of Project Management, PLOS ONE, Sustainability, IEEE Access, Public Management Review, The Lancet, BMJ Open and American Political Science Review. They carry no name, logo, colour or font of those journals and are not official templates. `docs/TEMPLATE_LIBRARY.md` lists sources, measured and set values, and differences.
- The library shows where a rebuilt layout comes from and compares measured values with those of the master. One step makes a layout the master of a journal.
- Settings that these layouts needed, for every master: lines between columns, front matter over two of three columns, a large first letter, headings in the line, more forms of section numbers, citation numbers and caption labels, abstracts in two columns or in colour, details beside the title or at the foot of the first column, dates above the title, a margin column on the outside of facing pages, and fonts of their own for titles and small text.
- Five font families: TeX Gyre Termes, Heros and Pagella, a condensed Heros, and Charis SIL.
- Eighteen masters, PSG-T01 to PSG-T18, based on a study of seventeen published articles of fifteen publishers. Sources, measurements, design decisions and limits are in `docs/TEMPLATE_LIBRARY.md`. The nine masters of Phase 04 are among them under new names.
- A library in the workbench: first pages drawn by the typesetting engine, more pages with a sample or the open article, search, filters by subject, article type and layout, favourites and the ones used last.
- New settings for every master: a column in the left margin of the first page, details right of the abstract, affiliations at the foot of the first page, a line for each author, a list of contents, font and weight of the abstract, italic titles, the article type in spaced capitals.

### Changed with the template library

- Chinese and Korean titles break between words and never leave a single character on the last line. Names of licences stay on one line. Projects set with the engine of Phase 03 keep their lines.
- Titles and abstracts in other languages use the fonts, line breaks and hyphenation of their own language.
- Running heads and feet that are too long end in an ellipsis instead of wrapping or being cut.
- A new journal names Panorama Scholarly Group Limited as its publisher until that is changed.
- Project schema 5 and master file schema 2. Older files are converted when opened, with the new settings switched off.

### Fixed with the template library

- Simplified characters in a Traditional Chinese article could come out in a bolder or different font, and differently in the preview and the PDF, because the fonts do not have all characters that their published lists name.
- False warnings about overlapping parts with three or more languages in columns and with two-digit note numbers.

### Added in Phase 04

- Three levels of design: the PSG Global Standard, journal masters that state only what they do differently, and changes for a single article. Every value shows whether it departs from the level above and can be taken back.
- Nine built-in masters, each a layout of its own: Classical Single Column, Modern Double Column, Humanities and Social Sciences, Medical and Life Sciences, Science and Engineering, Editorial and Commentary, Book Review, Correction and Retraction Notice, Multilingual Article.
- A drawing board inside the workbench: masters are designed on real pages, with the open article or a sample. Margins are dragged on the page; text, logos, lines and boxes can stand at fixed places, moved by mouse, key or number, and never disturb the flow of the text. It has an undo history of its own.
- New settings: masthead arrangements, publication details beside the abstract, article type as a label, place of authors, dates and rights, table lines, captions, equations, footnote rule, headings in capitals, heads and feet of first and left-hand pages, and more.
- Masters can be created, copied, renamed, deleted and saved in versions; earlier versions come back as the newest. An article keeps the design it was set with until someone takes over a newer version.
- Journals: names, ISSN, logos, colour and fonts, a default master, sections with their own master and article type, and rules for article numbers, wording of volume and issue, identifiers, licences, dates and statements. The checks ask for what the journal requires.
- `.psgmst` master files, with the journal and images if there are any. They name fonts and their licence notes and never contain them; a missing font can be replaced on import.
- Article types *Correction* and *Retraction notice*.

### Changed in Phase 04

- Project schema 4. Older files and stored projects are converted when opened and keep their pages exactly.
- The masters *Classic*, *Modern Sans*, *Two Columns* and *East Asian* of earlier phases are no longer offered. Articles that use them keep them.
- Masters saved in the browser by earlier versions are converted; one that carried a journal's details becomes a master and a journal.
- Saving the design of an article as a master no longer takes the journal's name and logo into it. They belong to a journal profile.

### Added in Phase 03

- Typesetting with [Typst](https://github.com/typst/typst), compiled to WebAssembly and run in the browser. One result serves the preview, the checks and the PDF file.
- Page sizes A4, A5, US Letter and custom; one to three columns, with title and abstract above them; single-column sections between columns; facing pages; a top margin of its own on the first page; level columns on the last page. New master *Two Columns*.
- Hyphenation, kerning, letter and word spacing, hanging punctuation, control of widows and orphans; compressed full-width punctuation in Chinese.
- Settings for single parts of an article: page and column breaks, figures and tables across all columns or free to move, width of pictures.
- Text from right to left and scripts with joined letters: Arabic, Hebrew, Devanagari and Thai.
- Own fonts (TTF, OTF, TTC), kept in the browser, with search and samples. Missing fonts and fonts that may not be embedded are reported.
- PDF export with selectable text, font subsets, links, bookmarks, document properties and printed page numbers; final files and proofs, watermark, chosen pages, and on request the rules of PDF/A-2a and PDF/UA-1.
- Checks before publication, in three levels. A final file is refused while there are errors or if it would differ from the pages on screen.
- Two-page view, thumbnails, page numbers to jump to, and lines for margins and columns.
- Browser tests in Firefox and WebKit as well as Chromium, and validation of sample files with veraPDF.

### Changed in Phase 03

- Project schema 3. Files and stored projects of versions 1 and 2 are converted when opened. Their lines and pages can break differently, because another engine sets them.
- A missing journal title is no longer shown as a placeholder on the page; the checks mention it.
- Formulas nested more than 20 levels deep are shown as text.

### Added in Phase 02

- Document model with article types, affiliations of their own, structured abstracts, six heading levels, lists, figures, tables, equations, appendices, notes, references, statements, translated titles and abstracts, and full publication details. Everything that can be referred to has a permanent id; numbers follow the order.
- Import of `.docx` manuscripts: choose, read, review, create. The structure is read from the Office XML itself; the user can change what each paragraph is; the import checks that no text was lost, lists what was left out, what is missing and what Word features were changed. Recognised metadata stays marked as unconfirmed until someone confirms it.
- The original Word file is kept in the project and can be compared with the article side by side or downloaded unchanged.
- Editor for all of this: section tree, rich text, tables, figures, formulas in a TeX subset, notes, citations, cross-references, links, statements, authors and affiliations.
- Earlier versions of a project, kept in the browser, for getting back from a mistake or a project that no longer opens.
- Page layout for lists, tables (with spanning cells and repeated header rows), figures, equations, footnotes, endnotes, statements, references and appendices.

### Changed in Phase 02

- `.psgsts` format version 2. Files and stored projects of version 1 are converted when opened. The first version cannot open version 2 files.

### Fixed in Phase 02

- A pasted text of more than 100,000 characters was accepted but could not be reopened.
- A project file with an empty body was opened instead of being reported as damaged.
- Project files are limited in total unpacked size, not only per entry, and an export that could not be opened again is refused.
- Deleting a project in one tab could remove a logo that another tab could still bring back with Undo.
- A heading could be separated from the paragraph after it at the foot of a page.

### Added in Phase 01

- Application shell: menu bar, toolbar, article outline and editor, page preview, properties panel, status bar.
- Projects: new, open, save, import, export; `.psgsts` format version 1; autosave in IndexedDB; one undo history for text and layout; protection against editing one project in two tabs.
- Article editing: title, authors, abstract, keywords, publication details, and body text with headings, quotations and basic character formatting.
- Layout engine for A4 single-column pages, with line breaking for Western, Chinese and Korean text.
- Journal masters: three built-in designs, journal title, ISSN and logo, and masters saved in the browser.
- Light, dark and system themes; interface in English, Simplified Chinese, Traditional Chinese and Korean.
- Cloudflare Pages configuration with a content security policy that blocks third-party requests.

### Known limitations

- The text area itself cannot be dragged, only its margins: where text stands follows from the settings on every page. Fixed elements lie under the text and are not tagged for screen readers.
- The coloured edges of three built-in masters are made for A4. On another page size they have to be adjusted on the drawing board.
- Masters and journals live in one browser. Pass them on as `.psgmst` files.
- Citation style of a journal means numbers in brackets or the wording as written. Styles such as APA or Vancouver are not available yet.
- No PDF/X, ICC profiles or CMYK. PDF files are RGB.
- The number of columns changes only at the top of a page.
- Columns are levelled only on the last page, not before a part in one column; and not in facing pages, above footnotes, or when the references stand in one column.
- A PDF of chosen pages has no tags for screen readers.
- Added fonts stay in the browser they were added to. On another computer the same file has to be added again; until then another font stands in and the check reports an error.
- Japanese is set with Chinese glyph shapes. Vertical setting is not available.
- Recognition follows styles, wording and position, and can be wrong; that is why every import is reviewed. It knows English, Chinese and Korean wording best.
- References are kept as written. They are not split into author, year and title, and no citation style is applied to them. Only numbered and simple author–year citations are linked automatically.
- Word charts, SmartArt, old Equation Editor objects and pictures that Word only links to become empty figures; EMF, WMF and TIFF pictures are kept but cannot be shown or printed.
- Pictures inside a table cell or a line of text become figures of their own.
- Formulas support a subset of TeX. Rare Word constructions may need a correction by hand.
- Rare characters outside the bundled fonts, among them many of CJK Extension B, are reported as errors. An added font can supply them.
- Projects are stored per browser and are not encrypted. Clearing the site's data deletes them; export what must be kept.
- The first visit downloads the typesetting engine (about 9 MB compressed).
- Built for desktop browsers. All functions are tested in Chromium; typesetting, preview and PDF also in Firefox and WebKit, the engine of Safari. Safari itself is untested.
