# The `.psgsts` project file

A ZIP container with these entries. Format version 2, which covers the container; `schema` in `project.json` counts the changes of its content and is now 4.

| Entry | Content |
| --- | --- |
| `manifest.json` | Format, version, and the size and SHA-256 of every other entry. First entry, stored uncompressed. |
| `project.json` | The project: article, journal master, and where an imported article came from. |
| `resources/<sha256>.<ext>` | Images the project refers to, and the Word manuscript it was imported from (`docx`), stored uncompressed and named by their own hash. |

```json
{
  "format": "psgsts",
  "version": 2,
  "app": "PSG Scholarly Typesetting Studio 0.1.0-dev",
  "savedAt": "2027-01-01T00:00:00.000Z",
  "entries": { "project.json": { "sha256": "…", "size": 12345 } }
}
```

`project.json` follows `projectSchema` in [src/project/model.ts](../src/project/model.ts). The article part, described in [document-model.md](document-model.md), is defined in [src/document/model.ts](../src/document/model.ts) and the master part in [src/master/model.ts](../src/master/model.ts); see [journal-masters.md](journal-masters.md). The schemas are strict: unknown fields are refused, so a newer file can never be opened with part of it silently missing. `adjustments` holds layout decisions about single parts of this article, by block id: a break before it, an object over all columns or free to move, the width of its pictures, a section in one column. They live beside the article, whose content they never touch. The master names an added font as `local:` and its family; the font file itself is never part of a project.

The article body always has at least one block; an article without text has one empty paragraph.

For an imported project, `origin` holds the hash and name of the manuscript, the paragraphs of it that each part of the article came from, the paragraphs that were left out, and the parts nobody has confirmed yet.

## Reading

[src/project/file.ts](../src/project/file.ts) checks the whole file before the app changes anything:

1. It is a ZIP file with a `psgsts` manifest. Otherwise: *not a project*.
2. Its version is known. A higher version is reported as *newer*, not as damaged.
3. The number of entries and their sizes, each and together, are within limits, checked before anything is unpacked. Otherwise: *too large*.
4. Every listed entry is present, with the right size and hash; the project fits the schema; every image it refers to is there and really is an image. Otherwise: *damaged*.

The hashes detect accidents, not forgery: anyone can change a file and recompute them. The file is not encrypted.

## Opening and importing

*Open* keeps the project's identity. If this browser already has a different version of the same project, the user chooses between keeping both, replacing the stored one, and opening the stored one. *Import* always creates an independent copy.

## Versions

| `schema` | Written by | Difference |
| --- | --- | --- |
| 1 | Phase 01 | Plain-text titles and abstract, one affiliation text per author, body of paragraphs, headings and quotations |
| 2 | Phase 02 | The structured model; `schema: 2` and `origin` in `project.json` |
| 3 | Phase 03 | Page sizes, columns and finer text settings in the master; `adjustments` in `project.json` |
| 4 | Phase 04 | The full set of values of a master, what it prescribed beside what the article uses (`inherited` and `style`), its version and that of the group standard; the journal with its rules; `section` |
| 5 | Template library | Settings for the margin column, contents, the foot of the first page, lines of authors, type of title and abstract, lines between columns, large first letters, headings in the line, forms of citation numbers and captions, and fonts for titles and small text. In older files they are switched off. |
| 6 | Phase 05 | Data of references, details of citations, a citation style in the master and the journal, cropping, parts, source and rights of figures, and lines and decimal alignment of tables. Older files open without any of these and look as before. |

Files of schemas 1 to 4, projects stored in the browser and saved journal masters are converted when they are read ([src/project/migrate.ts](../src/project/migrate.ts)); the converted project is then checked like any other. Articles of older versions keep their single A4 column and their sizes, but lines break differently, because Phase 03 sets them with another engine. Files of Phase 03 look exactly as before: a test compares the digests of their pages. An older app reports a file of a later version as *newer* and does not open it.

Real files of schemas 1 to 3 are kept in `tests/fixtures/` and opened by the tests.

## Changing the format

Raise `FORMAT_VERSION` and `PROJECT_SCHEMA` whenever an existing app could not read the new data, which includes adding a field. Add a step to `migrate.ts` and keep a real file of the previous version as a fixture. Projects in IndexedDB go through the same conversion.
