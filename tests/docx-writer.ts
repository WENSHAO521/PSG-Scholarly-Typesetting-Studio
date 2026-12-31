import { strToU8, zipSync, zlibSync } from 'fflate';

/** Writes Word files for tests, element by element, so a test can say exactly what a manuscript holds. */

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

interface Look {
  b?: boolean;
  i?: boolean;
  sup?: boolean;
  sub?: boolean;
  size?: number;
  /** Raw run properties. */
  raw?: string;
}
/** A run. A line feed becomes a break, a tab a tab. */
export const t = (text: string, look: Look = {}) => {
  const properties = `${look.b ? '<w:b/>' : ''}${look.i ? '<w:i/>' : ''}${look.size ? `<w:sz w:val="${look.size * 2}"/>` : ''}${look.sup ? '<w:vertAlign w:val="superscript"/>' : ''}${look.sub ? '<w:vertAlign w:val="subscript"/>' : ''}${look.raw ?? ''}`;
  const body = text
    .split(/([\n\t])/)
    .map((part) => (part === '\n' ? '<w:br/>' : part === '\t' ? '<w:tab/>' : part && `<w:t xml:space="preserve">${escape(part)}</w:t>`))
    .join('');
  return `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}${body}</w:r>`;
};
type Content = string | string[];
/** Plain strings are text; anything that starts with `<` is already XML. */
const runs = (content: Content, look: Look = {}) => (Array.isArray(content) ? content : [content]).map((c) => (c.startsWith('<') ? c : t(c, look))).join('');

interface Paragraph extends Look {
  style?: string;
  align?: 'left' | 'center' | 'right' | 'both';
  /** List: numbering id and level from 0. */
  list?: [number, number];
  outline?: number;
  /** Raw paragraph properties. */
  properties?: string;
}
export function p(content: Content = '', options: Paragraph = {}): string {
  const { style, align, list, outline, properties: raw = '', ...look } = options;
  const properties = `${style ? `<w:pStyle w:val="${style}"/>` : ''}${list ? `<w:numPr><w:ilvl w:val="${list[1]}"/><w:numId w:val="${list[0]}"/></w:numPr>` : ''}${align ? `<w:jc w:val="${align}"/>` : ''}${outline !== undefined ? `<w:outlineLvl w:val="${outline}"/>` : ''}${raw}`;
  return `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${content.length ? runs(content, look) : ''}</w:p>`;
}

