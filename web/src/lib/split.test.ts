import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeShares, isValidPercents, sharesToPercents, transferShares } from './split';

const ME = 'me';
const PARTNER = 'partner';
const IDS = [ME, PARTNER];

describe('computeShares', () => {
  it('splits $50 Groceries 60/40 into $30.00 / $20.00 (US3)', () => {
    expect(computeShares(5000, { me: 60, partner: 40 }, ME, IDS)).toEqual({ me: 3000, partner: 2000 });
  });

  it('gives the leftover cent to the payer: $10.01 at 50/50 paid by me (US3)', () => {
    expect(computeShares(1001, { me: 50, partner: 50 }, ME, IDS)).toEqual({ me: 501, partner: 500 });
    expect(computeShares(1001, { me: 50, partner: 50 }, PARTNER, IDS)).toEqual({ me: 500, partner: 501 });
  });

  it('handles "100% theirs" (US4)', () => {
    expect(computeShares(4000, { me: 0, partner: 100 }, ME, IDS)).toEqual({ me: 0, partner: 4000 });
  });

  it('shares always add up exactly to the amount', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        fc.integer({ min: 0, max: 100 }),
        fc.constantFrom(ME, PARTNER),
        (amount, myPct, payer) => {
          const shares = computeShares(amount, { me: myPct, partner: 100 - myPct }, payer, IDS);
          expect(shares.me + shares.partner).toBe(amount);
          expect(shares.me).toBeGreaterThanOrEqual(0);
          expect(shares.partner).toBeGreaterThanOrEqual(0);
          // never more than one cent away from the exact percentage
          expect(Math.abs(shares.me - (amount * myPct) / 100)).toBeLessThanOrEqual(1);
        },
      ),
    );
  });

  it('rejects a payer outside the group', () => {
    expect(() => computeShares(100, { me: 50, partner: 50 }, 'stranger', IDS)).toThrow();
  });
});

describe('isValidPercents', () => {
  it('accepts whole numbers that add up to 100', () => {
    expect(isValidPercents({ me: 60, partner: 40 }, IDS)).toBe(true);
    expect(isValidPercents({ me: 100 }, IDS)).toBe(true);
  });

  it.each([
    [{ me: 60, partner: 30 }],
    [{ me: 60, partner: 50 }],
    [{ me: 50.5, partner: 49.5 }],
    [{ me: -10, partner: 110 }],
    [{ me: 50, partner: 50, stranger: 0 }],
  ])('rejects %j', (percents) => {
    expect(isValidPercents(percents, IDS)).toBe(false);
  });
});

describe('transferShares', () => {
  it('puts the full amount on the receiver', () => {
    expect(transferShares(2000, PARTNER)).toEqual({ partner: 2000 });
  });
});

describe('sharesToPercents', () => {
  it('recovers the percentages used to split', () => {
    expect(sharesToPercents({ me: 3000, partner: 2000 }, 5000, IDS)).toEqual({ me: 60, partner: 40 });
    expect(sharesToPercents({ me: 0, partner: 4000 }, 4000, IDS)).toEqual({ me: 0, partner: 100 });
    expect(sharesToPercents({ me: 331, partner: 670 }, 1001, IDS)).toEqual({ me: 33, partner: 67 });
  });
});
