import { SAFE_LINK, type Mark } from '../document/model';
import { canDraw, imageSize, MAX_IMAGE_BYTES, resourceFrom, type Resource } from '../resources/resource';
import { ManuscriptError, type Manuscript, type Place, type SourceBlock, type SourceCell, type SourceInline, type SourceNote, type SourcePicture, type SourceTable, type WarningCode } from './manuscript';
import { ommlToTex } from './omml';
import { DocxPackage, type Relationship } from './package';
import { Numbering, readParagraphLook, readRunLook, Styles, type RunLook, type Style } from './styles';
import { fromSymbolFont, fromWingdings } from './symbol-font';
import { child, childrenNamed, descendants, down, elementsOf, has, isElement, serialize, textOf, type XmlElement } from './xml';

/**
 * Reads the structure of a Word file (WordprocessingML, ECMA-376) directly, without a detour through HTML.
 * Everything with text ends up in a block or a note. What cannot be represented is counted as a warning.
 */
export async function readDocx(bytes: Uint8Array): Promise<{ manuscript: Manuscript; images: Resource[] }> {
  const file = new DocxPackage(bytes);
  const main = [...file.relationships('').values()].find((r) => r.type === 'officeDocument' && !r.external)?.target ?? 'word/document.xml';
  const document = file.xml(main);
  if (document?.name !== 'w:document') throw new ManuscriptError('not-docx', 'no Word document inside');
  const reader = new Reader(file, main);
  const manuscript = reader.read(document);
  const images = await reader.images(manuscript);
  return { manuscript, images };
}

const EMU_PER_PX = 9525;
const TWIPS_PER_PX = 15;

interface Field {
  instruction: string;
  /** Between `separate` and `end`: the text on show. */
  result: boolean;
  citation?: number;
}

/** What surrounds a run and applies to it. */
interface Surroundings {
  href?: string;
  bookmark?: string;
}

class Reader {
  private readonly styles: Styles;
  private readonly numbering: Numbering;
  private relationships: Map<string, Relationship>;
  private readonly warnings = new Map<WarningCode, { count: number; details: Set<string> }>();
  private readonly pictures: (SourcePicture & { part: string | null })[] = [];
  private readonly notes: SourceNote[] = [];
  private readonly noteIds = new Map<string, string>();
  private readonly noteParts: Record<SourceNote['kind'], Map<string, XmlElement>>;
  private columns = 1;
  private citations = 0;
  private fields: Field[] = [];
  /** Blocks found inside a paragraph, such as text boxes; they follow it. */
  private pending: SourceBlock[] = [];

  constructor(
    private readonly file: DocxPackage,
    main: string,
  ) {
    this.relationships = file.relationships(main);
    const part = (type: string) => {
      const target = [...this.relationships.values()].find((r) => r.type === type && !r.external)?.target;
      return target ? file.xml(target) : null;
    };
    this.styles = new Styles(part('styles'));
    this.numbering = new Numbering(part('numbering'));
    const byId = (root: XmlElement | null, name: string) => new Map(childrenNamed(root ?? undefined, name).map((n) => [n.attrs['w:id'] ?? '', n]));
    this.noteParts = { footnote: byId(part('footnotes'), 'w:footnote'), endnote: byId(part('endnotes'), 'w:endnote') };
    if (file.hasMacros()) this.warn('macros');
  }

  private warn(code: WarningCode, detail = '', count = 1) {
    const entry = this.warnings.get(code) ?? { count: 0, details: new Set<string>() };
    this.warnings.set(code, entry);
    entry.count += count;
    if (detail && entry.details.size < 12) entry.details.add(detail.slice(0, 120));
  }

  read(document: XmlElement): Manuscript {
    const blocks = this.blocks(child(document, 'w:body'), 'body');
    blocks.push(...this.aside());
    if (this.numbering.unusual) this.warn('list-format', '', this.numbering.unusual);
    const core = [...this.file.relationships('').values()].find((r) => r.type === 'core-properties' && !r.external);
    const properties = (core && this.file.xml(core.target)) ?? undefined;
    return {
      blocks,
      notes: this.notes,
      pictures: this.pictures,
      warnings: [...this.warnings].map(([code, { count, details }]) => ({ code, count, detail: [...details].join(' · ') })),
      columns: this.columns,
      properties: { title: textOf(child(properties, 'dc:title')).trim(), creator: textOf(child(properties, 'dc:creator')).trim() },
    };
  }

