# The `.psgsts` project file

A ZIP container with these entries. Format version 1.

| Entry | Content |
| --- | --- |
| `manifest.json` | Format, version, and the size and SHA-256 of every other entry. First entry, stored uncompressed. |
| `project.json` | The project: article and journal master. |
| `resources/<sha256>.<ext>` | Images the project refers to (`png`, `jpg`, `webp`), stored uncompressed and named by their own hash. |

```json
{
  "format": "psgsts",
  "version": 1,
  "app": "PSG Scholarly Typesetting Studio 0.1.0-dev",
  "savedAt": "2027-01-01T00:00:00.000Z",
  "entries": { "project.json": { "sha256": "…", "size": 12345 } }
}
```

`project.json` follows `projectSchema` in [src/project/model.ts](../src/project/model.ts). The article part is defined in [src/document/model.ts](../src/document/model.ts) and the master part in [src/master/model.ts](../src/master/model.ts). The schemas are strict: unknown fields are refused, so a newer file can never be opened with part of it silently missing. The article body always has at least one block; an article without text has one empty paragraph.

## Reading

[src/project/file.ts](../src/project/file.ts) checks the whole file before the app changes anything:

1. It is a ZIP file with a `psgsts` manifest. Otherwise: *not a project*.
2. Its version is known. A higher version is reported as *newer*, not as damaged.
3. The number of entries and their sizes, each and together, are within limits, checked before anything is unpacked. Otherwise: *too large*.
4. Every listed entry is present, with the right size and hash; the project fits the schema; every image it refers to is there and really is an image. Otherwise: *damaged*.

The hashes detect accidents, not forgery: anyone can change a file and recompute them. The file is not encrypted.

## Opening and importing

*Open* keeps the project's identity. If this browser already has a different version of the same project, the user chooses between keeping both, replacing the stored one, and opening the stored one. *Import* always creates an independent copy.

## Changing the format

Raise `FORMAT_VERSION` whenever an existing app could not read the new file, which includes adding a field. Keep reading older versions by converting them, in `readProjectFile`, to the current shape before validation, and keep a real file of each version as a test fixture. Projects in IndexedDB use the same schema, so they need the same conversion in [src/storage/db.ts](../src/storage/db.ts).
