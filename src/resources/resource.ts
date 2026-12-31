/** Binary assets (currently journal logos), stored once per content hash and referenced by it. */
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' } as const;
export type ImageType = keyof typeof IMAGE_TYPES;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export interface Resource {
  id: string;
  type: ImageType;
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
  return null;
}

export async function imageResource(bytes: Uint8Array<ArrayBuffer>): Promise<Resource | null> {
  const type = sniffImage(bytes);
  if (!type || bytes.byteLength > MAX_IMAGE_BYTES) return null;
  return { id: await sha256(bytes), type, bytes };
}
