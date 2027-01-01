/**
 * A small XML reader for Office files. The manuscript comes from anywhere, so it accepts only what such files need:
 * no document type, hence no entities to expand or fetch, and limits on depth and size.
 * It runs in a worker, where browsers have no DOMParser.
 */

export interface XmlElement {
  /** Local name with the usual prefix of its namespace, whatever prefix the file chose. */
  name: string;
  attrs: Record<string, string>;
  children: (XmlElement | string)[];
}

export class XmlError extends Error {}

const MAX_DEPTH = 400;
const MAX_ELEMENTS = 5_000_000;

const O2006 = 'http://schemas.openxmlformats.org';
const STRICT = 'http://purl.oclc.org/ooxml';
/** Transitional and Strict Office files use different namespaces for the same elements. */
const PREFIXES: Record<string, string> = {
  [`${O2006}/wordprocessingml/2006/main`]: 'w',
  [`${STRICT}/wordprocessingml/main`]: 'w',
  [`${O2006}/officeDocument/2006/math`]: 'm',
  [`${STRICT}/officeDocument/math`]: 'm',
  [`${O2006}/officeDocument/2006/relationships`]: 'r',
  [`${STRICT}/officeDocument/relationships`]: 'r',
  [`${O2006}/drawingml/2006/main`]: 'a',
  [`${STRICT}/drawingml/main`]: 'a',
  [`${O2006}/drawingml/2006/wordprocessingDrawing`]: 'wp',
  [`${STRICT}/drawingml/wordprocessingDrawing`]: 'wp',
  [`${O2006}/drawingml/2006/picture`]: 'pic',
  [`${STRICT}/drawingml/picture`]: 'pic',
  [`${O2006}/drawingml/2006/chart`]: 'c',
  [`${STRICT}/drawingml/chart`]: 'c',
  [`${O2006}/drawingml/2006/diagram`]: 'dgm',
  [`${STRICT}/drawingml/diagram`]: 'dgm',
  [`${O2006}/markup-compatibility/2006`]: 'mc',
  'http://schemas.microsoft.com/office/word/2010/wordprocessingShape': 'wps',
  'http://schemas.microsoft.com/office/word/2010/wordprocessingGroup': 'wpg',
  'http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas': 'wpc',
  'http://schemas.microsoft.com/office/word/2010/wordml': 'w14',
  'urn:schemas-microsoft-com:vml': 'v',
  'urn:schemas-microsoft-com:office:office': 'o',
  [`${O2006}/package/2006/relationships`]: 'rel',
  [`${O2006}/package/2006/content-types`]: 'ct',
  [`${O2006}/package/2006/metadata/core-properties`]: 'cp',
  'http://purl.org/dc/elements/1.1/': 'dc',
  'http://www.w3.org/XML/1998/namespace': 'xml',
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&([^;&]{0,12});?/g, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      if (Number.isInteger(code) && code > 0 && code <= 0x10ffff) return String.fromCodePoint(code);
    } else if (whole.endsWith(';') && Object.hasOwn(ENTITIES, name)) return ENTITIES[name]!;
    throw new XmlError(`unknown entity ${whole.slice(0, 16)}`);
  });
}

type Scope = Map<string, string>;

