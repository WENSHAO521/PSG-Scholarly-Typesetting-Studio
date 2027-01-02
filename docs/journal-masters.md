# Journal masters

A master decides how the pages of an article look. It never holds article text, and an article never says how it looks, so one article can be set with any master and back again without a change to its content.

## Three levels

| Level | Holds | Where |
| --- | --- | --- |
| **PSG Global Standard** | A value for every setting | [standard.ts](../src/master/standard.ts); changes made in the app are stored in the browser |
| **Journal master** | Only the settings that differ from the standard | Built in ([presets.ts](../src/master/presets.ts)) or stored in the browser |
| **Article** | Only the settings changed for this article | In the project |

Each level stores differences ([template.ts](../src/master/template.ts)). A change in the standard therefore reaches every master that does not say otherwise, and a change in a master every setting that an article has not changed itself. In the app, a mark beside a field shows that it departs from the level above, and the arrow takes it back.

### Articles do not change by themselves

A project holds a complete copy of its design in two forms: `inherited`, what the master prescribed, and `style`, what is printed. Their difference is what was changed for the article. The project also records the version of the master and of the standard. When either has a newer one, the *Journal master* panel offers it, and nothing happens until someone accepts. The article's own changes are kept then.

Saving a master raises its version. The last fifty are kept; taking one back saves it as the newest, so a version number never means two designs.

## Built-in masters

They have no journal's identity. Names, ISSN and logos come from a journal profile or from the article.

| Master | Made for | Layout |
| --- | --- | --- |
| A01 Classical Single Column | Long reading | Centred front matter, wide margins that change sides, headings in capitals, dates after the text, folios outside |
| A02 Modern Double Column | Research in general | Two columns; publication details in a narrow column beside the abstract |
| A03 Humanities and Social Sciences | Arguments with footnotes | One generous column, large footnotes under a full rule, unnumbered headings, references with a hanging indent |
| A04 Medical and Life Sciences | Clinical and laboratory research | Coloured masthead, abstract on a tinted ground, two columns, a line under every table row |
| A05 Science and Engineering | Formulas and wide tables | One wide column with a side column on the first page, equations set left, gridded tables |
| A06 Editorial and Commentary | Opinion | A large title, ragged right text between unequal margins, a coloured edge on the first page; the author signs after the text |
| A07 Book Review | Reviews | Two columns in a book face; the work reviewed stands under the title, the reviewer signs at the end |
| A08 Correction and Retraction Notice | Notices | A prominent label, the article concerned under the title, dates and rights on the first page, a coloured bar on every page |
| A09 Multilingual Article | Several languages | Titles and abstracts in other languages side by side |

Built-in masters cannot be changed. Saving one on the drawing board makes a master of your own that remembers where it came from.

## The drawing board

*Journal master › Design masters…* or *File › Design masters…*. The pages are real pages from the typesetting engine, set with the open article or with a sample.

- **Flowing and fixed.** Title, abstract, text, notes and references flow; where they stand follows from the settings. Running heads, page numbers and *fixed elements* (text, logos, lines, boxes) stand at fixed places, on all pages or on the first, later, left-hand or right-hand ones. Fixed elements lie under the text and take no room, so they cannot disturb page breaks. The checks warn when one meets the text.
- **Dragging** works for margins and fixed elements. They snap to margins, the middle of the page and each other; Alt turns that off. Arrow keys move an element by half a millimetre, with Shift by five. Every position can also be typed.
- Undo on the drawing board belongs to the master. The open article is untouched until *Apply to the article*.

## Journals

A journal profile ([journal.ts](../src/master/journal.ts)) holds what is true of a journal whatever its pages look like: titles, ISSN, publisher, logos, colour and fonts, its default master, and its rules. Sections can have a master and an article type of their own.

The typesetting engine knows no journal. It prints what the profile and the article say, and nothing is filled in for them: a missing ISSN or DOI stays missing, and the checks say so.

| Rule | Effect |
| --- | --- |
| Articles found by page or by article number | Which of the two the checks ask for |
| Wording of volume and issue | A pattern with `{volume}`, `{issue}` and `{year}`, used when the article has every part it names |
| Identifier | DOI, Handle, ARK or none; a prefix to compare with; whether it is required |
| Rights | Printed where the article says nothing itself |
| Dates | Which to print and how. A date that can be read in two ways, such as 03/04/2026, stays as it was typed |
| Statements | Which to print, and which kinds of article need them. A statement that is not printed stays in the article |

A project copies the profile as it is at that moment.

## `.psgmst` master files

A ZIP container with a manifest and checksums, the same as for [project files](project-file.md), with `master.json` instead of `project.json`:

- the master with its id, version and differences;
- the group standard it was made on. Where that differs from the one in the receiving browser, the difference becomes part of the master, so it looks the same;
- the journal that uses it as its default, if there is one, and all images;
- the fonts it asks for, with the copyright and licence notes and the embedding permission that the font files state. **The fonts themselves are never included.**

On import, a font that is missing can be replaced, or kept for when its file is added. Until then another font stands in and the checks report an error. If the browser already has the master, the user chooses between keeping both and making the imported one the newest version.

`schema` in `master.json` is 1. A file with a higher one is refused as *newer*.
