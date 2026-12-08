"""Database tables (plan §5). Column types that differ between databases are handled here."""

from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    MetaData,
    Numeric,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship
from sqlalchemy.orm.collections import attribute_keyed_dict


class Money(TypeDecorator):
    """Integer cents in Python; numeric(12,2) in PostgreSQL.

    SQLite has no exact decimal type (it would use floats), so it stores the cents.
    """

    impl = Numeric(12, 2)
    cache_ok = True

    def load_dialect_impl(self, dialect):
        impl = BigInteger() if dialect.name == "sqlite" else Numeric(12, 2)
        return dialect.type_descriptor(impl)

    def process_bind_param(self, value, dialect):
        if value is None or dialect.name == "sqlite":
            return value
        return Decimal(value).scaleb(-2)

    def process_result_value(self, value, dialect):
        if value is None or dialect.name == "sqlite":
            return value
        return int(value.scaleb(2))


class UTCDateTime(TypeDecorator):
    """Timezone-aware UTC. SQLite drops the timezone, so it is put back on the way out."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_result_value(self, value, dialect):
        if value is not None and value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value


Id = Uuid(as_uuid=False)


class Base(DeclarativeBase):
    # Predictable constraint names, so later migrations can refer to them on any database.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


class UserRow(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(Id, primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(Text)
    password_hash: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)


class TokenRow(Base):
    __tablename__ = "tokens"

    #: SHA-256 of the bearer token, never the token itself
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)


class GroupRow(Base):
    __tablename__ = "groups"

    id: Mapped[str] = mapped_column(Id, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    is_default: Mapped[bool]
    share_token: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)


class MemberRow(Base):
    __tablename__ = "group_members"

    id: Mapped[str] = mapped_column(Id, primary_key=True)
    group_id: Mapped[str] = mapped_column(ForeignKey("groups.id"), index=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    display_name: Mapped[str] = mapped_column(Text)
    position: Mapped[int]


class CategoryRow(Base):
    __tablename__ = "categories"

    id: Mapped[str] = mapped_column(Id, primary_key=True)
    group_id: Mapped[str] = mapped_column(ForeignKey("groups.id"), index=True)
    name: Mapped[str] = mapped_column(Text)
    default_split: Mapped[dict] = mapped_column(JSON().with_variant(JSONB(), "postgresql"))
    archived: Mapped[bool]
    #: creation order
    position: Mapped[int]


class ShareRow(Base):
    __tablename__ = "expense_shares"

    expense_id: Mapped[str] = mapped_column(
        ForeignKey("expenses.id", ondelete="CASCADE"), primary_key=True
    )
    member_id: Mapped[str] = mapped_column(ForeignKey("group_members.id"), primary_key=True)
    share_amount: Mapped[int] = mapped_column(Money)


class ExpenseRow(Base):
    __tablename__ = "expenses"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("kind IN ('expense', 'transfer')", name="kind"),
        CheckConstraint("source IN ('pwa', 'wallet', 'mcp')", name="source"),
        UniqueConstraint("source", "external_id", name="uq_expenses_source_external_id"),
    )

    id: Mapped[str] = mapped_column(Id, primary_key=True)
    group_id: Mapped[str] = mapped_column(ForeignKey("groups.id"), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    amount: Mapped[int] = mapped_column(Money)
    description: Mapped[str] = mapped_column(Text)
    category_id: Mapped[str | None] = mapped_column(ForeignKey("categories.id"))
    paid_by: Mapped[str] = mapped_column(ForeignKey("group_members.id"))
    occurred_on: Mapped[date]
    split_overridden: Mapped[bool]
    source: Mapped[str] = mapped_column(String(16))
    external_id: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime)
    deleted_at: Mapped[datetime | None] = mapped_column(UTCDateTime)

    shares: Mapped[dict[str, ShareRow]] = relationship(
        collection_class=attribute_keyed_dict("member_id"),
        cascade="all, delete-orphan",
        lazy="selectin",
    )
