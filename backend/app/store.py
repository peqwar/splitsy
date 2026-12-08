"""In-memory store. Everything is lost on restart.

Routers only use the methods below, so a database-backed store can replace this one.
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import uuid4

from .models import Category, Expense, Group


def new_id() -> str:
    return str(uuid4())


def utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class UserRecord:
    id: str
    email: str
    name: str
    password_hash: str


@dataclass
class TokenRecord:
    user_id: str
    expires_at: datetime


@dataclass
class ExpenseRecord:
    expense: Expense
    deleted: bool = False


@dataclass
class MemoryStore:
    group: Group
    users: dict[str, UserRecord] = field(default_factory=dict)
    #: keyed by the SHA-256 of the token, never the token itself
    tokens: dict[str, TokenRecord] = field(default_factory=dict)
    # dicts keep insertion order, which is the creation order
    categories: dict[str, Category] = field(default_factory=dict)
    expenses: dict[str, ExpenseRecord] = field(default_factory=dict)

    # users
    def add_user(self, user: UserRecord) -> None:
        self.users[user.id] = user

    def user_by_email(self, email: str) -> UserRecord | None:
        wanted = email.strip().lower()
        return next((u for u in self.users.values() if u.email == wanted), None)

    # categories
    def save_category(self, category: Category) -> Category:
        self.categories[category.id] = category
        return category

    def list_categories(self, group_id: str) -> list[Category]:
        return [c for c in self.categories.values() if c.group_id == group_id]

    def get_category(self, group_id: str, category_id: str) -> Category | None:
        category = self.categories.get(category_id)
        return category if category and category.group_id == group_id else None

    # expenses
    def add_expense(self, expense: Expense) -> Expense:
        self.expenses[expense.id] = ExpenseRecord(expense)
        return expense

    def replace_expense(self, expense: Expense) -> Expense:
        self.expenses[expense.id].expense = expense
        return expense

    def get_expense(self, expense_id: str, *, include_deleted: bool = False) -> Expense | None:
        record = self.expenses.get(expense_id)
        if record is None or (record.deleted and not include_deleted):
            return None
        return record.expense

    def set_deleted(self, expense_id: str, deleted: bool) -> None:
        self.expenses[expense_id].deleted = deleted

    def active_expenses(self, group_id: str) -> list[Expense]:
        """Not deleted, in creation order."""
        return [
            r.expense
            for r in self.expenses.values()
            if not r.deleted and r.expense.group_id == group_id
        ]
