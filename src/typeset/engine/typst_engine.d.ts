/* tslint:disable */
/* eslint-disable */

export class Engine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Typesets. On failure the previous document stays available.
     */
    compile(): string;
    dropFile(path: string): void;
    dropFont(name: string): void;
    /**
     * Where every labelled part of the article ended up, which fonts and images were set, and what is missing.
     */
    inspect(): string;
    constructor();
    pageSvg(page: number): string | undefined;
    /**
     * Text of a page with its position, in the order it was set.
     */
    pageText(page: number): string;
    /**
     * The last document as PDF. Fails if a requested standard cannot be met.
     */
    pdf(options: string): Uint8Array;
    /**
     * Adds or replaces a file the template reads. Files ending in `.typ` are source code.
     */
    putFile(path: string, data: Uint8Array | number[]): void;
    /**
     * Adds or replaces a font file (TTF, OTF, TTC). Returns how many fonts it holds; 0 if it cannot be read.
     */
    putFont(name: string, data: Uint8Array | number[]): number;
}

/**
 * What a font file says about itself, one entry per font. `null` if it is not a font this engine can use.
 */
export function describeFonts(data: Uint8Array | number[]): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_engine_free: (a: number, b: number) => void;
    readonly describeFonts: (a: number, b: number) => [number, number];
    readonly engine_compile: (a: number) => [number, number];
    readonly engine_dropFile: (a: number, b: number, c: number) => void;
    readonly engine_dropFont: (a: number, b: number, c: number) => void;
    readonly engine_inspect: (a: number) => [number, number];
    readonly engine_new: () => number;
    readonly engine_pageSvg: (a: number, b: number) => [number, number];
    readonly engine_pageText: (a: number, b: number) => [number, number];
    readonly engine_pdf: (a: number, b: number, c: number) => [number, number, number, number];
    readonly engine_putFile: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly engine_putFont: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
