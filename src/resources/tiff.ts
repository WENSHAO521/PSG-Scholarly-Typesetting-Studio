import { zlibSync } from 'fflate';
import { decode, decodeImage, toRGBA8 } from 'utif2';
import { imageSize } from './resource';

/** More than any scan that is printed on one page, and little enough to hold in memory. */
const MAX_PIXELS = 120_000_000;

/** The first image of a TIFF file as PNG, pixel for pixel. The engine does not read TIFF; the file in the project stays as it is. */
export function tiffToPng(bytes: Uint8Array): Uint8Array {
  const size = imageSize(bytes);
  if (!size || size.width * size.height > MAX_PIXELS) throw new Error('The TIFF file is too large');
  const file = bytes.slice().buffer;
  const [page] = decode(file);
  if (!page) throw new Error('The TIFF file holds no image');
  decodeImage(file, page);
  const pixels = toRGBA8(page);
  if (pixels.length !== page.width * page.height * 4 || !page.width) throw new Error('The TIFF file cannot be read');
  return writePng(pixels, page.width, page.height);
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function chunk(name: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < data.length + 8; i++) crc = CRC[(crc ^ out[i]!) & 255]! ^ (crc >>> 8);
  view.setUint32(data.length + 8, (crc ^ 0xffffffff) >>> 0);
  return out;
}
/** A PNG needs no canvas, so the same pixels come out in every browser. */
export function writePng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const clear = rgba.some((v, i) => i % 4 === 3 && v !== 255);
  const channels = clear ? 4 : 3;
  const rows = new Uint8Array((width * channels + 1) * height);
  for (let y = 0, to = 0; y < height; y++) {
    to += 1;
    for (let x = 0; x < width; x++) for (let c = 0; c < channels; c++) rows[to++] = rgba[(y * width + x) * 4 + c]!;
  }
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, clear ? 6 : 2, 0, 0, 0], 8);
  const parts = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), chunk('IHDR', head), chunk('IDAT', zlibSync(rows)), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}