  /** Headers, footers and comments: not part of the article, but nothing a reader of the manuscript would miss may vanish. */
  private aside(): SourceBlock[] {
    const own = this.relationships;
    const out: SourceBlock[] = [];
    const seen = new Set<string>();
    for (const [type, place] of [['header', 'header'], ['footer', 'footer'], ['comments', 'comment']] as const) {
      for (const { target, external } of [...own.values()].filter((r) => r.type === type)) {
        const root = external ? null : this.file.xml(target);
        if (!root) continue;
        this.relationships = this.file.relationships(target);
        const containers = place === 'comment' ? childrenNamed(root, 'w:comment') : [root];
        for (const container of containers) {
          const found = this.blocks(container, place).filter((b) => b.table || b.content.some((r) => ('text' in r ? /[^\s\d]/.test(r.text) : true)));
          const text = JSON.stringify(found.map((b) => [b.content.map((r) => ('text' in r ? r.text : r)), b.table]));
          if (!found.length || seen.has(text)) continue;
          seen.add(text);
          out.push(...found);
          this.warn(place === 'comment' ? 'comments' : 'headers-footers');
        }
      }
    }
    this.relationships = own;
    return out;
  }

  // -------------------------------------------------------------- blocks

  private blocks(container: XmlElement | undefined, place: Place): SourceBlock[] {
    const out: SourceBlock[] = [];
    for (const element of elementsOf(container)) {
      switch (element.name) {
        case 'w:p':
          out.push(this.paragraph(element, place), ...this.takePending());
          break;
        case 'w:tbl':
          out.push(this.table(element, place), ...this.takePending());
          break;
        case 'w:sdt': {
          const gallery = down(element, 'w:sdtPr', 'w:docPartObj', 'w:docPartGallery')?.attrs['w:val'] ?? '';
          out.push(...this.blocks(child(element, 'w:sdtContent'), /table of contents/i.test(gallery) ? 'contents' : place));
          break;
        }
        case 'w:ins':
        case 'w:moveTo':
          this.warn('tracked-insertions');
          out.push(...this.blocks(element, place));
          break;
        case 'w:del':
        case 'w:moveFrom':
          this.warn('tracked-deletions', deletedText(element));
          break;
        case 'w:customXml':
        case 'w:smartTag':
          out.push(...this.blocks(element, place));
          break;
        case 'mc:AlternateContent':
          out.push(...this.blocks(this.alternative(element), place));
          break;
        case 'm:oMathPara':
        case 'm:oMath': {
          const block = this.emptyBlock(place);
          this.formula(element, block.content, true);
          out.push(block);
          break;
        }
        case 'w:sectPr':
          this.section(element);
          break;
        case 'w:altChunk':
          this.warn('embedded-document');
          break;
        default:
          if (textOf(element).trim() && !/^w:(?:tblPr|tblGrid|trPr|tcPr)$/.test(element.name)) this.warn('unknown-element', element.name);
      }
    }
    return out;
  }

  private takePending() {
    const { pending } = this;
    this.pending = [];
    return pending;
  }

  private emptyBlock(place: Place): SourceBlock {
    return { place, content: [], style: '', heading: null, list: null, align: 'left', size: 0, bold: false, bookmarks: [] };
  }

  private section(sectPr: XmlElement) {
    const columns = Number(child(sectPr, 'w:cols')?.attrs['w:num'] ?? 1);
    if (columns > this.columns) this.columns = columns;
  }

