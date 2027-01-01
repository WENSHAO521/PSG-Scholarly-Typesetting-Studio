import { strFromU8 } from 'fflate';
import { unzip, ZipLimitError } from '../files/zip';
import { MAX_DOCX_BYTES, MAX_IMAGE_BYTES } from '../resources/resource';
import { ManuscriptError } from './manuscript';
import { childrenNamed, parseXml, XmlError, type XmlElement } from './xml';

/** The parts of a Word file (Open Packaging Conventions). Nothing outside the file is ever opened. */

const MB = 1024 * 1024;
const LIMITS = {
  entries: 10_000,
  total: 512 * MB,
  /** Text parts are generous; media are capped like any other image. Fonts, macros and embedded files are not unpacked. */
  entry: (name: string) => (/\.(?:xml|rels)$/i.test(name) || name === '[Content_Types].xml' ? 96 * MB : /\/media\//i.test(`/${name}`) ? 2 * MAX_IMAGE_BYTES : 0),
};

export interface Relationship {
  type: string;
  /** Name of the part, or the address itself when it lies outside the file. */
  target: string;
  external: boolean;
}

export class DocxPackage {
  private readonly parts: Map<string, Uint8Array<ArrayBuffer>>;
  private readonly types: XmlElement | null;

  constructor(bytes: Uint8Array) {
    if (bytes.byteLength > MAX_DOCX_BYTES) throw new ManuscriptError('too-large', `${bytes.byteLength} bytes`);
    // The container of old .doc files, which password-protected .docx files use as well.
    if ([0xd0, 0xcf, 0x11, 0xe0].every((b, i) => bytes[i] === b)) throw new ManuscriptError('old-word', 'compound file');
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ManuscriptError('not-docx', 'not a ZIP container');
    let files: Record<string, Uint8Array<ArrayBuffer>>;
    try {
      files = unzip(bytes, LIMITS);
    } catch (error) {
      if (error instanceof ZipLimitError) throw new ManuscriptError('too-large', error.message);
      throw new ManuscriptError('damaged', String(error));
    }
    this.parts = new Map(Object.entries(files).map(([name, data]) => [name.replace(/^\//, '').toLowerCase(), data]));
    this.types = this.xml('[Content_Types].xml');
  }

  bytes(name: string): Uint8Array<ArrayBuffer> | undefined {
    return this.parts.get(name.toLowerCase());
  }

  xml(name: string): XmlElement | null {
    const bytes = this.bytes(name);
    if (!bytes) return null;
    try {
      return parseXml(text(bytes));
    } catch (error) {
      if (error instanceof XmlError) throw new ManuscriptError(/document type/.test(error.message) ? 'unsafe' : 'damaged', `${name}: ${error.message}`);
      throw error;
    }
  }

  /** What a part refers to, by relationship id. */
  relationships(part: string): Map<string, Relationship> {
    const slash = part.lastIndexOf('/');
    const folder = part.slice(0, slash + 1);
    const root = this.xml(`${folder}_rels/${part.slice(slash + 1)}.rels`);
    return new Map(
      childrenNamed(root ?? undefined, 'rel:Relationship').map(({ attrs }) => {
        const external = attrs.TargetMode === 'External';
        const target = attrs.Target ?? '';
        return [attrs.Id ?? '', { type: (attrs.Type ?? '').split('/').at(-1)!, target: external ? target : resolve(folder, target), external }];
      }),
    );
  }

  hasMacros(): boolean {
    return childrenNamed(this.types ?? undefined, 'ct:Override').some((o) => /macroEnabled/i.test(o.attrs.ContentType ?? ''));
  }
}

/** Office writes UTF-8; UTF-16 is allowed and other programs use it. */
function text(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return strFromU8(bytes).replace(/^\ufeff/, '');
}

function resolve(folder: string, target: string): string {
  const path = target.startsWith('/') ? [] : folder.split('/').filter(Boolean);
  for (const step of target.split('/')) {
    if (step === '..') path.pop();
    else if (step && step !== '.') path.push(step);
  }
  return path.join('/');
}
