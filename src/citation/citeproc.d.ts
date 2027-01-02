/** The part of citeproc-js that engine.ts uses. */
declare module 'citeproc' {
  interface CitationItem {
    id: string;
    locator?: string;
    label?: string;
    prefix?: string;
    suffix?: string;
    'suppress-author'?: boolean;
  }
  interface ProcessorCitation {
    citationID: string;
    citationItems: CitationItem[];
    properties: { noteIndex: number; mode?: 'composite' };
  }
  class Engine {
    constructor(sys: { retrieveLocale: (language: string) => string; retrieveItem: (id: string) => unknown }, style: string, language: string, force?: boolean);
    setOutputFormat(format: 'html' | 'text'): void;
    updateItems(ids: string[]): void;
    rebuildProcessorState(citations: ProcessorCitation[], mode: 'html' | 'text', uncited: string[]): [id: string, note: number, text: string][];
    makeBibliography(): [{ entry_ids: string[][]; hangingindent?: boolean | number; 'second-field-align'?: false | string }, string[]] | false;
    opt: { development_extensions: Record<string, boolean>; xclass: 'note' | 'in-text' };
    registry: { registry: Record<string, { seq: number }> };
  }
  const CSL: { Engine: typeof Engine };
  export default CSL;
}