  private paragraph(element: XmlElement, place: Place): SourceBlock {
    const pPr = child(element, 'w:pPr');
    const styleId = child(pPr, 'w:pStyle')?.attrs['w:val'] ?? this.styles.defaultParagraph;
    const style = this.styles.get(styleId);
    const look = { ...style.paragraph, ...readParagraphLook(pPr) };
    const sectPr = child(pPr, 'w:sectPr');
    if (sectPr) this.section(sectPr);

    // Numbers count even for empty paragraphs, as in Word.
    const numId = look.numId && look.numId !== '0' ? look.numId : null;
    const list = numId ? this.numbering.next(numId, look.level ?? this.numbering.levelOf(numId, styleId)) : null;

    const block: SourceBlock = { ...this.emptyBlock(place), style: style.name, list };
    const extent = { size: 0, bold: true, any: false };
    this.inlines(element, block, style, {}, extent);
    tidy(block.content);
    block.bold = extent.any && extent.bold;
    block.size = extent.size || (style.run.size ?? 0);
    block.align = ({ center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' } as const)[look.align ?? ''] ?? 'left';
    const named = /^heading (\d)$/i.exec(style.name);
    block.heading = named ? Number(named[1]) : look.outline !== undefined && look.outline < 9 ? look.outline + 1 : null;
    if (/^toc (?:\d|heading)$/i.test(style.name)) block.place = 'contents';
    return block;
  }

  // ------------------------------------------------------------- inlines

  private inlines(parent: XmlElement, block: SourceBlock, style: Style, around: Surroundings, extent: { size: number; bold: boolean; any: boolean }) {
    for (const element of elementsOf(parent)) {
      const go = (inner: Surroundings = around) => this.inlines(element, block, style, inner, extent);
      switch (element.name) {
        case 'w:r':
          this.run(element, block, style, around, extent);
          break;
        case 'w:hyperlink': {
          const target = this.relationships.get(element.attrs['r:id'] ?? '');
          if (target?.external) go({ ...around, href: this.link(target.target) });
          else go({ ...around, bookmark: element.attrs['w:anchor'] ?? around.bookmark });
          break;
        }
        case 'w:fldSimple': {
          this.fields.push({ instruction: element.attrs['w:instr'] ?? '', result: true });
          go();
          this.fields.pop();
          break;
        }
        case 'w:ins':
        case 'w:moveTo':
          this.warn('tracked-insertions');
          go();
          break;
        case 'w:del':
        case 'w:moveFrom':
          this.warn('tracked-deletions', deletedText(element));
          break;
        case 'm:oMath':
        case 'm:oMathPara':
          this.formula(element, block.content, element.name === 'm:oMathPara');
          break;
        case 'w:bookmarkStart':
          if (element.attrs['w:name']) block.bookmarks.push(element.attrs['w:name']);
          break;
        case 'mc:AlternateContent': {
          const chosen = this.alternative(element);
          if (chosen) this.inlines(chosen, block, style, around, extent);
          break;
        }
        case 'w:sdt': {
          const content = child(element, 'w:sdtContent');
          const isCitation = has(child(element, 'w:sdtPr'), 'w:citation');
          if (isCitation) this.fields.push({ instruction: 'CITATION', result: true, citation: (this.citations += 1) });
          if (content) this.inlines(content, block, style, around, extent);
          if (isCitation) this.fields.pop();
          break;
        }
        case 'w:pPr':
        case 'w:sdtPr':
          break;
        default:
          // Smart tags, text direction and the like only wrap runs.
          go();
      }
    }
  }

  private link(target: string): string | undefined {
    const address = target.trim().replaceAll(' ', '%20');
    if (SAFE_LINK.test(address)) return address;
    this.warn('link-dropped', address);
    return undefined;
  }

  private get field(): Field | undefined {
    return this.fields.at(-1);
  }

  /** What the enclosing fields say about their result. */
  private fieldEffect(): Surroundings & { citation?: number } {
    const effect: Surroundings & { citation?: number } = {};
    for (const field of this.fields) {
      if (!field.result) continue;
      const code = field.instruction.trim();
      const [, kind = '', rest = ''] = /^(\S+)\s*([\s\S]*)$/.exec(code) ?? [];
      const argument = /^"([^"]*)"|^([^\s\\]+)/.exec(rest);
      const target = argument?.[1] ?? argument?.[2] ?? '';
      if (/^(?:REF|PAGEREF|NOTEREF)$/i.test(kind)) effect.bookmark = target;
      else if (/^HYPERLINK$/i.test(kind)) {
        const anchor = /\\l\s+"([^"]*)"/.exec(rest)?.[1];
        if (anchor && !argument?.[1]) effect.bookmark = anchor;
        else if (target && !target.startsWith('\\')) effect.href = this.link(target);
      } else if (/^CITATION$/i.test(kind) || (/^ADDIN$/i.test(kind) && /^"?\s*(?:ZOTERO_ITEM|EN\.CITE|CSL_CITATION|Mendeley Citation|EndNote)/i.test(rest))) effect.citation = field.citation ??= this.citations += 1;
    }
    return effect;
  }

