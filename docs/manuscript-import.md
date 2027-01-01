# Importing Word manuscripts

Everything happens in the browser. The file is not uploaded, and nothing outside it is opened.

```
.docx ─► docx/package ─► docx/read ─► Manuscript ─► import/recognise ─► roles ─► import/build ─► Article
          (ZIP, XML)     (OOXML)      (what it      (what each paragraph    ▲      (structure,
                                       contains)     probably is)           │       links, audit)
                                                                    the user corrects
```

1. **Reading** ([src/docx](../src/docx)) works on the Office Open XML itself, not on an HTML conversion. It resolves paragraph and character styles, list numbering, merged cells, fields, footnotes, endnotes, text boxes, tracked changes and formulas. The result, `Manuscript`, lists every paragraph in order and says nothing about its meaning.
2. **Recognition** ([src/import/recognise.ts](../src/import/recognise.ts)) proposes one role per paragraph, such as title, authors, heading 2, caption or reference, and says whether it is sure, likely or unsure. It uses styles, position, type size, numbering and common wording in English, Chinese and Korean. No section names are required.
3. **Review.** The user sees the manuscript with its roles beside the resulting structure and changes any role. Each change rebuilds the article.
4. **Building** ([src/import/build.ts](../src/import/build.ts)) makes the article: it splits author lines, matches affiliations, joins captions to figures and tables, links citations to references and mentions to their targets, and replaces typed numbers that match automatic numbering.
5. **Audit.** At the end, the text of every paragraph is looked for in the article. A paragraph whose words are missing and that nobody left out is reported as a problem, with a link to it.

## What is certain and what is not

Recognised details (type, language, title, authors, abstract, keywords, translations, publication details, statements, references) are marked *unconfirmed* in the project until the user confirms each part. The structure panel, the forms and the status bar show what is still open. Details that the manuscript does not contain are listed as missing and stay empty. File properties such as Word's “author” are never used.

The original file is stored in the project, unchanged, together with the paragraph numbers that each part came from. The *Original* tab shows it beside the article in either direction, lists what was left out, and gives the file back byte for byte.

## What is taken over differently

| In Word | Here |
| --- | --- |
| Tracked insertions and deletions | As if accepted; the deleted words are listed in the check |
| Comments, headers, footers, text boxes | Kept in the manuscript view; comments, headers and footers are left out by default, text boxes become paragraphs to check |
| Hidden text, tables of contents | Left out and listed |
| Pictures inside a paragraph or a table cell | Become figures of their own after it |
| EMF, WMF and TIFF pictures | Kept in the project, but browsers cannot draw them: a labelled frame holds the place until a PNG, JPEG, WebP, GIF or BMP image replaces it |
| Charts, SmartArt, embedded objects, equations of the old Equation Editor, pictures stored elsewhere | An empty figure holds the place |
| Tables inside tables | Text in the cell |
| Fonts, colours, sizes, small capitals, spacing, page layout | Left behind: the journal master decides |
| Two columns | Read in order; pages are set in one column for now |

## Hostile files

- The file is at most 64 MB; the number of entries and their unpacked sizes are limited and checked before anything is unpacked.
- The XML reader refuses document types, so there are no entities to expand or fetch, and limits depth and number of elements.
- Links to pictures or templates elsewhere are never followed. The content security policy would block them as well.
- Hyperlinks are kept only for `http`, `https` and `mailto`.
- Macros, fonts and embedded files are not unpacked. The type of an image is decided by its bytes, not by its name.
- Reading runs in a worker that is stopped after 60 seconds. A file that fails leaves the open project untouched.

Password-protected files and the old `.doc` format are refused with an explanation.
