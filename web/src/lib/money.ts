/** Largest amount that fits in numeric(12,2): 9,999,999,999.99. */
export const MAX_CENTS = 999_999_999_999;

/**
 * Parses user input like "12", "12.5" or "12,50" into integer cents.
 * Returns null for empty, zero, negative, non-numeric or >2-decimal input.
 */
export function parseAmountToCents(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) return null;
  return cents;
}

/** Integer cents to an editable string: 1250 -> "12.50". */
export function centsToInput(cents: number): string {
  return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

const intFormat = new Intl.NumberFormat('en-US');

/** Integer cents to display text: 123456 -> "$1,234.56". No floats involved. */
export function formatCents(cents: number): string {
  const abs = Math.abs(cents);
  const text = `$${intFormat.format(Math.trunc(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
  return cents < 0 ? `-${text}` : text;
}
