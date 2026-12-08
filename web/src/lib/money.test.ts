import { describe, expect, it } from 'vitest';
import { centsToInput, formatCents, MAX_CENTS, parseAmountToCents } from './money';

describe('parseAmountToCents', () => {
  it.each([
    ['50', 5000],
    ['10.01', 1001],
    ['10.5', 1050],
    ['0.01', 1],
    ['  12,30 ', 1230],
    ['9999999999.99', MAX_CENTS],
  ])('parses %j as %i cents', (input, cents) => {
    expect(parseAmountToCents(input)).toBe(cents);
  });

  it.each(['', ' ', '0', '0.00', '-5', '1.234', 'abc', '1e3', '10000000000.00', '.5', '5.'])(
    'rejects %j',
    (input) => {
      expect(parseAmountToCents(input)).toBeNull();
    },
  );
});

describe('formatCents', () => {
  it('formats without floating point', () => {
    expect(formatCents(2340)).toBe('$23.40');
    expect(formatCents(5)).toBe('$0.05');
    expect(formatCents(123456789)).toBe('$1,234,567.89');
    expect(formatCents(-2000)).toBe('-$20.00');
    expect(formatCents(0)).toBe('$0.00');
  });
});

describe('centsToInput', () => {
  it('round-trips with the parser', () => {
    for (const cents of [1, 99, 100, 1001, 123456]) {
      expect(parseAmountToCents(centsToInput(cents))).toBe(cents);
    }
  });
});