  private run(run: XmlElement, block: SourceBlock, style: Style, around: Surroundings, extent: { size: number; bold: boolean; any: boolean }) {
    const rPr = child(run, 'w:rPr');
    const { name: characterStyle, ...character } = this.styles.character(child(rPr, 'w:rStyle')?.attrs['w:val']);
    const look: RunLook = { ...style.run, ...character, ...readRunLook(rPr) };
    const add = (text: string) => {
      if (!text) return;
      if (look.hidden) {
        this.warn('hidden-text', text);
        return;
      }
      if (this.fields.some((f) => !f.result)) return;
      if (look.smallCaps && !style.run.smallCaps) this.warn('small-caps', text);
      const effect = { ...around, ...defined(this.fieldEffect()) };
      const marks = marksOf(look, style.run, Boolean(effect.href ?? effect.bookmark) || /^(?:hyperlink|followedhyperlink)$/i.test(characterStyle ?? ''));
      push(block.content, { text, ...(marks.length && { marks }), ...defined({ href: effect.href, bookmark: effect.bookmark, citation: effect.citation }) });
      if (text.trim()) {
        extent.any = true;
        extent.bold &&= look.bold === true;
        extent.size = Math.max(extent.size, look.size ?? 0);
      }
    };

    for (const element of elementsOf(run)) {
      switch (element.name) {
        case 'w:t':
          add(this.characters(textOf(element), look.font));
          break;
        case 'w:tab':
        case 'w:ptab':
          add('\t');
          break;
        case 'w:br':
          if (!['page', 'column'].includes(element.attrs['w:type'] ?? '')) add('\n');
          break;
        case 'w:cr':
          add('\n');
          break;
        case 'w:noBreakHyphen':
          add('\u2011');
          break;
        case 'w:sym': {
          const code = parseInt(element.attrs['w:char'] ?? '', 16);
          const font = element.attrs['w:font'] ?? '';
          if (code) add(this.characters(String.fromCharCode(code), font, true));
          break;
        }
        case 'w:fldChar':
          this.fieldCharacter(element.attrs['w:fldCharType']);
          break;
        case 'w:instrText':
          if (this.field && !this.field.result) this.field.instruction += textOf(element);
          break;
        case 'w:footnoteReference':
        case 'w:endnoteReference':
          this.note(element, block.content);
          break;
        case 'w:drawing':
          this.drawing(element, block);
          break;
        case 'w:pict':
        case 'w:object':
          this.legacyDrawing(element, block);
          break;
        case 'mc:AlternateContent': {
          const chosen = this.alternative(element);
          if (chosen) this.run({ ...run, children: [...(rPr ? [rPr] : []), ...chosen.children] }, block, style, around, extent);
          break;
        }
        case 'w:ruby': {
          // The reading follows its characters in brackets, the usual form where it cannot stand above them.
          const inner = (name: string) => [...descendants(child(element, name), 'w:t')].map(textOf).join('');
          add(`${inner('w:rubyBase')}（${inner('w:rt')}）`);
          this.warn('ruby', inner('w:rubyBase'));
          break;
        }
        case 'w:delText':
          this.warn('tracked-deletions', textOf(element));
          break;
        case 'm:oMath':
          this.formula(element, block.content, false);
          break;
        case 'w:rPr':
        case 'w:softHyphen':
        case 'w:lastRenderedPageBreak':
        case 'w:footnoteRef':
        case 'w:endnoteRef':
        case 'w:annotationRef':
        case 'w:commentReference':
        case 'w:separator':
        case 'w:continuationSeparator':
        case 'w:pgNum':
        case 'w:delInstrText':
          break;
        default:
          if (textOf(element).trim()) {
            add(textOf(element));
            this.warn('unknown-element', element.name);
          }
      }
    }
  }

