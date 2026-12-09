"""Request and response schemas, mirroring openapi.yaml (camelCase on the wire)."""

import re
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)
from pydantic.alias_generators import to_camel

MAX_CENTS = 999_999_999_999  # largest value that fits in numeric(12,2)


def _iso_date_string(value: object) -> object:
    """Only YYYY-MM-DD: Pydantic alone would also take timestamps and datetimes."""
    if isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return value
    if type(value) is date:
        return value
    raise ValueError("Date must be YYYY-MM-DD")


IsoDate = Annotated[date, BeforeValidator(_iso_date_string)]
AmountCents = Annotated[int, Field(strict=True, ge=1, le=MAX_CENTS)]
Percent = Annotated[int, Field(strict=True, ge=0, le=100)]
Percents = dict[str, Percent]
Shares = dict[str, int]
NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Trimmed = Annotated[str, StringConstraints(strip_whitespace=True)]
Kind = Literal["expense", "transfer"]


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


# --- auth and session ---


class Credentials(ApiModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class User(ApiModel):
    id: str
    email: str
    name: str


class Member(ApiModel):
    id: str
    user_id: str | None
    display_name: str


class Group(ApiModel):
    id: str
    name: str
    members: list[Member]


class Session(ApiModel):
    user: User
    group: Group
    member_id: str


class LoginResult(ApiModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    session: Session


# --- categories ---


class Category(ApiModel):
    id: str
    group_id: str
    name: str
    default_split: Percents
    archived: bool


class CategoryInput(ApiModel):
    name: NonBlank
    default_split: Percents


class CategoryPatch(ApiModel):
    """Partial update: only the fields that were sent are applied."""

    name: NonBlank | None = None
    default_split: Percents | None = None
    archived: bool | None = None

    @field_validator("name", "default_split", "archived", mode="before")
    @classmethod
    def not_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("Omit the field instead of sending null")
        return value


# --- ledger ---


class DefaultSplit(ApiModel):
    type: Literal["default"]


class PercentSplit(ApiModel):
    type: Literal["percent"]
    percents: Percents


SplitChoice = Annotated[DefaultSplit | PercentSplit, Field(discriminator="type")]


class NewExpense(ApiModel):
    kind: Literal["expense"]
    amount_cents: AmountCents
    description: NonBlank
    category_id: str
    paid_by: str
    occurred_on: IsoDate
    split: SplitChoice


class NewTransfer(ApiModel):
    kind: Literal["transfer"]
    amount_cents: AmountCents
    description: Trimmed
    paid_by: str
    to: str
    occurred_on: IsoDate


ExpenseInput = Annotated[NewExpense | NewTransfer, Field(discriminator="kind")]


class Expense(ApiModel):
    id: str
    group_id: str
    kind: Kind
    amount_cents: int
    description: str
    category_id: str | None
    paid_by: str
    occurred_on: date
    split_overridden: bool
    source: Literal["pwa", "wallet", "mcp"]
    shares: Shares
    created_by: str
    created_at: datetime
    updated_at: datetime


class MemberBalance(ApiModel):
    member_id: str
    net_cents: int


class Error(ApiModel):
    detail: str
