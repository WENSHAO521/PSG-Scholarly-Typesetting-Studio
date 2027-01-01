import { unzlibSync } from 'fflate';

/**
 * Bundled Chinese and Korean fonts come as about a hundred slices per weight. The typesetting engine wants one font,
 * so the slices an article needs are unpacked and joined into a single TrueType font in memory.
 */

type Tables = Map<string, Uint8Array>;
const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const tagAt = (data: Uint8Array, at: number) => String.fromCharCode(...data.subarray(at, at + 4));

/** The tables of a WOFF 1.0 file (https://www.w3.org/TR/WOFF/), which are packed with zlib one by one. */
export function unpackWoff(data: Uint8Array): Tables {
  if (tagAt(data, 0) !== 'wOFF') throw new Error('not a WOFF font');
  const v = view(data);
  const tables: Tables = new Map();
  for (let i = 0; i < v.getUint16(12); i += 1) {
    const at = 44 + i * 20;
    const [offset, packed, size] = [v.getUint32(at + 4), v.getUint32(at + 8), v.getUint32(at + 12)];
    const bytes = data.subarray(offset, offset + packed);
    tables.set(tagAt(data, at), packed < size ? unzlibSync(bytes, { out: new Uint8Array(size) }) : bytes);
  }
  return tables;
}

const table = (tables: Tables, tag: string) => {
  const data = tables.get(tag);
  if (!data) throw new Error(`font without ${tag}`);
  return data;
};

/** Characters and their glyphs, from the subtables Unicode fonts use (formats 4 and 12). */
function readCmap(data: Uint8Array): Map<number, number> {
  const v = view(data);
  const map = new Map<number, number>();
  for (let i = 0; i < v.getUint16(2); i += 1) {
    const at = v.getUint32(8 + i * 8);
    const format = v.getUint16(at);
    if (format === 12) {
      for (let g = 0; g < v.getUint32(at + 12); g += 1) {
        const [from, to, glyph] = [0, 4, 8].map((d) => v.getUint32(at + 16 + g * 12 + d)) as [number, number, number];
        for (let c = from; c <= to; c += 1) map.set(c, glyph + c - from);
      }
    } else if (format === 4) {
      const count = v.getUint16(at + 6) / 2;
      for (let s = 0; s < count; s += 1) {
        const end = v.getUint16(at + 14 + s * 2);
        const start = v.getUint16(at + 16 + (count + s) * 2);
        const delta = v.getUint16(at + 16 + (2 * count + s) * 2);
        const rangeAt = at + 16 + (3 * count + s) * 2;
        const range = v.getUint16(rangeAt);
        for (let c = start; c <= end && c < 0xffff; c += 1) {
          const raw = range ? v.getUint16(rangeAt + range + (c - start) * 2) : c;
          const glyph = range && !raw ? 0 : (raw + delta) & 0xffff;
          if (glyph) map.set(c, glyph);
        }
      }
    }
  }
  return map;
}

/** Glyphs made of other glyphs name them by number. */
function renumberParts(glyph: Uint8Array, renumber: (old: number) => number) {
  const v = view(glyph);
  if (glyph.length < 10 || v.getInt16(0) >= 0) return;
  for (let at = 10; ; ) {
    const flags = v.getUint16(at);
    v.setUint16(at + 2, renumber(v.getUint16(at + 2)));
    at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
    if (!(flags & 0x20)) return;
  }
}

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function writeCmap(map: ReadonlyMap<number, number>): Uint8Array {
  const groups: [number, number, number][] = [];
  for (const [char, glyph] of [...map].sort((a, b) => a[0] - b[0])) {
    const last = groups.at(-1);
    if (last && char === last[1] + 1 && glyph === last[2] + char - last[0]) last[1] = char;
    else groups.push([char, char, glyph]);
  }
  const out = new Uint8Array(28 + groups.length * 12);
  const v = view(out);
  v.setUint16(2, 1);
  v.setUint16(4, 3);
  v.setUint16(6, 10);
  v.setUint32(8, 12);
  v.setUint16(12, 12);
  v.setUint32(16, 16 + groups.length * 12);
  v.setUint32(24, groups.length);
  groups.forEach((g, i) => g.forEach((n, j) => v.setUint32(28 + i * 12 + j * 4, n)));
  return out;
}

function writeNames(names: Record<number, string>): Uint8Array {
  const entries = Object.entries(names).map(([id, text]) => ({ id: Number(id), text: new Uint8Array(text.length * 2).map((_, i) => (i % 2 ? text.charCodeAt(i >> 1) & 0xff : text.charCodeAt(i >> 1) >> 8)) }));
  const head = new Uint8Array(6 + entries.length * 12);
  const v = view(head);
  v.setUint16(2, entries.length);
  v.setUint16(4, head.length);
  let at = 0;
  entries.forEach(({ id, text }, i) => {
    [3, 1, 0x409, id, text.length, at].forEach((n, j) => v.setUint16(6 + i * 12 + j * 2, n));
    at += text.length;
  });
  return concat([head, ...entries.map((e) => e.text)]);
}

