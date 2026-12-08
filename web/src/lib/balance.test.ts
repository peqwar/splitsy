import { describe, expect, it } from 'vitest';
import { computeNetBalances, describeBalance } from './balance';

const IDS = ['me', 'partner'];

describe('computeNetBalances', () => {
  it('is Σ paid − Σ share per member', () => {
    const net = computeNetBalances(
      [
        { amountCents: 5000, paidBy: 'me', shares: { me: 3000, partner: 2000 } },
        { amountCents: 1000, paidBy: 'partner', shares: { me: 500, partner: 500 } },
      ],
      IDS,
    );
    expect(net).toEqual({ me: 1500, partner: -1500 });
  });

  it('a transfer of what is owed evens things out (US6)', () => {
    const net = computeNetBalances(
      [
        { amountCents: 5000, paidBy: 'me', shares: { me: 3000, partner: 2000 } },
        { amountCents: 2000, paidBy: 'partner', shares: { me: 2000 } },
      ],
      IDS,
    );
    expect(net).toEqual({ me: 0, partner: 0 });
  });

  it('starts every member at zero', () => {
    expect(computeNetBalances([], IDS)).toEqual({ me: 0, partner: 0 });
  });
});

describe('describeBalance', () => {
  it('speaks from the current user point of view', () => {
    expect(describeBalance(2000, 'Sam')).toBe('Sam owes you $20.00');
    expect(describeBalance(-2340, 'Sam')).toBe('You owe Sam $23.40');
    expect(describeBalance(0, 'Sam')).toBe("You're even");
  });
});
