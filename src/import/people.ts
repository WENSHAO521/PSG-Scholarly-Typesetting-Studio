import type { SourceInline } from '../docx/manuscript';
import { EMAIL, INSTITUTION, ORCID } from './vocabulary';

/** Splits lines of names and institutions. Everything found here is a proposal that the user confirms. */

export interface ParsedAuthor {
  familyName: string;
  givenName: string;
  /** Marks that point to an institution: 1, a, * … */
  marks: string[];
  corresponding: boolean;
  orcid: string;
}
/** Words that introduce the person in front of an institution. */
const ROLE = /^\s*(?:\(?(?:corresponding|first|lead)\s+author\)?|교신\s*저자|제?\s*1\s*저자|주\s*저자|공동\s*저자|通[訊讯信]作者|第一作者)\s*[:：,，)）]*\s*/i;

export interface ParsedAffiliation {
  mark: string;
  name: string;
}

const PARTICLES = new Set(['van', 'von', 'de', 'del', 'della', 'der', 'den', 'da', 'di', 'dos', 'du', 'la', 'le', 'ten', 'ter', 'zu', 'al', 'el', 'bin', 'ibn']);
const SUFFIXES = /^(?:jr|sr|ii|iii|iv)\.?$/i;
const DEGREES = /[,，]?\s*(?:ph\.?\s*d|m\.?\s*d|m\.?\s*sc|b\.?\s*sc|m\.?\s*a|b\.?\s*a|dr|prof(?:essor)?|dphil|mph|rn)\.?(?=$|[\s,，;；])/gi;
const COMPOUND = /^(?:歐陽|欧阳|司馬|司马|諸葛|诸葛|上官|司徒|夏侯|皇甫|尉遲|尉迟|公孫|公孙|慕容|令狐|東方|东方|南宮|南宫|남궁|황보|제갈|선우|독고|사공|서문|동방)/;
const EAST_ASIAN = /^[\p{Script=Han}\p{Script=Hangul}·・]+$/u;
const MARK = /[*＊]+|[†‡§¶#✉]|\d{1,2}|\b[a-z]\b/g;

export function splitName(name: string): { familyName: string; givenName: string } {
  const text = name.replace(/\s+/g, ' ').trim();
  const joined = text.replace(/\s/g, '');
  if (EAST_ASIAN.test(joined) && joined.length <= 5) {
    const family = COMPOUND.exec(joined)?.[0] ?? joined.slice(0, 1);
    return joined.length > family.length ? { familyName: family, givenName: joined.slice(family.length) } : { familyName: joined, givenName: '' };
  }
  const comma = /^([^,]+),\s*(.+)$/.exec(text);
  if (comma) return { familyName: comma[1]!.trim(), givenName: comma[2]!.trim() };
  const words = text.split(' ');
  if (words.length === 1) return { familyName: text, givenName: '' };
  let at = words.length - 1;
  if (at > 1 && SUFFIXES.test(words[at]!)) at -= 1;
  while (at > 1 && PARTICLES.has(words[at - 1]!.toLowerCase())) at -= 1;
  return { givenName: words.slice(0, at).join(' '), familyName: words.slice(at).join(' ') };
}

/** Text with raised marks written between control characters, so they can be told from digits in a name. */
const START = '\u0001';
const END = '\u0002';
export function markedText(content: readonly SourceInline[]): string {
  return content
    .map((run) => {
      if ('note' in run) return `${START}*${END}`;
      if (!('text' in run)) return '';
      return run.marks?.includes('sup') ? `${START}${run.text}${END}` : run.text;
    })
    .join('');
}

const marksIn = (text: string) => text.match(MARK) ?? [];

export function parseAuthors(content: readonly SourceInline[]): ParsedAuthor[] {
  const text = markedText(content)
    .replace(EMAIL, '')
    .replace(/^\s*(?:authors?|by|作者|저자)\s*[:：]?\s+/i, '');
  // Separators inside raised marks (1,2) must not split the list.
  const guarded = text.replace(new RegExp(`${START}[^${END}]*${END}`, 'g'), (marks) => marks.replace(/[,，、;；\s]/g, '\u0003'));
  const separators = /[;；]|[,，].*[·‧]/.test(guarded) ? /[;；·‧\n]|\s+(?:and|&)\s+/i : /[,，、\n·‧]|\s+(?:and|&|und|et|y)\s+|\s{3,}|\u3000|\t/i;
  return guarded.split(separators).flatMap((part): ParsedAuthor[] => {
    const raised = [...part.matchAll(new RegExp(`${START}([^${END}]*)${END}`, 'g'))].map((m) => m[1]!.replaceAll('\u0003', ' ')).join(' ');
    let rest = part.replace(new RegExp(`${START}[^${END}]*${END}`, 'g'), ' ');
    const orcid = rest.match(ORCID)?.[0] ?? '';
    rest = rest.replace(ORCID, '').replace(/https?:\/\/orcid\.org\/?|\borcid\b[:：]?/gi, '').replace(DEGREES, ' ');
    // Marks typed on the line: `Kim Hana1*`, `張三（1）`.
    const typed = /[\d*＊†‡#()（）\s,]+$/.exec(rest)?.[0] ?? '';
    const name = rest.slice(0, rest.length - typed.length).replace(/^[\s,，.()（）]+|[\s,，()（）]+$/g, '').replace(/^(?:and|&|및|와|과)\s+/i, '');
    if (!/\p{L}/u.test(name)) return [];
    const marks = marksIn(`${raised} ${typed}`);
    return [{ ...splitName(name), marks, corresponding: marks.some((m) => /^[*＊✉]$/.test(m)), orcid: orcid.toUpperCase() }];
  });
}

/** Whether a line reads like a list of people rather than a sentence. */
export function looksLikeNames(content: readonly SourceInline[]): boolean {
  const text = markedText(content);
  if (text.length > 600 || INSTITUTION.test(text) || /[.。!?！？]\s*$/.test(text.trim().replace(/\b[A-Z]\.$/, ''))) return false;
  const authors = parseAuthors(content);
  if (!authors.length) return false;
  const good = authors.filter(({ familyName, givenName }) => {
    const name = `${givenName} ${familyName}`.trim();
    if (EAST_ASIAN.test(name.replace(/\s/g, ''))) return name.replace(/\s/g, '').length >= 2 && name.replace(/\s/g, '').length <= 5;
    const words = name.split(/\s+/);
    return words.length >= 2 && words.length <= 6 && words.every((w) => /^[\p{Lu}\p{Lt}'’(]/u.test(w) || PARTICLES.has(w.toLowerCase())) && !/\d/.test(name);
  });
  return good.length === authors.length;
}

/** Institutions on one line or several, with the mark in front of each: `¹ A; ² B`, `1. A`, `(a) A`. */
export function parseAffiliations(content: readonly SourceInline[]): ParsedAffiliation[] {
  const text = markedText(content).replace(EMAIL, '').replace(/^\s*[(（](.*)[)）]\s*$/s, '$1');
  const out: ParsedAffiliation[] = [];
  for (const line of text.split('\n')) {
    // A mark begins an entry at the start of the line, after a semicolon, or when raised.
    for (const piece of line.split(BOUNDARY)) {
      const mark = LEADING_MARK.exec(piece);
      const name = piece
        .slice(mark?.[0].length ?? 0)
        .replace(new RegExp(`[${START}${END}]`, 'g'), '')
        .replace(ROLE, '')
        .replace(/^[\s,，.:：]+|[\s,，;；]+$/g, '');
      if (/\p{L}/u.test(name)) out.push({ mark: marksIn(mark?.[1] ?? mark?.[2] ?? mark?.[3] ?? '')[0] ?? '', name });
    }
  }
  return out;
}

const BOUNDARY = new RegExp(`(?=${START}[^${END}]+${END})|(?:^|[;；])\\s*(?=[(（]?(?:\\d{1,2}|[a-z])[)）.．、]\\s*\\p{L})|[;；](?=\\s*\\p{L})`, 'u');
const LEADING_MARK = new RegExp(`^\\s*(?:${START}([^${END}]*)${END}|([*＊]+)|[(（]?(\\d{1,2}|[a-z])[)）.．、](?=\\s*\\p{L}))`, 'u');
