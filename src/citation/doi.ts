import { bareDoi } from '../document/identifiers';
import type { Item } from './model';
import { toItem } from './exchange';

/** DOIs: how they are written, and what the agencies that registered them say about a work. */

/** The first DOI in the wording of an entry. */
export const findDoi = (text: string) => /\b10\.\d{4,9}(?:\.\d+)*\/[^\s"<>，。；]+/.exec(text)?.[0].replace(/[.,;:)\]]+$/, '') ?? null;

/** The two agencies that nearly all scholarly DOIs come from. Both answer without an account and allow requests from a web page. */
export const AGENCIES = [
  { name: 'Crossref', url: (doi: string) => `https://api.crossref.org/works/${encodeURIComponent(doi)}/transform/application/vnd.citationstyles.csl%2Bjson` },
  { name: 'DataCite', url: (doi: string) => `https://api.datacite.org/dois/application/vnd.citationstyles.csl%2Bjson/${encodeURIComponent(doi)}` },
] as const;
export type Lookup = { found: true; agency: string; item: Item } | { found: false; reason: 'unknown' | 'offline' };

/** Asks the agencies for a record. Only the DOI leaves the browser, and only when somebody asked for it. */
export async function lookUp(doi: string, ask: typeof fetch = fetch): Promise<Lookup> {
  let answered = false;
  for (const { name, url } of AGENCIES) {
    try {
      const response = await ask(url(bareDoi(doi)), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15_000) });
      if (!response.ok) {
        answered ||= response.status === 404;
        continue;
      }
      answered = true;
      const made = toItem((await response.json()) as Record<string, unknown>);
      if (made) return { found: true, agency: name, item: made.item };
    } catch {
      // The other agency may still answer.
    }
  }
  return { found: false, reason: answered ? 'unknown' : 'offline' };
}