  private characters(text: string, font: string | undefined, always = false): string {
    const symbol = /^symbol$/i.test(font ?? '');
    const wingdings = /^wingdings$/i.test(font ?? '');
    if (!always && !/[\uf020-\uf0ff]/.test(text)) return text;
    if (!symbol && !wingdings && !/[\uf020-\uf0ff]/.test(text)) return text;
    return Array.from(text, (char) => {
      const code = char.charCodeAt(0);
      if (!always && !(code >= 0xf020 && code <= 0xf0ff)) return char;
      const known = wingdings ? fromWingdings(code) : fromSymbolFont(code);
      if (!known) this.warn('symbol-font', `${font ?? '?'} U+${code.toString(16).toUpperCase()}`);
      return known ?? char;
    }).join('');
  }

  private fieldCharacter(type: string | undefined) {
    if (type === 'begin') this.fields.push({ instruction: '', result: false });
    else if (type === 'separate' && this.field) this.field.result = true;
    else if (type === 'end') this.fields.pop();
  }

  private note(reference: XmlElement, content: SourceInline[]) {
    const kind = reference.name === 'w:footnoteReference' ? 'footnote' : 'endnote';
    const key = `${kind}:${reference.attrs['w:id'] ?? ''}`;
    let id = this.noteIds.get(key);
    if (!id) {
      const element = this.noteParts[kind].get(reference.attrs['w:id'] ?? '');
      if (!element) return;
      id = `${kind}-${this.noteIds.size + 1}`;
      this.noteIds.set(key, id);
      const note: SourceNote = { id, kind, content: [] };
      this.notes.push(note);
      const own = [this.relationships, this.fields, this.pending] as const;
      const part = [...own[0].values()].find((r) => r.type === `${kind}s`)?.target;
      this.relationships = part ? this.file.relationships(part) : own[0];
      this.fields = [];
      this.pending = [];
      note.content = joinBlocks(this.blocks(element, 'body'));
      [this.relationships, this.fields, this.pending] = own;
    }
    content.push({ note: id });
  }

  private formula(element: XmlElement, content: SourceInline[], display: boolean) {
    const formulas = element.name === 'm:oMathPara' ? childrenNamed(element, 'm:oMath') : [element];
    for (const formula of formulas) {
      const math = ommlToTex(formula, (name) => this.warn('math-unknown', name));
      if (math) content.push({ math, omml: serialize(formula), display });
    }
  }

  // ------------------------------------------------------------ pictures

  /** Office writes newer drawings twice: for programs that know them, and a substitute for the others. */
  private alternative(element: XmlElement): XmlElement | undefined {
    const usable = (option: XmlElement | undefined) => has(option, 'a:blip', 'w:txbxContent', 'w:t', 'v:imagedata', 'm:oMath');
    const choice = childrenNamed(element, 'mc:Choice').find(usable);
    const fallback = child(element, 'mc:Fallback');
    return choice ?? (usable(fallback) ? fallback : (childrenNamed(element, 'mc:Choice')[0] ?? fallback));
  }

