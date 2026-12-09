"""Split and balance rules. Pure functions, integer cents only."""

from collections.abc import Iterable, Sequence

from .models import Expense, Percents, Shares


def is_valid_percents(percents: Percents, member_ids: Sequence[str]) -> bool:
    """Only group members, each 0-100, adding up to exactly 100 (missing = 0)."""
    if any(member_id not in member_ids for member_id in percents):
        return False
    return all(0 <= p <= 100 for p in percents.values()) and sum(percents.values()) == 100


def compute_shares(
    amount_cents: int, percents: Percents, payer_id: str, member_ids: Sequence[str]
) -> Shares:
    """Each share is rounded down; the leftover cents go to the payer."""
    shares = {m: amount_cents * percents.get(m, 0) // 100 for m in member_ids}
    shares[payer_id] += amount_cents - sum(shares.values())
    return shares


def net_balances(expenses: Iterable[Expense], member_ids: Sequence[str]) -> dict[str, int]:
    """Sum paid minus sum of shares per member. Positive means the member is owed money."""
    net = dict.fromkeys(member_ids, 0)
    for expense in expenses:
        net[expense.paid_by] += expense.amount_cents
        for member_id, share in expense.shares.items():
            net[member_id] -= share
    return net
