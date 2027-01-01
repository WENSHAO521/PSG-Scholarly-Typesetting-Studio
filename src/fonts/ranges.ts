/** Sorted code point ranges, both ends inclusive. */
export type Ranges = readonly (readonly [number, number])[];

export function parseUnicodeRange(value: string): [number, number][] {
  return value.split(',').flatMap((part): [number, number][] => {
    const match = /^\s*U\+([0-9a-f]+)(\?*)(?:-([0-9a-f]+))?\s*$/i.exec(part);
    if (!match) return [];
    const [, start = '', wildcards = '', end] = match;
    const from = parseInt(start + '0'.repeat(wildcards.length), 16);
    return [[from, end ? parseInt(end, 16) : parseInt(start + 'f'.repeat(wildcards.length), 16)]];
  });
}

export function covers(ranges: Ranges, codePoint: number): boolean {
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [from, to] = ranges[middle]!;
    if (codePoint < from) high = middle - 1;
    else if (codePoint > to) low = middle + 1;
    else return true;
  }
  return false;
}
