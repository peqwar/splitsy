import type { Percents, Shares } from '../services/types';

/** Whole-number percentages, one per member (missing = 0), that add up to exactly 100. */
export function isValidPercents(percents: Percents, memberIds: readonly string[]): boolean {
  if (Object.keys(percents).some((id) => !memberIds.includes(id))) return false;
  let sum = 0;
  for (const id of memberIds) {
    const p = percents[id] ?? 0;
    if (!Number.isInteger(p) || p < 0 || p > 100) return false;
    sum += p;
  }
  return sum === 100;
}

/**
 * Splits an amount into per-member shares in integer cents.
 * Each share is rounded down; the leftover cents go to the payer,
 * so shares always add up exactly to the amount.
 */
export function computeShares(
  amountCents: number,
  percents: Percents,
  payerId: string,
  memberIds: readonly string[],
): Shares {
  if (!memberIds.includes(payerId)) throw new Error(`Payer ${payerId} is not a member`);
  const shares: Shares = {};
  let assigned = 0;
  for (const id of memberIds) {
    const share = Math.floor((amountCents * (percents[id] ?? 0)) / 100);
    shares[id] = share;
    assigned += share;
  }
  shares[payerId] += amountCents - assigned;
  return shares;
}

/** A transfer is one share row: the receiver "owes" the full amount the sender paid. */
export function transferShares(amountCents: number, toId: string): Shares {
  return { [toId]: amountCents };
}

/** Best-effort percentages back from materialized shares (used to prefill the edit form). */
export function sharesToPercents(
  shares: Shares,
  amountCents: number,
  memberIds: readonly string[],
): Percents {
  const percents: Percents = {};
  let assigned = 0;
  memberIds.forEach((id, i) => {
    const last = i === memberIds.length - 1;
    const p = last ? 100 - assigned : Math.round(((shares[id] ?? 0) * 100) / amountCents);
    percents[id] = p;
    assigned += p;
  });
  return percents;
}
