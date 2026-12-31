import { canDraw, type ResourceType } from '../resources/resource';
import { loadResource } from '../storage/db';

export interface ShownResource {
  /** Null for a type that browsers cannot draw. */
  url: string | null;
  type: ResourceType;
}

/** Object URLs for stored resources, created once and kept for the session: resources never change. */
const known = new Map<string, ShownResource | null>();
const listeners = new Set<() => void>();

export function subscribeResources(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Null until the bytes are read; subscribers are told when they arrive. */
export function resourceShown(id: string): ShownResource | null {
  const shown = known.get(id);
  if (shown !== undefined) return shown;
  known.set(id, null);
  void loadResource(id).then(
    (resource) => {
      if (!resource) {
        // Not stored yet: allow a later attempt.
        known.delete(id);
        return;
      }
      const { type, bytes } = resource;
      known.set(id, { type, url: canDraw(type) ? URL.createObjectURL(new Blob([bytes], { type })) : null });
      listeners.forEach((listener) => listener());
    },
    () => known.delete(id),
  );
  return null;
}

export const resourceUrl = (id: string): string | null => resourceShown(id)?.url ?? null;