/** A field in the long form Word itself writes. */
export const field = (instruction: string, result: string, look: Look = {}) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${escape(instruction)} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${t(result, look)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
export const bookmark = (name: string, content: Content, id = 1) => `<w:bookmarkStart w:id="${id}" w:name="${name}"/>${runs(content)}<w:bookmarkEnd w:id="${id}"/>`;
export const link = (relation: string, content: Content) => `<w:hyperlink r:id="${relation}">${runs(content)}</w:hyperlink>`;
export const note = (kind: 'footnote' | 'endnote', id: number) => `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${kind}Reference w:id="${id}"/></w:r>`;

/** Cells are text, runs or whole paragraphs; `span` and `merge` as in Word. */
export type WordCell = Content | { content: Content; span?: number; merge?: 'restart' | 'continue'; align?: 'center' | 'right' };
export function table(rows: WordCell[][], options: { header?: number; widths?: number[] } = {}): string {
  const count = Math.max(...rows.map((row) => row.reduce((n, c) => n + (typeof c === 'object' && 'content' in c ? (c.span ?? 1) : 1), 0)));
  const widths = options.widths ?? Array<number>(count).fill(Math.round(9000 / count));
  const body = rows.map((row, y) => {
    const cells = row.map((cell) => {
      const { content, span, merge, align } = typeof cell === 'object' && 'content' in cell ? cell : { content: cell, span: undefined, merge: undefined, align: undefined };
      const inner = (typeof content === 'string' && /^<w:(?:p|tbl)[ >]/.test(content)) || (Array.isArray(content) && /^<w:(?:p|tbl)[ >]/.test(content[0] ?? '')) ? [content].flat().join('') + (/<\/w:tbl>$/.test([content].flat().join('')) ? p() : '') : p(content, { align });
      return `<w:tc><w:tcPr>${span ? `<w:gridSpan w:val="${span}"/>` : ''}${merge ? `<w:vMerge${merge === 'restart' ? ' w:val="restart"' : ''}/>` : ''}</w:tcPr>${inner}</w:tc>`;
    });
    return `<w:tr>${y < (options.header ?? 0) ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.join('')}</w:tr>`;
  });
  return `<w:tbl><w:tblPr/><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${body.join('')}</w:tbl>`;
}

/** A picture in the line, sized in CSS pixels. */
export const picture = (relation: string, width: number, height: number, alt = '') =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${width * 9525}" cy="${height * 9525}"/><wp:docPr id="1" name="Picture" descr="${escape(alt)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${relation}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
export const chart = '<w:r><w:drawing><wp:inline><wp:extent cx="3000000" cy="2000000"/><wp:docPr id="9" name="Chart 1"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rIdChart"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';

export const m = (text: string) => `<m:r><m:t xml:space="preserve">${escape(text)}</m:t></m:r>`;
export const frac = (above: string, below: string) => `<m:f><m:num>${above}</m:num><m:den>${below}</m:den></m:f>`;
export const power = (base: string, up: string) => `<m:sSup><m:e>${base}</m:e><m:sup>${up}</m:sup></m:sSup>`;
export const index = (base: string, down: string) => `<m:sSub><m:e>${base}</m:e><m:sub>${down}</m:sub></m:sSub>`;
export const math = (content: string) => `<m:oMath>${content}</m:oMath>`;
export const display = (content: string) => `<w:p><m:oMathPara><m:oMath>${content}</m:oMath></m:oMathPara></w:p>`;

const NAMESPACES = [
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"',
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"',
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"',
  'xmlns:v="urn:schemas-microsoft-com:vml"',
].join(' ');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const style = (id: string, name: string, run = '', paragraph = '', extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"${extra}><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/>'}<w:pPr>${paragraph}</w:pPr><w:rPr>${run}</w:rPr></w:style>`;
export const STYLES = `${HEAD}<w:styles ${NAMESPACES}><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>${[
  style('Normal', 'Normal', '', '', ' w:default="1"'),
  style('Title', 'Title', '<w:b/><w:sz w:val="36"/>', '<w:jc w:val="center"/>'),
  style('Subtitle', 'Subtitle', '<w:sz w:val="26"/>', '<w:jc w:val="center"/>'),
  ...[1, 2, 3].map((n) => style(`Heading${n}`, `heading ${n}`, `<w:b/><w:sz w:val="${34 - n * 4}"/>`, `<w:outlineLvl w:val="${n - 1}"/>`)),
  style('Caption', 'caption', '<w:sz w:val="18"/>'),
  style('Quote', 'Quote', '<w:i/>'),
].join('')}</w:styles>`;

/** 1: decimal in three levels; 2: bullets; 3: `[1]`, for reference lists; 4: legal numbers for headings. */
const NUMBERING = `${HEAD}<w:numbering ${NAMESPACES}>${[
  [['decimal', '%1.'], ['lowerLetter', '%2)'], ['lowerRoman', '%3.']],
  [['bullet', '\u2022'], ['bullet', '\u25e6']],
  [['decimal', '[%1]']],
  [['decimal', '%1'], ['decimal', '%1.%2'], ['decimal', '%1.%2.%3']],
]
  .map((levels, n) => `<w:abstractNum w:abstractNumId="${n + 1}">${levels.map(([format, text], l) => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/></w:lvl>`).join('')}</w:abstractNum>`)
  .join('')}${[1, 2, 3, 4].map((n) => `<w:num w:numId="${n}"><w:abstractNumId w:val="${n}"/></w:num>`).join('')}</w:numbering>`;

export interface WordFile {
  body: string[];
  columns?: number;
  footnotes?: Content[];
  endnotes?: Content[];
  comments?: Content[];
  header?: Content;
  images?: Record<string, Uint8Array>;
  /** Addresses outside the file by relationship id; `image:` in front makes it a picture. */
  links?: Record<string, string>;
  /** Extra or replaced parts. */
  parts?: Record<string, string | Uint8Array>;
}

export function writeDocx({ body, columns, footnotes, endnotes, comments, header, images = {}, links = {}, parts = {} }: WordFile): Uint8Array<ArrayBuffer> {
  const relations: string[] = [];
  const relate = (id: string, type: string, target: string, external = false) => relations.push(`<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${escape(target)}"${external ? ' TargetMode="External"' : ''}/>`);
  relate('rIdStyles', 'styles', 'styles.xml');
  relate('rIdNumbering', 'numbering', 'numbering.xml');
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/word/endnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.endnotes+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/styles.xml': STYLES,
    'word/numbering.xml': NUMBERING,
  };
  const notes = (kind: 'footnote' | 'endnote', all: Content[]) => {
    relate(`rId${kind}s`, `${kind}s`, `${kind}s.xml`);
    files[`word/${kind}s.xml`] = `${HEAD}<w:${kind}s ${NAMESPACES}><w:${kind} w:type="separator" w:id="0"><w:p><w:r><w:separator/></w:r></w:p></w:${kind}>${all.map((c, i) => `<w:${kind} w:id="${i + 1}">${p([`<w:r><w:${kind}Ref/></w:r>`, ' ', ...[c].flat()])}</w:${kind}>`).join('')}</w:${kind}s>`;
  };
  if (footnotes) notes('footnote', footnotes);
  if (endnotes) notes('endnote', endnotes);
  if (comments) {
    relate('rIdComments', 'comments', 'comments.xml');
    files['word/comments.xml'] = `${HEAD}<w:comments ${NAMESPACES}>${comments.map((c, i) => `<w:comment w:id="${i}">${p(c)}</w:comment>`).join('')}</w:comments>`;
  }
  if (header) {
    relate('rIdHeader', 'header', 'header1.xml');
    files['word/header1.xml'] = `${HEAD}<w:hdr ${NAMESPACES}>${p(header)}</w:hdr>`;
  }
  for (const [id, bytes] of Object.entries(images)) {
    relate(id, 'image', `media/${id}.png`);
    files[`word/media/${id}.png`] = bytes;
  }
  for (const [id, address] of Object.entries(links)) relate(id, address.startsWith('image:') ? 'image' : 'hyperlink', address.replace(/^image:/, ''), true);
  files['word/document.xml'] = `${HEAD}<w:document ${NAMESPACES}><w:body>${body.join('')}<w:sectPr>${header ? '<w:headerReference w:type="default" r:id="rIdHeader"/>' : ''}<w:cols w:num="${columns ?? 1}"/></w:sectPr></w:body></w:document>`;
  files['word/_rels/document.xml.rels'] = `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relations.join('')}</Relationships>`;
  Object.assign(files, parts);
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, typeof data === 'string' ? strToU8(data) : data])));
}

/** A real picture: bars of one colour on white. */
export function png(width: number, height: number, [red, green, blue]: [number, number, number] = [0x80, 0x30, 0x00]): Uint8Array<ArrayBuffer> {
  const rows = new Uint8Array(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bar = Math.floor((x / width) * 8);
      const filled = bar % 2 === 0 && y > height * (0.15 + ((bar * 37) % 60) / 100);
      rows.set(filled ? [red, green, blue] : [255, 255, 255], y * (1 + width * 3) + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(strToU8(type), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const head = new Uint8Array(13);
  new DataView(head.buffer).setUint32(0, width);
  new DataView(head.buffer).setUint32(4, height);
  head.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlibSync(rows)), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
function crc(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return (value ^ 0xffffffff) >>> 0;
}
