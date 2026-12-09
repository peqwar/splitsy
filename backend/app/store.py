"""All database access. Routers only use these methods and get Pydantic models back."""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Category, Expense, Group, Member
from .tables import CategoryRow, ExpenseRow, GroupRow, MemberRow, ShareRow, TokenRow, UserRow

_last_timestamp = datetime.min.replace(tzinfo=UTC)


def new_id() -> str:
    return str(uuid4())


def utcnow() -> datetime:
    """Strictly increasing, so "newest first" holds even when the OS clock is coarse."""
    global _last_timestamp
    _last_timestamp = max(datetime.now(UTC), _last_timestamp + timedelta(microseconds=1))
    return _last_timestamp


def _is_id(value: str) -> bool:
    """Ids come from URLs. PostgreSQL errors on a malformed uuid, SQLite doesn't."""
    try:
        return str(UUID(value)) == value
    except ValueError:
        return False


def _category(row: CategoryRow) -> Category:
    return Category(
        id=row.id,
        group_id=row.group_id,
        name=row.name,
        default_split=row.default_split,
        archived=row.archived,
    )


def _expense(row: ExpenseRow) -> Expense:
    return Expense(
        id=row.id,
        group_id=row.group_id,
        kind=row.kind,
        amount_cents=row.amount,
        description=row.description,
        category_id=row.category_id,
        paid_by=row.paid_by,
        occurred_on=row.occurred_on,
        split_overridden=row.split_overridden,
        source=row.source,
        shares={member_id: s.share_amount for member_id, s in row.shares.items()},
        created_by=row.created_by,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


@dataclass
class Store:
    db: AsyncSession

    # users and tokens
    async def user_by_email(self, email: str) -> UserRow | None:
        wanted = email.strip().lower()
        return await self.db.scalar(select(UserRow).where(UserRow.email == wanted))

    async def add_token(self, token_hash: str, user_id: str, expires_at: datetime) -> None:
        await self.db.execute(
            delete(TokenRow).where(TokenRow.user_id == user_id, TokenRow.expires_at <= utcnow())
        )
        self.db.add(TokenRow(token_hash=token_hash, user_id=user_id, expires_at=expires_at))
        await self.db.commit()

    async def delete_token(self, token_hash: str) -> None:
        await self.db.execute(delete(TokenRow).where(TokenRow.token_hash == token_hash))
        await self.db.commit()

    async def user_by_token(self, token_hash: str) -> UserRow | None:
        return await self.db.scalar(
            select(UserRow)
            .join(TokenRow, TokenRow.user_id == UserRow.id)
            .where(TokenRow.token_hash == token_hash, TokenRow.expires_at > utcnow())
        )

    # group
    async def default_group_for(self, user_id: str) -> Group | None:
        group = await self.db.scalar(
            select(GroupRow)
            .join(MemberRow, MemberRow.group_id == GroupRow.id)
            .where(MemberRow.user_id == user_id, GroupRow.is_default)
        )
        if group is None:
            return None
        members = await self.db.scalars(
            select(MemberRow).where(MemberRow.group_id == group.id).order_by(MemberRow.position)
        )
        return Group(
            id=group.id,
            name=group.name,
            members=[
                Member(id=m.id, user_id=m.user_id, display_name=m.display_name) for m in members
            ],
        )

    # categories
    async def list_categories(self, group_id: str) -> list[Category]:
        rows = await self.db.scalars(
            select(CategoryRow)
            .where(CategoryRow.group_id == group_id)
            .order_by(CategoryRow.position)
        )
        return [_category(r) for r in rows]

    async def get_category(self, group_id: str, category_id: str) -> Category | None:
        if not _is_id(category_id):
            return None
        row = await self.db.get(CategoryRow, category_id)
        return _category(row) if row and row.group_id == group_id else None

    async def add_category(self, category: Category) -> Category:
        last = await self.db.scalar(
            select(func.max(CategoryRow.position)).where(CategoryRow.group_id == category.group_id)
        )
        self.db.add(CategoryRow(**category.model_dump(), position=(last or 0) + 1))
        await self.db.commit()
        return category

    async def update_category(self, category: Category) -> Category:
        row = await self.db.get_one(CategoryRow, category.id)
        row.name = category.name
        row.default_split = category.default_split
        row.archived = category.archived
        await self.db.commit()
        return category

    # expenses
    async def list_expenses(
        self,
        group_id: str,
        *,
        from_: date | None = None,
        to: date | None = None,
        category_id: str | None = None,
        paid_by: str | None = None,
        limit: int | None = None,
    ) -> list[Expense]:
        """Not deleted, newest first. Filters combine with AND."""
        if any(value is not None and not _is_id(value) for value in (category_id, paid_by)):
            return []
        query = select(ExpenseRow).where(
            ExpenseRow.group_id == group_id, ExpenseRow.deleted_at.is_(None)
        )
        if from_ is not None:
            query = query.where(ExpenseRow.occurred_on >= from_)
        if to is not None:
            query = query.where(ExpenseRow.occurred_on <= to)
        if category_id is not None:
            query = query.where(ExpenseRow.category_id == category_id)
        if paid_by is not None:
            query = query.where(ExpenseRow.paid_by == paid_by)
        query = query.order_by(ExpenseRow.occurred_on.desc(), ExpenseRow.created_at.desc())
        return [
            _expense(r)
            for r in await self.db.scalars(
                query.limit(None if limit is None else min(limit, 2**31 - 1))
            )
        ]

    async def get_expense(
        self, group_id: str, expense_id: str, *, include_deleted: bool = False
    ) -> Expense | None:
        if not _is_id(expense_id):
            return None
        row = await self.db.get(ExpenseRow, expense_id)
        if row is None or row.group_id != group_id or (row.deleted_at and not include_deleted):
            return None
        return _expense(row)

    async def add_expense(self, expense: Expense) -> Expense:
        fields = expense.model_dump(exclude={"amount_cents", "shares"})
        self.db.add(
            ExpenseRow(
                **fields,
                amount=expense.amount_cents,
                shares={
                    member_id: ShareRow(member_id=member_id, share_amount=amount)
                    for member_id, amount in expense.shares.items()
                },
            )
        )
        await self.db.commit()
        return expense

    async def update_expense(self, expense: Expense) -> Expense:
        row = await self.db.get_one(ExpenseRow, expense.id)
        row.amount = expense.amount_cents
        row.description = expense.description
        row.category_id = expense.category_id
        row.paid_by = expense.paid_by
        row.occurred_on = expense.occurred_on
        row.split_overridden = expense.split_overridden
        row.updated_at = expense.updated_at
        # Change share rows in place: deleting and re-adding the same key would collide.
        for member_id in set(row.shares) - set(expense.shares):
            del row.shares[member_id]
        for member_id, amount in expense.shares.items():
            if member_id in row.shares:
                row.shares[member_id].share_amount = amount
            else:
                row.shares[member_id] = ShareRow(member_id=member_id, share_amount=amount)
        await self.db.commit()
        return expense

    async def set_deleted(self, expense_id: str, deleted: bool) -> None:
        row = await self.db.get_one(ExpenseRow, expense_id)
        row.deleted_at = utcnow() if deleted else None
        await self.db.commit()

    async def net_balances(self, group_id: str) -> dict[str, int]:
        """Sum paid minus sum of shares per member, computed by the database."""
        active = (ExpenseRow.group_id == group_id, ExpenseRow.deleted_at.is_(None))
        paid = await self.db.execute(
            select(ExpenseRow.paid_by, func.sum(ExpenseRow.amount))
            .where(*active)
            .group_by(ExpenseRow.paid_by)
        )
        owed = await self.db.execute(
            select(ShareRow.member_id, func.sum(ShareRow.share_amount))
            .join(ExpenseRow, ExpenseRow.id == ShareRow.expense_id)
            .where(*active)
            .group_by(ShareRow.member_id)
        )
        net: dict[str, int] = {}
        for member_id, total in paid:
            net[member_id] = total
        for member_id, total in owed:
            net[member_id] = net.get(member_id, 0) - total
        return net
