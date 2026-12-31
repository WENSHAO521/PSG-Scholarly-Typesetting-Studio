# Changelog

## 0.1.0-dev · unreleased

First development version (Phase 01).

### Added

- Application shell: menu bar, toolbar, article outline and editor, page preview, properties panel, status bar.
- Projects: new, open, save, import, export; `.psgsts` format version 1; autosave in IndexedDB; one undo history for text and layout; protection against editing one project in two tabs.
- Article editing: title, authors, abstract, keywords, publication details, and body text with headings, quotations and basic character formatting.
- Layout engine for A4 single-column pages, with line breaking for Western, Chinese and Korean text.
- Journal masters: three built-in designs, journal title, ISSN and logo, and masters saved in the browser.
- Light, dark and system themes; interface in English, Simplified Chinese, Traditional Chinese and Korean.
- Cloudflare Pages configuration with a content security policy that blocks third-party requests.

### Known limitations

- No PDF or print output. The preview is the only rendering.
- The body has no lists, tables, figures, equations, footnotes, links, citations or reference list. Pasted lists become paragraphs; pasted images and tables lose their form.
- Titles and abstracts are plain text: no italic or superscript inside them. There is no second-language title or abstract.
- Lines are broken one at a time, without hyphenation, so narrow justified columns can look loose. Full-width punctuation is not compressed.
- Projects are stored per browser and are not encrypted. Clearing the site's data deletes them; export what must be kept.
- Built for desktop browsers. Checked in Chromium only; Firefox and Safari are untested.
