# Changelog

## 0.1.0-dev · unreleased

Development version. Phase 02 adds the structured document and the import of Word manuscripts to the application shell, layout engine and journal masters of Phase 01.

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

- No PDF or print output. The preview is the only rendering.
- Pages have one column. Manuscripts in two columns are read in order and set in one.
- Recognition follows styles, wording and position, and can be wrong; that is why every import is reviewed. It knows English, Chinese and Korean wording best.
- References are kept as written. They are not split into author, year and title, and no citation style is applied to them. Only numbered and simple author–year citations are linked automatically.
- Word charts, SmartArt, old Equation Editor objects and pictures that Word only links to become empty figures; EMF, WMF and TIFF pictures are kept but cannot be shown.
- Pictures inside a table cell or a line of text become figures of their own.
- Formulas support a subset of TeX. Rare Word constructions may need a correction by hand.
- Right-to-left text is kept, but not laid out from right to left.
- Rare characters outside the bundled fonts, among them many of CJK Extension B, are drawn with a system font and reported in the status bar.
- Lines are broken one at a time, without hyphenation, so narrow justified columns can look loose. Full-width punctuation is not compressed.
- Projects are stored per browser and are not encrypted. Clearing the site's data deletes them; export what must be kept.
- Built for desktop browsers. Checked in Chromium only; Firefox and Safari are untested.
