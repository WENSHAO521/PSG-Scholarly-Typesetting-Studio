/** Check digits only: a well-formed identifier may still belong to nobody. */

/** The form every registration agency uses: a prefix that begins with 10, and a suffix. */
export const isValidDoi = (value: string) => /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?10\.\d{4,9}\/\S+$/i.test(value.trim());

/** The identifier alone, however it was written. */
export const bareDoi = (doi: string) => doi.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '');

export function isValidOrcid(value: string): boolean {
  const digits = value.trim().replace(/^https?:\/\/orcid\.org\//i, '').replace(/-/g, '').toUpperCase();
  if (!/^\d{15}[\dX]$/.test(digits)) return false;
  let total = 0;
  for (const digit of digits.slice(0, 15)) total = (total + Number(digit)) * 2;
  const check = (12 - (total % 11)) % 11;
  return digits[15] === (check === 10 ? 'X' : String(check));
}

export function isValidIssn(value: string): boolean {
  const digits = value.trim().replace('-', '').toUpperCase();
  if (!/^\d{7}[\dX]$/.test(digits)) return false;
  const total = [...digits.slice(0, 7)].reduce((sum, digit, i) => sum + Number(digit) * (8 - i), 0);
  const check = (11 - (total % 11)) % 11;
  return digits[7] === (check === 10 ? 'X' : String(check));
}
