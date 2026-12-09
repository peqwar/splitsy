from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response

from ..auth import CurrentSession, GroupSession, StoreDep
from ..ledger import compute_shares, is_valid_percents
from ..models import (
    Expense,
    ExpenseInput,
    MemberBalance,
    NewExpense,
    NewTransfer,
    Session,
)
from ..store import Store, new_id, utcnow
from .common import NOT_FOUND, UNAUTHORIZED

router = APIRouter(tags=["ledger"], responses=UNAUTHORIZED | NOT_FOUND)


async def _materialize(
    store: Store, session: Session, data: NewExpense | NewTransfer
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

    category = await store.get_category(session.group.id, data.category_id)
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


async def _find(
    store: Store, session: Session, expense_id: str, *, include_deleted: bool = False
) -> Expense:
    expense = await store.get_expense(session.group.id, expense_id, include_deleted=include_deleted)
    if expense is None:
        raise HTTPException(404, "Expense not found.")
    return expense


@router.get("/groups/{groupId}/balance")
async def get_balance(session: GroupSession, store: StoreDep) -> list[MemberBalance]:
    net = await store.net_balances(session.group.id)
    return [
        MemberBalance(member_id=m.id, net_cents=net.get(m.id, 0)) for m in session.group.members
    ]


@router.get("/groups/{groupId}/expenses")
async def list_expenses(
    session: GroupSession,
    store: StoreDep,
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: date | None = None,
    category: str | None = None,
    paid_by: str | None = None,
    limit: Annotated[int | None, Query(ge=1)] = None,
) -> list[Expense]:
    return await store.list_expenses(
        session.group.id, from_=from_, to=to, category_id=category, paid_by=paid_by, limit=limit
    )


@router.post("/groups/{groupId}/expenses", status_code=201)
async def create_expense(data: ExpenseInput, session: GroupSession, store: StoreDep) -> Expense:
    now = utcnow()
    return await store.add_expense(
        Expense(
            id=new_id(),
            group_id=session.group.id,
            source="pwa",
            created_by=session.user.id,
            created_at=now,
            updated_at=now,
            **await _materialize(store, session, data),
        )
    )


@router.get("/expenses/{expenseId}")
async def get_expense(expenseId: str, session: CurrentSession, store: StoreDep) -> Expense:  # noqa: N803
    return await _find(store, session, expenseId)


@router.patch("/expenses/{expenseId}")
async def update_expense(
    expenseId: str,  # noqa: N803
    data: ExpenseInput,
    session: CurrentSession,
    store: StoreDep,
) -> Expense:
    expense = await _find(store, session, expenseId)
    if data.kind != expense.kind:
        raise HTTPException(422, "An entry's kind can't change.")
    changes = await _materialize(store, session, data) | {"updated_at": utcnow()}
    return await store.update_expense(expense.model_copy(update=changes))


@router.delete("/expenses/{expenseId}", status_code=204)
async def delete_expense(expenseId: str, session: CurrentSession, store: StoreDep) -> Response:  # noqa: N803
    await _find(store, session, expenseId)
    await store.set_deleted(expenseId, True)
    return Response(status_code=204)


@router.post("/expenses/{expenseId}/restore")
async def restore_expense(expenseId: str, session: CurrentSession, store: StoreDep) -> Expense:  # noqa: N803
    expense = await _find(store, session, expenseId, include_deleted=True)
    await store.set_deleted(expenseId, False)
    return expense