export function parseXml(source: string): XmlElement {
  if (/<!(?:DOCTYPE|ENTITY)/i.test(source)) throw new XmlError('document type declarations are not accepted');
  const root: XmlElement = { name: '', attrs: {}, children: [] };
  const stack: { element: XmlElement; raw: string; scope: Scope }[] = [{ element: root, raw: '', scope: new Map([['xml', 'xml']]) }];
  let elements = 0;
  let at = 0;
  const text = (value: string) => {
    if (value && stack.length > 1) stack.at(-1)!.element.children.push(value);
  };
  while (at < source.length) {
    const open = source.indexOf('<', at);
    if (open < 0) {
      if (source.slice(at).trim()) throw new XmlError('text after the end');
      break;
    }
    if (open > at) text(decode(source.slice(at, open).replace(/\r\n?/g, '\n')));
    const skip = (start: string, end: string): boolean => {
      if (!source.startsWith(start, open)) return false;
      const close = source.indexOf(end, open + start.length);
      if (close < 0) throw new XmlError(`unfinished ${start}`);
      if (start === '<![CDATA[') text(source.slice(open + start.length, close));
      at = close + end.length;
      return true;
    };
    if (skip('<?', '?>') || skip('<!--', '-->') || skip('<![CDATA[', ']]>')) continue;
    if (source[open + 1] === '/') {
      const close = source.indexOf('>', open);
      const top = stack.pop();
      if (close < 0 || !stack.length || top!.raw !== source.slice(open + 2, close).trim()) throw new XmlError('mismatched end tag');
      at = close + 1;
      continue;
    }
    TAG.lastIndex = open;
    const tag = TAG.exec(source);
    if (!tag) throw new XmlError('malformed tag');
    const [whole, raw = '', attributes = '', selfClosing] = tag;
    if ((elements += 1) > MAX_ELEMENTS || stack.length > MAX_DEPTH) throw new XmlError('too large or too deeply nested');
    const { element: parent, scope: outer } = stack.at(-1)!;
    let scope = outer;
    const attrs: Record<string, string> = {};
    const found: [string, string][] = [];
    for (const [, name = '', double, single] of attributes.matchAll(ATTRIBUTE)) {
      const value = decode(double ?? single ?? '');
      if (name === 'xmlns' || name.startsWith('xmlns:')) {
        if (scope === outer) scope = new Map(outer);
        scope.set(name === 'xmlns' ? '' : name.slice(6), PREFIXES[value] ?? '?');
      } else found.push([name, value]);
    }
    for (const [name, value] of found) attrs[name.includes(':') ? qualify(name, scope) : name] = value;
    const element: XmlElement = { name: qualify(raw, scope), attrs, children: [] };
    parent.children.push(element);
    if (!selfClosing) stack.push({ element, raw, scope });
    at = open + whole.length;
  }
  const [first] = root.children;
  if (stack.length > 1 || !first || typeof first === 'string') throw new XmlError('incomplete document');
  return first;
}

const TAG = /<([^\s<>/=]+)((?:\s+[^\s<>/=]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/\s*)?>/y;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function qualify(name: string, scope: Scope): string {
  const colon = name.indexOf(':');
  const prefix = scope.get(colon < 0 ? '' : name.slice(0, colon));
  const local = colon < 0 ? name : name.slice(colon + 1);
  return prefix ? `${prefix}:${local}` : local;
}

export const isElement = (node: XmlElement | string): node is XmlElement => typeof node !== 'string';
export const elementsOf = (element: XmlElement | undefined): XmlElement[] => element?.children.filter(isElement) ?? [];
export const child = (element: XmlElement | undefined, name: string): XmlElement | undefined => element?.children.find((c): c is XmlElement => isElement(c) && c.name === name);
export const childrenNamed = (element: XmlElement | undefined, name: string): XmlElement[] => elementsOf(element).filter((c) => c.name === name);
/** Follows a path of child names. */
export const down = (element: XmlElement | undefined, ...path: string[]) => path.reduce(child, element);

export function* descendants(element: XmlElement | undefined, name?: string): Generator<XmlElement> {
  for (const node of elementsOf(element)) {
    if (!name || node.name === name) yield node;
    yield* descendants(node, name);
  }
}
export const has = (element: XmlElement | undefined, ...names: string[]) => names.some((name) => !descendants(element, name).next().done);
export const textOf = (element: XmlElement | undefined): string => element?.children.map((c) => (isElement(c) ? textOf(c) : c)).join('') ?? '';

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Writes an element with the usual prefixes, for keeping a formula as Word stored it. */
export function serialize(element: XmlElement): string {
  const attrs = Object.entries(element.attrs).map(([name, value]) => ` ${name}="${escape(value)}"`).join('');
  const inner = element.children.map((c) => (isElement(c) ? serialize(c) : escape(c))).join('');
  return inner ? `<${element.name}${attrs}>${inner}</${element.name}>` : `<${element.name}${attrs}/>`;
}
