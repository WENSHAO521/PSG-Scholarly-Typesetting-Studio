import { loadResource } from '../storage/db';

/** Object URLs for stored resources, created once and kept for the session: resources are few and never change. */
const urls = new Map<string, string | null>();
const listeners = new Set<() => void>();

export function subscribeResources(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Undefined or null until the bytes are read; subscribers are told when they arrive. */
export function resourceUrl(id: string): string | null {
  const known = urls.get(id);
  if (known !== undefined) return known;
  urls.set(id, null);
  void loadResource(id).then(
    (resource) => {
      if (!resource) {
        // Not stored yet: allow a later attempt.
        urls.delete(id);
        return;
      }
      urls.set(id, URL.createObjectURL(new Blob([resource.bytes], { type: resource.type })));
      listeners.forEach((listener) => listener());
    },
    () => urls.delete(id),
  );
  return null;
}
