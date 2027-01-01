# The document model

The article is structured content that knows nothing about its appearance or about any output format. It is defined in [src/document/model.ts](../src/document/model.ts); numbering is worked out from it in [src/document/numbering.ts](../src/document/numbering.ts).

The distinctions follow the [JATS Journal Publishing Tag Set](https://jats.nlm.nih.gov/publishing/). There is no JATS output yet; the tables below show where each part would go.

## Front matter

| Here | JATS |
| --- | --- |
| `type`: research, review, editorial, commentary, book review, case report, letter, other | `article/@article-type` |
| `language` | `article/@xml:lang` |
| `title`, `subtitle`, `runningTitle` | `article-title`, `subtitle`, `alt-title[@alt-title-type="running-head"]` |
| `reviewedWork` | `product` |
| `authors` in order: names, email, ORCID iD, corresponding author, CRediT roles | `contrib`, `contrib-id`, `xref[@ref-type="corresp"]`, `role` |
| `affiliations`, referred to by id | `aff`, `xref[@ref-type="aff"]` |
| `abstract`: blocks; headings make it a structured abstract | `abstract`, `abstract/sec` |
| `keywords` | `kwd-group` |
| `translations`: title, abstract and keywords in another language | `trans-title-group`, `trans-abstract`, `kwd-group/@xml:lang` |
| `publication`: volume, issue, year, first page, article number, DOI, dates, copyright, licence | `volume`, `issue`, `pub-date`, `fpage`, `elocation-id`, `article-id`, `history`, `permissions` |

Journal title, abbreviation, ISSN and publisher are the same for every article of a journal, so they belong to the journal master ([src/master/model.ts](../src/master/model.ts); JATS `journal-meta`).

The article type is a description. It never requires, adds or removes sections.

## Body

`body` is a flat list of blocks. A section is a heading and everything up to the next heading of the same or a higher level, so moving a section moves a run of blocks ([src/document/sections.ts](../src/document/sections.ts)).

| Block | JATS |
| --- | --- |
| `heading`, levels 1 to 6; may be unnumbered; a first-level heading may start the appendices | `sec/title`, `app` |
| `paragraph`, `quote` | `p`, `disp-quote` |
| `listItem` with marker, level and optional start number | `list`, `list-item` |
| `figure` with one or more images, caption, own label | `fig`, `fig-group`, `graphic`, `alt-text` |
| `table` with spanning cells, header rows, caption, notes, own label | `table-wrap`, `table`, `table-wrap-foot` |
| `equation` | `disp-formula` |

Inline content is a list of runs: text with formatting and an optional link, `math`, a reference to a note, a citation, or a cross-reference (`xref`).

## Back matter

`notes` (`fn`; footnotes and endnotes), `references` (`ref` with `mixed-citation`: the author's own wording, not split into fields) and `statements`: acknowledgements, funding, author contributions, competing interests, ethics, data availability, use of AI, and others with a heading of their own (`ack`, `funding-statement`, `fn[@fn-type]`, `notes`).

If no contribution statement is written, one is set from the authors' CRediT roles.

## Identity and numbering

Every block, author, affiliation, note, reference, statement and translation has an `id` that is given once and never changes when it is edited, moved, cut and pasted, saved or reopened. A copy that stays beside its original gets a new one.

Citations, cross-references and note marks store the id of their target, never a number. Numbers for sections, figures, tables, equations, notes and references are computed from the current order. A mention may keep wording of its own (`text`), as with “Quill (2015)”; it is still linked. Mentions whose target has been removed are counted in the status bar and shown as `??`.

Figures and tables without a caption, a label or a mention are not numbered.

## Formulas

Formulas are stored in a subset of TeX, read by [src/math/tex.ts](../src/math/tex.ts) and passed to the typesetting engine by [src/typeset/formula.ts](../src/typeset/formula.ts):

- scripts, primes, `\frac` `\dfrac` `\tfrac` `\binom`, `\sqrt[n]{}`, `\left` `\right`, accents, `\overline` `\underline` `\overbrace` `\underbrace` `\overset` `\underset`;
- sums, products, integrals and limits with `\limits` and `\nolimits`;
- `matrix`, `pmatrix`, `bmatrix`, `Bmatrix`, `vmatrix`, `Vmatrix`, `cases`, `aligned`, `array`;
- Greek letters, operators, relations, arrows, `\text`, `\mathrm`, `\mathbf`, `\mathit`, `\mathbb`, `\mathcal`, `\mathfrak`, `\mathsf`, `\mathtt`, `\operatorname`.

There are no macros and no packages. A command that is not known is shown by its name and reported below the formula, never dropped. A displayed equation imported from Word also keeps its original OMML until the formula is edited.
