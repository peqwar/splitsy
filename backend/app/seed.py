"""Demo data: two partners, their categories and a few months of entries.

Run `python -m app.seed` after the migrations. It does nothing if there are users already.
"""

import asyncio
import os
from datetime import date, timedelta
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from .auth import hash_password
from .db import create_engine, database_url
from .ledger import compute_shares
from .models import Category, Expense
from .store import Store, utcnow
from .tables import GroupRow, MemberRow, UserRow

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


async def seed(db: AsyncSession, password: str, *, with_expenses: bool = True) -> bool:
    """Fills an empty database. Returns False if it already has users."""
    if await db.scalar(select(UserRow.id).limit(1)):
        return False
    now = utcnow()
    people = [("alex", "Alex", ALEX), ("sam", "Sam", SAM)]

    # Flush in dependency order: the tables have no ORM relationships to sort it out.
    db.add(GroupRow(id=GROUP_ID, name="Alex & Sam", is_default=True, created_at=now))
    for key, name, _member_id in people:
        db.add(
            UserRow(
                id=seed_id(f"user:{key}"),
                email=f"{key}@example.com",
                name=name,
                password_hash=hash_password(password),
                created_at=now,
            )
        )
    await db.flush()
    for position, (key, name, member_id) in enumerate(people):
        db.add(
            MemberRow(
                id=member_id,
                group_id=GROUP_ID,
                user_id=seed_id(f"user:{key}"),
                display_name=name,
                position=position,
            )
        )
    await db.commit()

    store = Store(db)
    for name, alex_pct in CATEGORIES.items():
        await store.add_category(
            Category(
                id=seed_id(f"category:{name}"),
                group_id=GROUP_ID,
                name=name,
                default_split={ALEX: alex_pct, SAM: 100 - alex_pct},
                archived=False,
            )
        )
    if with_expenses:
        await _seed_entries(store)
    return True


async def _seed_entries(store: Store) -> None:
    today = date.today()

    def common() -> dict:
        now = utcnow()
        return {
            "group_id": GROUP_ID,
            "source": "pwa",
            "created_by": seed_id("user:alex"),
            "created_at": now,
            "updated_at": now,
        }

    for i, (days_ago, description, category, payer, cents, override) in enumerate(EXPENSES):
        alex_pct = CATEGORIES[category] if override is None else override
        percents = {ALEX: alex_pct, SAM: 100 - alex_pct}
        await store.add_expense(
            Expense(
                id=seed_id(f"expense:{i}"),
                kind="expense",
                amount_cents=cents,
                description=description,
                category_id=seed_id(f"category:{category}"),
                paid_by=payer,
                occurred_on=today - timedelta(days=days_ago),
                split_overridden=override is not None,
                shares=compute_shares(cents, percents, payer, [ALEX, SAM]),
                **common(),
            )
        )

    for i, (days_ago, sender, receiver, cents) in enumerate(TRANSFERS):
        await store.add_expense(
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
                **common(),
            )
        )


async def main() -> None:
    url = database_url()
    password = os.getenv("SPLITSY_SEED_PASSWORD")
    local = url.get_backend_name() == "sqlite" or url.host in ("localhost", "127.0.0.1")
    if not password and not local:
        raise SystemExit("Set SPLITSY_SEED_PASSWORD to seed a database that is not local.")
    engine = create_engine()
    async with async_sessionmaker(engine, expire_on_commit=False)() as db:
        added = await seed(db, password or DEFAULT_PASSWORD)
    await engine.dispose()
    print("Seeded the demo data." if added else "The database already has users; nothing to do.")


if __name__ == "__main__":
    asyncio.run(main())
