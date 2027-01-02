import { inflateSync } from 'fflate';
import { z } from 'zod';

/** Binary assets (journal logos, figures and imported manuscripts), stored once per content hash and referenced by it. */
export const resourceIdSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** Images every browser can draw. */
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg' } as const;
/** Pictures the typesetting engine draws, or that are decoded for it, though a browser shows no thumbnail of them. */
export const PRINTED_IMAGE_TYPES = { 'image/tiff': 'tiff', 'application/pdf': 'pdf' } as const;
/** Images found in Word manuscripts that nothing here can draw. They are kept, so nothing is lost, and shown as a labelled frame. */
const KEPT_IMAGE_TYPES = { 'image/emf': 'emf', 'image/wmf': 'wmf' } as const;
export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const RESOURCE_TYPES = { ...IMAGE_TYPES, ...PRINTED_IMAGE_TYPES, ...KEPT_IMAGE_TYPES, [DOCX_TYPE]: 'docx' } as const;
export type ResourceType = keyof typeof RESOURCE_TYPES;
export type ImageType = Exclude<ResourceType, typeof DOCX_TYPE>;
export const canDraw = (type: ResourceType) => type in IMAGE_TYPES;
export const canPrint = (type: ResourceType) => canDraw(type) || type in PRINTED_IMAGE_TYPES;
export const isVector = (type: ResourceType) => type === 'image/svg+xml' || type === 'application/pdf';

const MB = 1024 * 1024;
export const MAX_LOGO_BYTES = 5 * MB;
export const MAX_IMAGE_BYTES = 32 * MB;
export const MAX_DOCX_BYTES = 64 * MB;

