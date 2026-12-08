"""Property tests for rounding and for the balance over random sequences of changes (US5)."""

from hypothesis import given, settings
from hypothesis import strategies as st

from app.ledger import compute_shares, net_balances
from app.main import create_app
from app.models import MAX_CENTS, Expense
from app.seed import ALEX, SAM, create_seeded_store

from .conftest import GROUP, PASSWORD, ContractClient, balance, expense, login, transfer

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

_client = ContractClient(create_app(create_seeded_store(PASSWORD, with_expenses=False)))
_client.headers.update(login(_client, "alex"))


@settings(max_examples=30, deadline=None)
@given(operations)
def test_balance_matches_the_entries_after_any_sequence(ops):
    store = _client.app.state.store
    store.expenses.clear()
    ids: list[str] = []
    for action, cents, pct, payer, pick in ops:
        other = SAM if payer == ALEX else ALEX
        split = {"type": "percent", "percents": {ALEX: pct, SAM: 100 - pct}}
        if action == "add":
            body = expense(cents, payer, split)
            ids.append(_client.post(f"{GROUP}/expenses", json=body).json()["id"])
        elif action == "transfer":
            body = transfer(cents, payer, other)
            ids.append(_client.post(f"{GROUP}/expenses", json=body).json()["id"])
        elif ids:
            url = f"/expenses/{ids[pick % len(ids)]}"
            if action == "delete":
                _client.delete(url)
            elif action == "restore":
                _client.post(f"{url}/restore")
            else:
                current = store.get_expense(ids[pick % len(ids)])
                if current and current.kind == "expense":
                    _client.patch(url, json=expense(cents, payer, split))

    listed = [Expense.model_validate(e) for e in _client.get(f"{GROUP}/expenses").json()]
    assert balance(_client) == net_balances(listed, MEMBERS)
    assert sum(balance(_client).values()) == 0
