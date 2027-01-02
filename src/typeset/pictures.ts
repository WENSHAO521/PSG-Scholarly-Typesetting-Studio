import { useEffect, useState } from 'react';
import type { Project } from '../project/model';
import { produce } from './produce';
import { BLANK } from './sheet';

/**
 * Small pictures of masters, set by the same engine as every article. They are made one after another and only while someone
 * is looking, and the pages on screen are not disturbed.
 */
export interface Pictures {
  urls: string[];
  /** Pages of the whole article, of which there may be pictures of the first few only. */
  pages: number;
}

/** Oldest first. Enough for the whole library and a good number of articles set in it. */
const KEPT = 80;
const made = new Map<string, Promise<Pictures | null>>();
const users = new Map<string, number>();
let queue: Promise<unknown> = Promise.resolve();

function forget() {
  for (const [key, pictures] of made) {
    if (made.size <= KEPT) return;
    if (users.get(key)) continue;
    made.delete(key);
    void pictures.then((p) => p?.urls.forEach((url) => URL.revokeObjectURL(url)));
  }
}

function picturesOf(key: string, count: number, project: () => Project): Promise<Pictures | null> {
  let pictures = made.get(key);
  if (!pictures) {
    const wanted = () => (users.get(key) ?? 0) > 0;
    pictures = queue.then(async () => {
      const result = wanted() ? await produce(project(), BLANK, wanted, count) : null;
      return result && { urls: result.pictures!.map((svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))), pages: result.inspection.pages.length };
    });
    // Given up or failed: the next one who asks starts again.
    pictures.then((p) => p ?? made.delete(key), () => made.delete(key));
    queue = pictures.catch(() => undefined);
    made.set(key, pictures);
    forget();
  }
  return pictures;
}

/** `key` names everything the pictures depend on; null for none yet. */
export function usePictures(key: string | null, count: number, project: () => Project): { pictures: Pictures | null; failed: boolean } {
  const [state, setState] = useState<{ key: string; pictures: Pictures | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (key === null) return;
    let current = true;
    users.set(key, (users.get(key) ?? 0) + 1);
    // Null means that the former reader went away while they were being made.
    const load = (): Promise<void> => picturesOf(key, count, project).then((pictures) => (!current ? undefined : pictures ? setState({ key, pictures, failed: false }) : load()));
    load().catch((error: unknown) => {
      console.warn('Master not drawn', error);
      if (current) setState({ key, pictures: null, failed: true });
    });
    return () => {
      current = false;
      users.set(key, users.get(key)! - 1);
    };
    // The key stands for the project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, count]);
  return state?.key === key ? state : { pictures: null, failed: false };
}