  private drawing(element: XmlElement, block: SourceBlock) {
    const frame = child(element, 'wp:inline') ?? child(element, 'wp:anchor');
    const about = child(frame, 'wp:docPr')?.attrs;
    const extent = child(frame, 'wp:extent')?.attrs;
    const size = { width: Number(extent?.cx) / EMU_PER_PX, height: Number(extent?.cy) / EMU_PER_PX };
    const images = [...descendants(frame, 'pic:pic')];
    for (const image of images) {
      const blip = down(image, 'pic:blipFill', 'a:blip');
      const own = down(image, 'pic:spPr', 'a:xfrm', 'a:ext')?.attrs;
      // In a group every picture has its own size, in the units of the group.
      const box = images.length > 1 && own ? { width: Number(own.cx) / EMU_PER_PX, height: Number(own.cy) / EMU_PER_PX } : size;
      const name = down(image, 'pic:nvPicPr', 'pic:cNvPr')?.attrs;
      this.picture(blip?.attrs['r:embed'], blip?.attrs['r:link'], { name: name?.name ?? about?.name ?? '', alt: about?.descr ?? name?.descr ?? '', ...box }, block);
    }
    this.textBoxes(element);
    if (images.length) return;
    const data = [...descendants(frame, 'a:graphicData')][0]?.attrs.uri ?? '';
    if (/chart/i.test(data) || has(frame, 'c:chart')) this.object('charts', about?.descr || about?.title || about?.name || 'Chart', block);
    else if (/diagram/i.test(data)) this.object('charts', about?.descr || about?.title || about?.name || 'SmartArt', block);
    else if (!has(element, 'w:txbxContent')) this.object('embedded-objects', about?.descr || about?.name || 'Shape', block);
  }

  /** VML, used by older files and for embedded objects such as MathType equations. */
  private legacyDrawing(element: XmlElement, block: SourceBlock) {
    const program = [...descendants(element, 'o:OLEObject')][0]?.attrs.ProgID ?? '';
    const equation = /^Equation\./i.test(program);
    if (equation) this.warn('old-equations', program);
    else if (program) this.warn('embedded-objects', program);
    let found = false;
    for (const shape of descendants(element)) {
      const data = child(shape, 'v:imagedata');
      if (!data) continue;
      found = true;
      const css = shape.attrs.style ?? '';
      const points = (key: string) => {
        const [, value, unit] = new RegExp(`(?:^|;)\\s*${key}:\\s*([\\d.]+)(pt|in|px|cm|mm)?`).exec(css) ?? [];
        return Number(value) * ({ pt: 96 / 72, in: 96, px: 1, cm: 96 / 2.54, mm: 96 / 25.4 }[unit ?? 'px'] ?? 1);
      };
      this.picture(data.attrs['r:id'], undefined, { name: data.attrs['o:title'] ?? program, alt: shape.attrs.alt ?? '', width: points('width'), height: points('height') }, block);
    }
    this.textBoxes(element);
    if (!found && program) block.content.push({ object: program });
  }

  private textBoxes(element: XmlElement) {
    for (const content of outermost(element, 'w:txbxContent')) {
      const { pending } = this;
      this.pending = [];
      const own = this.fields;
      this.fields = [];
      const blocks = this.blocks(content, 'text-box');
      this.fields = own;
      this.pending = [...pending, ...blocks];
      if (blocks.some((b) => b.table || b.content.length)) this.warn('text-boxes');
    }
  }

  private object(code: WarningCode, description: string, block: SourceBlock) {
    this.warn(code, description);
    block.content.push({ object: description });
  }

  private picture(embed: string | undefined, link: string | undefined, about: Omit<SourcePicture, 'resource'>, block: SourceBlock) {
    const target = this.relationships.get(embed ?? '') ?? this.relationships.get(link ?? '');
    const part = target && !target.external ? target.target : null;
    if (!part) this.warn(target?.external ? 'image-external' : 'image-missing', target?.external ? target.target : about.name);
    this.pictures.push({ ...about, resource: null, part });
    block.content.push({ picture: this.pictures.length - 1 });
  }

