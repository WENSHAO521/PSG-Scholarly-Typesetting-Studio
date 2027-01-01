import { z } from 'zod';

/** Binary assets (journal logos, figures and imported manuscripts), stored once per content hash and referenced by it. */
export const resourceIdSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** Images every browser can draw. */
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp' } as const;
/** Images found in Word manuscripts that browsers cannot draw. They are kept, so nothing is lost, and shown as a labelled frame. */
const KEPT_IMAGE_TYPES = { 'image/tiff': 'tiff', 'image/emf': 'emf', 'image/wmf': 'wmf' } as const;
export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const RESOURCE_TYPES = { ...IMAGE_TYPES, ...KEPT_IMAGE_TYPES, [DOCX_TYPE]: 'docx' } as const;
export type ResourceType = keyof typeof RESOURCE_TYPES;
export type ImageType = Exclude<ResourceType, typeof DOCX_TYPE>;
export const canDraw = (type: ResourceType) => type in IMAGE_TYPES;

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

/** A picture that can be drawn, for a logo or a figure the user picks. */
export async function imageResource(bytes: Uint8Array<ArrayBuffer>, limit = MAX_IMAGE_BYTES): Promise<Resource | null> {
  const type = sniffImage(bytes);
  if (!type || !canDraw(type) || bytes.byteLength > limit) return null;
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
      default:
        return null;
    }
  } catch {
    return null;
  }
}
