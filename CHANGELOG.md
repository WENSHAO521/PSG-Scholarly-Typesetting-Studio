# Changelog

## 0.1.0-dev · unreleased

Development version. Phase 03 replaces the layout engine of the first two phases with a full typesetting engine and adds PDF output, on top of the structured document and Word import of Phase 02 and the application shell of Phase 01.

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

- `.psgsts` format version 3. Files and stored projects of versions 1 and 2 are converted when opened. Their lines and pages can break differently, because another engine sets them.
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