  /** Takes the image files out of the package, each content once. */
  async images(manuscript: Manuscript): Promise<Resource[]> {
    const resources = new Map<string, Resource>();
    for (const [i, picture] of this.pictures.entries()) {
      const { part, ...rest } = picture;
      const bytes = part ? this.file.bytes(part) : undefined;
      const name = rest.name || (part?.split('/').at(-1) ?? '');
      let resource: Resource | null = null;
      if (bytes) {
        resource = await resourceFrom(bytes);
        if (!resource) this.late(manuscript, bytes.byteLength > MAX_IMAGE_BYTES ? 'image-too-large' : 'image-missing', name);
        else if (!canDraw(resource.type)) this.late(manuscript, 'image-not-drawable', name);
      } else if (part) this.late(manuscript, 'image-missing', name);
      if (resource) resources.set(resource.id, resource);
      const natural = bytes && imageSize(bytes);
      const usable = rest.width >= 1 && rest.height >= 1;
      manuscript.pictures[i] = { ...rest, name, resource: resource?.id ?? null, width: usable ? rest.width : (natural?.width ?? 300), height: usable ? rest.height : (natural?.height ?? 200) };
    }
    return [...resources.values()];
  }

  /** Warnings that arise after the manuscript has been put together. */
  private late(manuscript: Manuscript, code: WarningCode, detail: string) {
    const known = manuscript.warnings.find((w) => w.code === code);
    if (known) {
      known.count += 1;
      if (known.detail.length < 600) known.detail = [known.detail, detail].filter(Boolean).join(' · ');
    } else manuscript.warnings.push({ code, count: 1, detail });
  }

  // --------------------------------------------------------------- tables

  private table(element: XmlElement, place: Place): SourceBlock {
    const grid = childrenNamed(child(element, 'w:tblGrid'), 'w:gridCol').map((c) => Math.max(1, Number(c.attrs['w:w'] ?? 0) / TWIPS_PER_PX));
    const block = this.emptyBlock(place);
    const rows: SourceCell[][] = [];
    /** Cells that may go on in the next row, by grid column. */
    let open = new Map<number, SourceCell>();
    let headerRows = 0;
    let widest = 0;
    let firstRowBold = true;
    for (const tr of rowsOf(element)) {
      const trPr = child(tr, 'w:trPr');
      if (child(trPr, 'w:del')) {
        this.warn('tracked-deletions', deletedText(tr));
        continue;
      }
      const cells: SourceCell[] = [];
      const next = new Map<number, SourceCell>();
      let column = 0;
      const before = Number(child(trPr, 'w:gridBefore')?.attrs['w:val'] ?? 0);
      if (before > 0) {
        cells.push({ content: [], ...(before > 1 && { colSpan: before }) });
        column = before;
      }
      for (const tc of cellsOf(tr)) {
        const tcPr = child(tc, 'w:tcPr');
        const span = Math.max(1, Number(child(tcPr, 'w:gridSpan')?.attrs['w:val'] ?? 1));
        const merge = child(tcPr, 'w:vMerge');
        const blocks = this.blocks(tc, place);
        const above = open.get(column);
        if (merge && merge.attrs['w:val'] !== 'restart' && above) {
          above.rowSpan = (above.rowSpan ?? 1) + 1;
          // Word hides text in the covered part of a merged cell; keep it all the same.
          const hidden = joinBlocks(blocks);
          if (hidden.length) {
            push(above.content, { text: '\n' });
            above.content.push(...hidden);
          }
          next.set(column, above);
        } else {
          const align = blocks.find((b) => b.content.length)?.align;
          const cell: SourceCell = { content: joinBlocks(blocks, (count) => this.warn('nested-table', '', count)), ...(span > 1 && { colSpan: span }), ...(align && align !== 'left' && align !== 'justify' && { align }) };
          cells.push(cell);
          if (rows.length === 0 && cell.content.length) firstRowBold &&= blocks.every((b) => b.bold || !b.content.length);
          if (merge) next.set(column, cell);
        }
        column += span;
      }
      open = next;
      widest = Math.max(widest, column);
      const isHeader = child(trPr, 'w:tblHeader');
      if (isHeader && !['0', 'false'].includes(isHeader.attrs['w:val'] ?? '1') && headerRows === rows.length) headerRows += 1;
      rows.push(cells);
    }
    if (!headerRows && rows.length > 1 && firstRowBold) headerRows = 1;
    const columns = Array.from({ length: Math.max(1, widest) }, (_, i) => grid[i] ?? 60);
    for (const row of rows.slice(0, headerRows)) for (const cell of row) unbold(cell.content);
    block.table = { columns, headerRows, rows: rows.length ? rows : [[]] } satisfies SourceTable;
    return block;
  }
}

