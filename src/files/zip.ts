import { unzipSync } from 'fflate';

export interface ZipLimits {
  /** Entries in the archive, wanted or not. */
  entries: number;
  /** All entries together, unpacked. */
  total: number;
  /** One entry, unpacked; 0 leaves it out. */
  entry: (name: string) => number;
}

export class ZipLimitError extends Error {}

/**
 * Unpacks a ZIP container within limits. Sizes come from the directory, before anything is inflated,
 * so a small file cannot expand without bound; an entry that lies about its size is cut off at the size it claims.
 * Synchronous on purpose: fflate's asynchronous API starts workers from blob URLs, which the content security policy forbids.
 */
export function unzip(bytes: Uint8Array, limits: ZipLimits): Record<string, Uint8Array<ArrayBuffer>> {
  let entries = 0;
  let total = 0;
  return unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      entries += 1;
      total += originalSize;
      const limit = limits.entry(name);
      if (entries > limits.entries || total > limits.total || (limit > 0 && originalSize > limit)) throw new ZipLimitError(name);
      return limit > 0;
    },
  }) as Record<string, Uint8Array<ArrayBuffer>>;
}
