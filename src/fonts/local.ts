import { create } from 'zustand';
import { sha256 } from '../resources/resource';
import { deleteFont, listFonts, saveFont, type StoredFont } from '../storage/db';
import type { FontFace } from '../typeset/protocol';
import { ask } from '../typeset/typesetter';
import { FILES, FONTS, SCRIPTS, SLICES, type LocalFont } from './catalog';
import { covers } from './ranges';

/** Fonts the user added to this browser. */

export const MAX_FONT_BYTES = 64 * 1024 * 1024;

/** What the owner of a font allows, from the OS/2 table (https://learn.microsoft.com/typography/opentype/spec/os2#fstype). */
export type Embedding = 'installable' | 'editable' | 'preview' | 'restricted' | 'no-subsetting' | 'bitmap-only' | 'unknown';
export function embeddingOf({ embedding }: Pick<FontFace, 'embedding'>): Embedding {
  if (embedding === null) return 'unknown';
  // Every PDF this app writes holds subsets with outlines, so these two conditions rule embedding out.
  if (embedding & 0x0100) return 'no-subsetting';
  if (embedding & 0x0200) return 'bitmap-only';
  if (embedding & 0x0008) return 'editable';
  if (embedding & 0x0004) return 'preview';
  return embedding & 0x0002 ? 'restricted' : 'installable';
}
export const mayEmbed = (kind: Embedding) => kind !== 'restricted' && kind !== 'no-subsetting' && kind !== 'bitmap-only';

interface FontState {
  fonts: StoredFont[];
  /** By family name. */
  families: ReadonlyMap<string, LocalFont & { files: StoredFont[]; faces: FontFace[] }>;
  ready: boolean;
}

const SANS = /sans|gothic|hei|grotes|dotum|gulim|arial|helvet|verdana|黑|고딕|돋움/i;
function byFamily(fonts: readonly StoredFont[]): FontState['families'] {
  const families = new Map<string, LocalFont & { files: StoredFont[]; faces: FontFace[] }>();
  for (const font of fonts) {
    for (const face of font.faces) {
      let family = families.get(face.family);
      if (!family) families.set(face.family, (family = { family: face.family, sans: SANS.test(face.family), eastAsian: false, files: [], faces: [] }));
      family.eastAsian ||= covers(face.coverage, 0x4e00) || covers(face.coverage, 0xac00);
      if (!family.files.includes(font)) family.files.push(font);
      family.faces.push(face);
    }
  }
  return families;
}

export const useFonts = create<FontState>(() => ({ fonts: [], families: new Map(), ready: false }));
const show = (fonts: StoredFont[]) => useFonts.setState({ fonts, families: byFamily(fonts), ready: true });

let loading: Promise<void> | null = null;
/** Reads the fonts once; the first pages wait for it. */
export const loadLocalFonts = (): Promise<void> =>
  (loading ??= listFonts().then(show, (error: unknown) => {
    console.warn('Added fonts could not be read', error);
    show([]);
  }));

const BUNDLED = new Set([...Object.values(FONTS).map((f) => f.family), ...Object.keys(FILES), ...Object.keys(SLICES), ...SCRIPTS.map((s) => s.family)]);

export type FontProblem = 'not-font' | 'too-large' | 'bundled';
export async function addFont(file: File): Promise<{ families: string[] } | { problem: FontProblem }> {
  if (file.size > MAX_FONT_BYTES) return { problem: 'too-large' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const faces = await ask<FontFace[] | null>({ type: 'fonts', data: bytes }).catch(() => null);
  if (!faces?.length || faces.some((f) => !f.family)) return { problem: 'not-font' };
  if (faces.some((f) => BUNDLED.has(f.family))) return { problem: 'bundled' };
  const font: StoredFont = { id: await sha256(bytes), fileName: file.name, bytes, faces };
  await saveFont(font);
  show([...useFonts.getState().fonts.filter((f) => f.id !== font.id), font]);
  return { families: [...new Set(faces.map((f) => f.family))] };
}

export async function removeFamily(name: string): Promise<void> {
  const { fonts, families } = useFonts.getState();
  const files = families.get(name)?.files ?? [];
  await Promise.all(files.map((f) => deleteFont(f.id)));
  show(fonts.filter((f) => !files.includes(f)));
}