// ------------------------------------------------------------------ helpers

const defined = <T extends object>(value: T): Partial<T> => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;

const deletedText = (element: XmlElement) => [...descendants(element)].filter((e) => e.name === 'w:delText' || e.name === 'w:t').map(textOf).join('');

const rowsOf = (table: XmlElement): XmlElement[] => elementsOf(table).flatMap((e) => (e.name === 'w:tr' ? [e] : ['w:sdt', 'w:sdtContent', 'w:customXml', 'w:ins'].includes(e.name) ? rowsOf(e) : []));
const cellsOf = (row: XmlElement): XmlElement[] => elementsOf(row).flatMap((e) => (e.name === 'w:tc' ? [e] : ['w:sdt', 'w:sdtContent', 'w:customXml'].includes(e.name) ? cellsOf(e) : []));

function* outermost(element: XmlElement, name: string): Generator<XmlElement> {
  for (const node of element.children) {
    if (!isElement(node)) continue;
    if (node.name === name) yield node;
    // The fallback repeats what the first choice says.
    else if (node.name !== 'mc:Fallback' || !has(element, 'mc:Choice')) yield* outermost(node, name);
  }
}

/** Formatting the run adds to its paragraph style; what the style itself brings is the design's business. */
function marksOf(look: RunLook, base: RunLook, link: boolean): Mark[] {
  const marks: Mark[] = [];
  if (look.bold && !base.bold) marks.push('bold');
  if (look.italic && !base.italic) marks.push('italic');
  if (look.underline && !base.underline && !link) marks.push('underline');
  if (look.strike) marks.push('strike');
  if (look.raised) marks.push(look.raised);
  return marks;
}

/** Word cuts text into many runs for its own purposes; neighbours that look alike become one again. */
function push(content: SourceInline[], run: SourceInline) {
  const last = content.at(-1);
  if (last && 'text' in last && 'text' in run && JSON.stringify({ ...last, text: '' }) === JSON.stringify({ ...run, text: '' })) last.text += run.text;
  else content.push({ ...run });
}

/** Removes line breaks and spaces at both ends, which only move text about in Word. */
function tidy(content: SourceInline[]) {
  for (const [at, pattern] of [[0, /^[\s]+/], [-1, /[\s]+$/]] as const) {
    for (;;) {
      const run = content.at(at);
      if (!run || !('text' in run)) break;
      run.text = run.text.replace(pattern, '');
      if (run.text) break;
      if (at) content.pop();
      else content.shift();
    }
  }
}

/** One piece of text from several paragraphs, for a cell or a note. */
function joinBlocks(blocks: readonly SourceBlock[], onNested: (count: number) => void = () => {}): SourceInline[] {
  const out: SourceInline[] = [];
  for (const block of blocks) {
    if (out.length && (block.content.length || block.table)) push(out, { text: '\n' });
    if (block.list?.label) push(out, { text: `${block.list.label} ` });
    else if (block.list) push(out, { text: '• ' });
    for (const run of block.content) push(out, run);
    if (!block.table) continue;
    onNested(1);
    block.table.rows.forEach((row, r) => {
      if (r) push(out, { text: '\n' });
      row.forEach((cell, c) => {
        if (c) push(out, { text: '\t' });
        for (const run of cell.content) push(out, run);
      });
    });
  }
  tidy(out);
  return out;
}

export function unbold(content: SourceInline[]) {
  if (!content.every((run) => !('text' in run) || !run.text.trim() || run.marks?.includes('bold'))) return;
  for (const run of content) {
    if (!('text' in run) || !run.marks) continue;
    run.marks = run.marks.filter((m) => m !== 'bold');
    if (!run.marks.length) delete run.marks;
  }
}