export interface Resource {
  id: string;
  type: ResourceType;
  bytes: Uint8Array<ArrayBuffer>;
}

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The type comes from the file's own signature, not from its name or the browser's guess. */
export function sniffImage(bytes: Uint8Array): ImageType | null {
  const starts = (signature: number[], at = 0) => signature.every((b, i) => bytes[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (starts([0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (starts([0x42, 0x4d])) return 'image/bmp';
  if (starts([0x49, 0x49, 0x2a, 0x00]) || starts([0x4d, 0x4d, 0x00, 0x2a])) return 'image/tiff';
  if (starts([0x01, 0x00, 0x00, 0x00]) && starts([0x20, 0x45, 0x4d, 0x46], 40)) return 'image/emf';
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  if (/^(?:\uFEFF|ï»¿)?\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE svg[^>[]*(?:\[[^\]]*\])?[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/.test(String.fromCharCode(...bytes.subarray(0, 4096)))) return 'image/svg+xml';
  if (starts([0xd7, 0xcd, 0xc6, 0x9a]) || starts([0x01, 0x00, 0x09, 0x00])) return 'image/wmf';
  return null;
}

const ZIP = [0x50, 0x4b, 0x03, 0x04];

/** Null when the bytes are none of the types this app stores, or too large. */
export async function resourceFrom(bytes: Uint8Array<ArrayBuffer>): Promise<Resource | null> {
  const type = ZIP.every((b, i) => bytes[i] === b) ? DOCX_TYPE : sniffImage(bytes);
  if (!type || bytes.byteLength > (type === DOCX_TYPE ? MAX_DOCX_BYTES : MAX_IMAGE_BYTES)) return null;
  return { id: await sha256(bytes), type, bytes };
}

/**
 * Why a picture is not taken: scripts and entities have no place in a drawing, linked files would be missing or fetched,
 * and a locked PDF cannot be read. Null when there is nothing against it.
 */
export function unsafePicture(bytes: Uint8Array, type: ImageType): 'active' | 'linked' | 'locked' | null {
  if (type === 'image/svg+xml') {
    const text = new TextDecoder().decode(bytes);
    if (/<!ENTITY|<script[\s/>]|<foreignObject[\s/>]|\son[a-z]+\s*=|javascript:/i.test(text)) return 'active';
    if (/(?:href\s*=\s*["']\s*|url\(\s*["']?\s*|@import\s+["']?)(?!#|data:image\/)[^"')\s]/i.test(text)) return 'linked';
  }
  if (type === 'application/pdf') {
    const text = new TextDecoder('latin1').decode(bytes);
    if (/\/Encrypt\b/.test(text)) return 'locked';
  }
  return null;
}

/** A picture that can be drawn, for a logo or a figure the user picks. */
export async function imageResource(bytes: Uint8Array<ArrayBuffer>, limit = MAX_IMAGE_BYTES, usable: (type: ResourceType) => boolean = canDraw): Promise<Resource | null> {
  const type = sniffImage(bytes);
  if (!type || !usable(type) || bytes.byteLength > limit || unsafePicture(bytes, type)) return null;
  return { id: await sha256(bytes), type, bytes };
}

/** Pixel size from the file header, so it is known without a DOM. Null for types that are not read here. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null);
  try {
    switch (sniffImage(bytes)) {
      case 'image/png':
        return size(view.getUint32(16), view.getUint32(20));
      case 'image/gif':
        return size(view.getUint16(6, true), view.getUint16(8, true));
      case 'image/bmp':
        return size(view.getInt32(18, true), Math.abs(view.getInt32(22, true)));
      case 'image/jpeg': {
        let at = 2;
        while (at < bytes.length) {
          if (bytes[at] !== 0xff) return null;
          const marker = bytes[at + 1]!;
          // Start of frame, whichever coding; C4, C8 and CC are something else.
          if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return size(view.getUint16(at + 7), view.getUint16(at + 5));
          at += marker === 0xff ? 1 : 2 + (marker >= 0xd0 && marker <= 0xd9 ? 0 : view.getUint16(at + 2));
        }
        return null;
      }
      case 'image/svg+xml':
        return svgSize(new TextDecoder().decode(bytes));
      case 'image/tiff':
        return tiffSize(view);
      case 'application/pdf':
        return pdfSize(bytes);
      default:
        return null;
    }
  } catch {
    return null;
  }
}

const UNITS: Record<string, number> = { '': 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };
function svgSize(text: string) {
  const tag = /<svg\b[^>]*>/.exec(text)?.[0] ?? '';
  const length = (name: string) => {
    const found = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)([a-z]*)\\s*["']`).exec(tag);
    return found && found[2]! in UNITS ? Number(found[1]) * UNITS[found[2]!]! : 0;
  };
  const box = /\sviewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/.exec(tag);
  const [w, h] = [Number(box?.[1] ?? 0), Number(box?.[2] ?? 0)];
  const width = length('width') || (length('height') && h ? (length('height') * w) / h : w);
  const height = length('height') || (width && w ? (width * h) / w : h);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** Entries of the first image: number, type and value. */
function tiffEntries(view: DataView): Map<number, number> {
  const little = view.getUint8(0) === 0x49;
  const at = view.getUint32(4, little);
  return new Map(Array.from({ length: view.getUint16(at, little) }, (_, i) => {
    const entry = at + 2 + i * 12;
    return [view.getUint16(entry, little), view.getUint16(entry + 2, little) === 3 ? view.getUint16(entry + 8, little) : view.getUint32(entry + 8, little)];
  }));
}
function tiffSize(view: DataView) {
  const entries = tiffEntries(view);
  const [width, height] = [entries.get(256) ?? 0, entries.get(257) ?? 0];
  return width > 0 && height > 0 ? { width, height } : null;
}

/** The first page box, looked for in the file and in its compressed objects. */
function pdfSize(bytes: Uint8Array) {
  const text = new TextDecoder('latin1').decode(bytes);
  const find = (source: string) => /\/(?:CropBox|MediaBox)\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(source)?.slice(1).map(Number);
  let box = find(text);
  for (const match of box ? [] : text.matchAll(/\/ObjStm\b[\s\S]{0,400}?stream\r?\n/g)) {
    const from = match.index + match[0].length;
    const end = text.indexOf('endstream', from);
    try {
      box = find(new TextDecoder('latin1').decode(inflateSync(bytes.subarray(from + 2, end))));
    } catch {
      // Another object may hold the page.
    }
    if (box) break;
  }
  if (!box) return null;
  const [width, height] = [Math.abs(box[2]! - box[0]!) * (4 / 3), Math.abs(box[3]! - box[1]!) * (4 / 3)];
  return width >= 1 && height >= 1 ? { width, height } : null;
}

/** Pictures made for printing inks. Null where the file does not say. */
export function colourSpace(bytes: Uint8Array): 'cmyk' | 'grey' | 'rgb' | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const type = sniffImage(bytes);
  try {
    if (type === 'image/png') return [0, 4].includes(bytes[25]!) ? 'grey' : 'rgb';
    if (type === 'image/tiff') {
      const kind = tiffEntries(view).get(262);
      return kind === 5 ? 'cmyk' : kind === 0 || kind === 1 ? 'grey' : 'rgb';
    }
    if (type !== 'image/jpeg') return null;
    for (let at = 2; at < bytes.length; at += 2 + view.getUint16(at + 2)) {
      const marker = bytes[at + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return bytes[at + 9] === 4 ? 'cmyk' : bytes[at + 9] === 1 ? 'grey' : 'rgb';
    }
  } catch {
    // A damaged header says nothing.
  }
  return null;
}
