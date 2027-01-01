import { readFileSync } from 'node:fs';

export const read = (name: string) => new Uint8Array(readFileSync(`src/fonts/files/${name}.ttf`));
const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

/** A bundled font under another name and with other permissions, as a font a user might add. */
export function ownFont(source: string, from: string, to: string, fsType: number): Uint8Array<ArrayBuffer> {
  const bytes = read(source);
  const view = new DataView(bytes.buffer);
  const tables = new Map(Array.from({ length: view.getUint16(4) }, (_, i) => [latin(bytes.subarray(12 + i * 16, 16 + i * 16)), { at: view.getUint32(20 + i * 16), length: view.getUint32(24 + i * 16) }]));
  view.setUint16(tables.get('OS/2')!.at + 8, fsType);
  const { at, length } = tables.get('name')!;
  const wide = (text: string) => [...text].flatMap((c) => [0, c.charCodeAt(0)]);
  const [a, b] = [wide(from), wide(to)];
  if (a.length !== b.length) throw new Error('names must be of one length');
  for (let i = at; i < at + length - a.length; i += 1) if (a.every((v, k) => bytes[i + k] === v)) bytes.set(b, i);
  return bytes as Uint8Array<ArrayBuffer>;
}
