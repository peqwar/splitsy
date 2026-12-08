from fastapi import APIRouter, HTTPException

from ..auth import GroupSession, Store
from ..ledger import is_valid_percents
from ..models import Category, CategoryInput, CategoryPatch, Percents, Session
from ..store import new_id
from .common import NOT_FOUND, UNAUTHORIZED

router = APIRouter(tags=["categories"], responses=UNAUTHORIZED | NOT_FOUND)


def _check_split(percents: Percents, session: Session) -> None:
    if not is_valid_percents(percents, [m.id for m in session.group.members]):
        raise HTTPException(422, "Split percentages must be whole numbers that add up to 100.")


@router.get("/groups/{groupId}/categories")
async def list_categories(session: GroupSession, store: Store) -> list[Category]:
    return store.list_categories(session.group.id)


@router.post("/groups/{groupId}/categories", status_code=201)
async def create_category(data: CategoryInput, session: GroupSession, store: Store) -> Category:
    _check_split(data.default_split, session)
    return store.save_category(
        Category(
            id=new_id(),
            group_id=session.group.id,
            name=data.name,
            default_split=data.default_split,
            archived=False,
        )
    )


@router.patch("/groups/{groupId}/categories/{categoryId}")
async def update_category(
    categoryId: str,  # noqa: N803
    patch: CategoryPatch,
    session: GroupSession,
    store: Store,
) -> Category:
    category = store.get_category(session.group.id, categoryId)
    if category is None:
        raise HTTPException(404, "Category not found.")
    if patch.default_split is not None:
        _check_split(patch.default_split, session)
    return store.save_category(category.model_copy(update=patch.model_dump(exclude_unset=True)))
