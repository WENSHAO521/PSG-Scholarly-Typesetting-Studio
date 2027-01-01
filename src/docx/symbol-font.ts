/**
 * Word stores characters of the old Symbol font as positions in that font, not as Unicode. This is the font's own
 * encoding (Adobe Symbol), from 0x20; positions without a counterpart are blank.
 */
const TABLE =
  ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼' +
  ' '.repeat(34) +
  '€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪ 〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭ ';

/** Null when the position holds nothing known. */
export function fromSymbolFont(code: number): string | null {
  const at = (code & 0xff) - 0x20;
  const char = [...TABLE][at];
  return char && (char !== ' ' || at === 0) ? char : null;
}

/** The few Wingdings characters that turn up in manuscripts. */
const WINGDINGS: Record<number, string> = { 0x6c: '●', 0x6e: '■', 0x71: '❑', 0x75: '◆', 0x76: '❖', 0xa7: '▪', 0xa8: '◻', 0xd8: '➢', 0xe0: '→', 0xdf: '←', 0xe1: '↑', 0xe2: '↓', 0xe8: '➔', 0xfb: '✗', 0xfc: '✓', 0xfd: '☒', 0xfe: '☑' };
export const fromWingdings = (code: number): string | null => WINGDINGS[code & 0xff] ?? null;
