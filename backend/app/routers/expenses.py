from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response

from ..auth import CurrentSession, GroupSession, Store
from ..ledger import compute_shares, is_valid_percents, net_balances
from ..models import (
    Expense,
    ExpenseInput,
    MemberBalance,
    NewExpense,
    NewTransfer,
    Session,
)
from ..store import MemoryStore, new_id, utcnow
from .common import NOT_FOUND, UNAUTHORIZED

router = APIRouter(tags=["ledger"], responses=UNAUTHORIZED | NOT_FOUND)


def _materialize(
    store: MemoryStore, session: Session, data: NewExpense | NewTransfer
) -> dict[str, object]:
    """Checks the input against the group and computes the shares to store."""
    member_ids = [m.id for m in session.group.members]
    if data.paid_by not in member_ids:
        raise HTTPException(422, "Payer must be a member of the group.")

    fields: dict[str, object] = {
        "kind": data.kind,
        "amount_cents": data.amount_cents,
        "paid_by": data.paid_by,
        "occurred_on": data.occurred_on,
    }

    if isinstance(data, NewTransfer):
        if data.to not in member_ids or data.to == data.paid_by:
            raise HTTPException(422, "A transfer goes to the other member.")
        return fields | {
            "description": data.description or "Transfer",
            "category_id": None,
            "split_overridden": False,
            "shares": {data.to: data.amount_cents},
        }

    category = store.get_category(session.group.id, data.category_id)
    if category is None:
        raise HTTPException(422, "Unknown category.")
    overridden = data.split.type == "percent"
    percents = data.split.percents if overridden else category.default_split
    if not is_valid_percents(percents, member_ids):
        raise HTTPException(422, "Split percentages must be whole numbers that add up to 100.")
    return fields | {
        "description": data.description,
        "category_id": category.id,
        "split_overridden": overridden,
        "shares": compute_shares(data.amount_cents, percents, data.paid_by, member_ids),
    }


def _find(
    store: MemoryStore, session: Session, expense_id: str, *, include_deleted: bool = False
) -> Expense:
    expense = store.get_expense(expense_id, include_deleted=include_deleted)
    if expense is None or expense.group_id != session.group.id:
        raise HTTPException(404, "Expense not found.")
    return expense


@router.get("/groups/{groupId}/balance")
async def get_balance(session: GroupSession, store: Store) -> list[MemberBalance]:
    member_ids = [m.id for m in session.group.members]
    net = net_balances(store.active_expenses(session.group.id), member_ids)
    return [MemberBalance(member_id=m, net_cents=net[m]) for m in member_ids]


@router.get("/groups/{groupId}/expenses")
async def list_expenses(
    session: GroupSession,
    store: Store,
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: date | None = None,
    category: str | None = None,
    paid_by: str | None = None,
    limit: Annotated[int | None, Query(ge=1)] = None,
) -> list[Expense]:
    rows = [
        e
        # reversed, so entries with identical timestamps still come out newest first
        for e in reversed(store.active_expenses(session.group.id))
        if (from_ is None or e.occurred_on >= from_)
        and (to is None or e.occurred_on <= to)
        and (category is None or e.category_id == category)
        and (paid_by is None or e.paid_by == paid_by)
    ]
    rows.sort(key=lambda e: (e.occurred_on, e.created_at), reverse=True)
    return rows[:limit]


@router.post("/groups/{groupId}/expenses", status_code=201)
async def create_expense(data: ExpenseInput, session: GroupSession, store: Store) -> Expense:
    now = utcnow()
    return store.add_expense(
        Expense(
            id=new_id(),
            group_id=session.group.id,
            source="pwa",
            created_by=session.user.id,
            created_at=now,
            updated_at=now,
            **_materialize(store, session, data),
        )
    )


@router.get("/expenses/{expenseId}")
async def get_expense(expenseId: str, session: CurrentSession, store: Store) -> Expense:  # noqa: N803
    return _find(store, session, expenseId)


@router.patch("/expenses/{expenseId}")
async def update_expense(
    expenseId: str,  # noqa: N803
    data: ExpenseInput,
    session: CurrentSession,
    store: Store,
) -> Expense:
    expense = _find(store, session, expenseId)
    if data.kind != expense.kind:
        raise HTTPException(422, "An entry's kind can't change.")
    changes = _materialize(store, session, data) | {"updated_at": utcnow()}
    return store.replace_expense(expense.model_copy(update=changes))


@router.delete("/expenses/{expenseId}", status_code=204)
async def delete_expense(expenseId: str, session: CurrentSession, store: Store) -> Response:  # noqa: N803
    _find(store, session, expenseId)
    store.set_deleted(expenseId, True)
    return Response(status_code=204)


@router.post("/expenses/{expenseId}/restore")
async def restore_expense(expenseId: str, session: CurrentSession, store: Store) -> Expense:  # noqa: N803
    expense = _find(store, session, expenseId, include_deleted=True)
    store.set_deleted(expenseId, False)
    return expense
