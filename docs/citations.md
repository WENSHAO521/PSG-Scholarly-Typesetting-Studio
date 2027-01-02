# References, figures, tables and formulas

## References as data

An entry of the reference list has its wording (`content`) and, once somebody entered or imported it, its data (`item`) in the vocabulary of [CSL-JSON](https://docs.citationstyles.org/). Journal articles, books, chapters, theses, conference papers, reports, datasets, web pages and nine more kinds are known. The app fills in nothing by itself: a field is there because somebody typed it, a file held it, or a registration agency returned it after somebody asked.

- **Import and export** read and write BibTeX, RIS and CSL-JSON (`src/citation/exchange.ts`). Fields without a counterpart are named before anything is added, and entries the article already has are not ticked.
- **Duplicates** share a DOI, PMID or ISBN, or the same title, year and first author. The app shows them and offers to merge; it never merges on its own.
- **DOI lookup** is the only connection to another site. It starts with a button, sends the DOI and nothing else to Crossref and, if that has no record, to DataCite, and fills only empty fields. Where the record differs from what is there, both are shown. That a DOI resolves says nothing about the quality of a work.

## Citation styles

[citeproc-js](https://github.com/Juris-M/citeproc-js) words citations and lists from [CSL](https://citationstyles.org/) files; the app holds no wording of its own. Eleven official styles come with it: APA 7, AMA 11, Chicago 18 (author and date, or shortened notes), Harvard (Cite Them Right 12), Vancouver (NLM), IEEE, MLA 9, and GB/T 7714—2015 in its three forms. A journal can name its default style or bring a CSL file of its own, which is stored with the journal.

A style is part of the master (`style.references.csl`), so an article can change it like any other setting. `src/citation/apply.ts` makes a copy of the article for the page with citations, notes and list as the style words them. The article itself stays as it was written:

- Entries without data keep the wording they were typed with, in every style.
- A citation whose wording somebody typed keeps it.
- In a note style a citation in the text becomes a footnote on the page. It is not added to the article's own notes.
- Citations store ids. Places in a work, words before and after, and the form (`in-text`, `year-only`) are stored by reference id.

## Figures

Pictures are PNG, JPEG, WebP, GIF, BMP, TIFF, SVG or the first page of a PDF. Files are kept unchanged. TIFF and BMP are decoded without loss for the engine, at eight bits for each colour. SVG files with scripts, entities or links to other files, and locked PDF files, are refused.

Cropping hides a part of a picture and does not cut the file, so the whole picture is also inside the PDF. Each picture can have a letter, a caption and an id, which cross-references use. Source and rights are printed under the figure as they were typed. CMYK pictures are named by the checks, because the PDF has no ink profile.

## Tables

Cells stay text. CSV, TSV and cells copied from a spreadsheet are read character for character. Alignment at the decimal point, lines and column widths are settings beside the content; no number is rounded or rewritten for the page.

## Formulas

The article keeps formulas in the TeX subset of `src/math`. Word formulas and MathML are converted to it; MathML with elements that have no counterpart is not taken, and the elements are named. The preview beside the formula is drawn by the browser from MathML and can differ in detail from the page, which the engine sets.
