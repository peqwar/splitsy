import { formatCents } from './money';
import type { Expense } from '../services/types';

/**
 * Net balance per member: Σ amounts they paid − Σ their shares.
 * Positive = is owed money; negative = owes. Works for expenses and transfers alike.
 */
export function computeNetBalances(
  expenses: readonly Pick<Expense, 'amountCents' | 'paidBy' | 'shares'>[],
  memberIds: readonly string[],
): Record<string, number> {
  const net: Record<string, number> = Object.fromEntries(memberIds.map((id) => [id, 0]));
  for (const e of expenses) {
    net[e.paidBy] = (net[e.paidBy] ?? 0) + e.amountCents;
    for (const [memberId, share] of Object.entries(e.shares)) {
      net[memberId] = (net[memberId] ?? 0) - share;
    }
  }
  return net;
}

/** Home-screen sentence from the current user's point of view. */
export function describeBalance(myNetCents: number, partnerName: string): string {
  if (myNetCents > 0) return `${partnerName} owes you ${formatCents(myNetCents)}`;
  if (myNetCents < 0) return `You owe ${partnerName} ${formatCents(-myNetCents)}`;
  return "You're even";
}
