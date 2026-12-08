"""Demo data: two partners, their categories and a few months of entries."""

import os
from datetime import date, timedelta
from uuid import NAMESPACE_URL, uuid5

from .auth import hash_password
from .ledger import compute_shares
from .models import Category, Expense, Group, Member
from .store import MemoryStore, UserRecord, utcnow

DEFAULT_PASSWORD = "splitsy-dev"  # development only; override with SPLITSY_SEED_PASSWORD


def seed_id(name: str) -> str:
    """Stable ids, so the frontend's links and cache survive a server restart."""
    return str(uuid5(NAMESPACE_URL, f"splitsy:{name}"))


GROUP_ID = seed_id("group")
ALEX = seed_id("member:alex")
SAM = seed_id("member:sam")

# name -> Alex's percent
CATEGORIES = {
    "General": 50,
    "Groceries": 60,
    "Rent": 50,
    "Dining out": 50,
    "Transport": 50,
    "Utilities": 50,
}

# (days ago, description, category, payer, cents, Alex's percent if overridden)
EXPENSES = [
    (75, "Rent", "Rent", ALEX, 90000, None),
    (60, "Concert tickets", "General", SAM, 15000, 70),
    (52, "Weekly groceries", "Groceries", SAM, 6890, None),
    (45, "Rent", "Rent", ALEX, 90000, None),
    (38, "Brunch", "Dining out", SAM, 3260, None),
    (31, "Internet", "Utilities", ALEX, 3500, None),
    (24, "Weekly groceries", "Groceries", ALEX, 7120, None),
    (16, "Rent", "Rent", ALEX, 90000, None),
    (12, "Running shoes for Sam", "General", ALEX, 12000, 0),
    (9, "Farmers market", "Groceries", SAM, 2375, None),
    (6, "Electricity bill", "Utilities", SAM, 4210, None),
    (4, "Taxi to the airport", "Transport", ALEX, 1850, None),
    (2, "Dinner at the Italian place", "Dining out", SAM, 5400, None),
    (1, "Weekly groceries", "Groceries", ALEX, 8642, None),
]

# (days ago, sender, receiver, cents)
TRANSFERS = [(20, SAM, ALEX, 20000)]


def create_seeded_store(password: str | None = None, *, with_expenses: bool = True) -> MemoryStore:
    password = password or os.getenv("SPLITSY_SEED_PASSWORD") or DEFAULT_PASSWORD
    members = [
        Member(id=ALEX, user_id=seed_id("user:alex"), display_name="Alex"),
        Member(id=SAM, user_id=seed_id("user:sam"), display_name="Sam"),
    ]
    store = MemoryStore(group=Group(id=GROUP_ID, name="Alex & Sam", members=members))

    for member in members:
        name = member.display_name
        store.add_user(
            UserRecord(
                id=member.user_id,
                email=f"{name.lower()}@example.com",
                name=name,
                password_hash=hash_password(password),
            )
        )

    for name, alex_pct in CATEGORIES.items():
        store.save_category(
            Category(
                id=seed_id(f"category:{name}"),
                group_id=GROUP_ID,
                name=name,
                default_split={ALEX: alex_pct, SAM: 100 - alex_pct},
                archived=False,
            )
        )

    if with_expenses:
        _seed_entries(store)
    return store


def _seed_entries(store: MemoryStore) -> None:
    now = utcnow()
    today = date.today()
    common = {
        "group_id": GROUP_ID,
        "source": "pwa",
        "created_by": seed_id("user:alex"),
        "created_at": now,
        "updated_at": now,
    }

    for i, (days_ago, description, category, payer, cents, override) in enumerate(EXPENSES):
        chosen = store.categories[seed_id(f"category:{category}")]
        percents = (
            chosen.default_split if override is None else {ALEX: override, SAM: 100 - override}
        )
        store.add_expense(
            Expense(
                id=seed_id(f"expense:{i}"),
                kind="expense",
                amount_cents=cents,
                description=description,
                category_id=chosen.id,
                paid_by=payer,
                occurred_on=today - timedelta(days=days_ago),
                split_overridden=override is not None,
                shares=compute_shares(cents, percents, payer, [ALEX, SAM]),
                **common,
            )
        )

    for i, (days_ago, sender, receiver, cents) in enumerate(TRANSFERS):
        store.add_expense(
            Expense(
                id=seed_id(f"transfer:{i}"),
                kind="transfer",
                amount_cents=cents,
                description="Transfer",
                category_id=None,
                paid_by=sender,
                occurred_on=today - timedelta(days=days_ago),
                split_overridden=False,
                shares={receiver: cents},
                **common,
            )
        )
