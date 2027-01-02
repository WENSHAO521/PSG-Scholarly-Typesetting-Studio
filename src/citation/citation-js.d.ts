/** The part of citation.js that exchange.ts uses. */
declare module '@citation-js/core' {
  export const plugins: {
    input: { chain: (data: unknown, options: { forceType: string; generateGraph: boolean }) => Record<string, unknown>[] };
    output: { format: (format: string, data: unknown[], options?: Record<string, unknown>) => string };
  };
}
declare module '@citation-js/plugin-bibtex';
declare module '@citation-js/plugin-ris';
