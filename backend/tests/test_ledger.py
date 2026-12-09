"""Property tests for rounding and for the balance over random sequences of changes (US5)."""

import os

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from sqlalchemy import delete

from app.ledger import compute_shares, net_balances
from app.models import MAX_CENTS, Expense
from app.seed import ALEX, SAM
from app.tables import ExpenseRow, ShareRow

from .conftest import GROUP, balance, expense, login, make_client, reset_database, run_db, transfer

MEMBERS = [ALEX, SAM]
amounts = st.integers(1, MAX_CENTS)
percents = st.integers(0, 100)
payers = st.sampled_from(MEMBERS)


@given(amounts, percents, payers)
def test_shares_always_add_up(amount, alex_pct, payer):
    split = {ALEX: alex_pct, SAM: 100 - alex_pct}
    shares = compute_shares(amount, split, payer, MEMBERS)
    assert sum(shares.values()) == amount
    other = SAM if payer == ALEX else ALEX
    assert shares[other] == amount * split[other] // 100  # rounded down
    assert shares[payer] - amount * split[payer] // 100 in (0, 1)  # gets the leftover cent


operations = st.lists(
    st.tuples(
        st.sampled_from(["add", "transfer", "edit", "delete", "restore"]),
        st.integers(1, 100_000),
        percents,
        payers,
        st.integers(0, 20),
    ),
    max_size=15,
)


@pytest.fixture(scope="module")
def ledger(tmp_path_factory):
    """One signed-in client for all the generated examples."""
    path = tmp_path_factory.mktemp("ledger") / "test.db"
    url = os.getenv("TEST_DATABASE_URL") or f"sqlite:///{path.as_posix()}"
    reset_database(url)
    client = make_client(url)
    client.headers.update(login(client, "alex"))
    return client, url


async def clear(db):
    await db.execute(delete(ShareRow))
    await db.execute(delete(ExpenseRow))
    await db.commit()


@settings(max_examples=30, deadline=None)
@given(ops=operations)
def test_balance_matches_the_entries_after_any_sequence(ledger, ops):
    client, url = ledger
    run_db(url, clear)
    entries: list[tuple[str, str]] = []  # (id, kind)
    for action, cents, pct, payer, pick in ops:
        other = SAM if payer == ALEX else ALEX
        split = {"type": "percent", "percents": {ALEX: pct, SAM: 100 - pct}}
        if action in ("add", "transfer"):
            body = (
                expense(cents, payer, split) if action == "add" else transfer(cents, payer, other)
            )
            created = client.post(f"{GROUP}/expenses", json=body).json()
            entries.append((created["id"], created["kind"]))
        elif entries:
            entry_id, kind = entries[pick % len(entries)]
            if action == "delete":
                client.delete(f"/expenses/{entry_id}")
            elif action == "restore":
                client.post(f"/expenses/{entry_id}/restore")
            elif kind == "expense":
                client.patch(f"/expenses/{entry_id}", json=expense(cents, payer, split))

    listed = [Expense.model_validate(e) for e in client.get(f"{GROUP}/expenses").json()]
    assert balance(client) == net_balances(listed, MEMBERS)
    assert sum(balance(client).values()) == 0