function writeFont(tables: Tables): Uint8Array<ArrayBuffer> {
  const list = [...tables].sort(([a], [b]) => (a < b ? -1 : 1));
  const head = new Uint8Array(12 + list.length * 16);
  const v = view(head);
  const power = 2 ** Math.floor(Math.log2(list.length));
  v.setUint32(0, 0x00010000);
  [list.length, power * 16, Math.log2(power), (list.length - power) * 16].forEach((n, i) => v.setUint16(4 + i * 2, n));
  let at = head.length;
  const parts: Uint8Array[] = [head];
  list.forEach(([tag, data], i) => {
    for (let c = 0; c < 4; c += 1) head[12 + i * 16 + c] = tag.charCodeAt(c);
    const padded = data.length % 4 ? concat([data, new Uint8Array(4 - (data.length % 4))]) : data;
    const p = view(padded);
    let sum = 0;
    for (let w = 0; w < padded.length; w += 4) sum = (sum + p.getUint32(w)) >>> 0;
    [sum, at, data.length].forEach((n, j) => v.setUint32(16 + i * 16 + j * 4, n));
    parts.push(padded);
    at += padded.length;
  });
  return concat(parts);
}

/** Joins slices of one font. Where two slices hold the same character the first one counts. */
export function joinSlices(slices: readonly Uint8Array[], { family, weight }: { family: string; weight: number }): Uint8Array<ArrayBuffer> {
  const glyphs: Uint8Array[] = [];
  const metrics: Uint8Array[] = [];
  const map = new Map<number, number>();
  let base: Tables | undefined;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const limits: number[] = [];
  for (const slice of slices) {
    const tables = unpackWoff(slice);
    base ??= tables;
    const [head, hhea, maxp, hmtx, loca, glyf] = ['head', 'hhea', 'maxp', 'hmtx', 'loca', 'glyf'].map((t) => table(tables, t)) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
    const count = view(maxp).getUint16(4);
    const long = view(head).getInt16(50) === 1;
    const wide = view(hhea).getUint16(34);
    const l = view(loca);
    const place = (i: number) => (long ? l.getUint32(i * 4) : l.getUint16(i * 2) * 2);
    // Only the first slice brings the sign for missing characters, glyph 0.
    const first = glyphs.length ? 1 : 0;
    const shift = glyphs.length - first;
    for (let i = first; i < count; i += 1) {
      const glyph = glyf.slice(place(i), place(i + 1));
      renumberParts(glyph, (old) => (old ? old + shift : 0));
      glyphs.push(glyph.length % 4 ? concat([glyph, new Uint8Array(4 - (glyph.length % 4))]) : glyph);
      const metric = new Uint8Array(4);
      const at = Math.min(i, wide - 1) * 4;
      metric.set(hmtx.subarray(at, at + 2));
      metric.set(i < wide ? hmtx.subarray(at + 2, at + 4) : hmtx.subarray(wide * 4 + (i - wide) * 2, wide * 4 + (i - wide) * 2 + 2), 2);
      metrics.push(metric);
    }
    for (const [char, glyph] of readCmap(table(tables, 'cmap'))) if (!map.has(char)) map.set(char, glyph + shift);
    [36, 38].forEach((at, i) => (box[i] = Math.min(box[i]!, view(head).getInt16(at))));
    [40, 42].forEach((at, i) => (box[i + 2] = Math.max(box[i + 2]!, view(head).getInt16(at))));
    for (let i = 0; i < 13; i += 1) limits[i] = Math.max(limits[i] ?? 0, view(maxp).getUint16(6 + i * 2));
  }
  if (!base) throw new Error('no slices');
  if (glyphs.length > 0xffff) throw new Error('too many glyphs for one font');
  const loca = new Uint8Array((glyphs.length + 1) * 4);
  let at = 0;
  glyphs.forEach((glyph, i) => {
    at += glyph.length;
    view(loca).setUint32((i + 1) * 4, at);
  });
  const [head, hhea, maxp, os2] = ['head', 'hhea', 'maxp', 'OS/2'].map((t) => table(base, t).slice()) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  view(head).setInt16(50, 1);
  box.forEach((n, i) => view(head).setInt16(36 + i * 2, n));
  view(hhea).setUint16(34, glyphs.length);
  view(maxp).setUint16(4, glyphs.length);
  limits.forEach((n, i) => view(maxp).setUint16(6 + i * 2, n));
  view(os2).setUint16(4, weight);
  const post = new Uint8Array(32);
  view(post).setUint32(0, 0x00030000);
  const style = weight >= 700 ? 'Bold' : 'Regular';
  return writeFont(
    new Map([
      ['head', head], ['hhea', hhea], ['maxp', maxp], ['OS/2', os2], ['post', post], ['loca', loca],
      ['hmtx', concat(metrics)], ['glyf', concat(glyphs)], ['cmap', writeCmap(map)],
      ['name', writeNames({ 1: family, 2: style, 4: `${family} ${style}`, 6: `${family.replaceAll(' ', '')}-${style}` })],
    ]),
  );
}

/** One font out of a collection (TTC), as a file of its own; any other font file comes back as it is. */
export function unpackFace(data: Uint8Array<ArrayBuffer>, index: number): Uint8Array<ArrayBuffer> {
  if (tagAt(data, 0) !== 'ttcf') return data;
  const v = view(data);
  const at = v.getUint32(12 + Math.max(0, index) * 4);
  const tables: Tables = new Map();
  for (let i = 0; i < v.getUint16(at + 4); i += 1) {
    const entry = at + 12 + i * 16;
    tables.set(tagAt(data, entry), data.slice(v.getUint32(entry + 8), v.getUint32(entry + 8) + v.getUint32(entry + 12)));
  }
  const font = writeFont(tables);
  view(font).setUint32(0, v.getUint32(at));
  return font;
}
