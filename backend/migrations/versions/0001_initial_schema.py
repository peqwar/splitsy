"""Initial schema (plan §5), plus bearer tokens

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

ID = sa.Uuid(as_uuid=False)
MONEY = sa.Numeric(12, 2).with_variant(sa.BigInteger(), "sqlite")  # cents on SQLite
TIMESTAMP = sa.DateTime(timezone=True)
JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def column(name: str, type_, nullable: bool = False) -> sa.Column:
    return sa.Column(name, type_, nullable=nullable)


def foreign_key(table: str, name: str, target: str, **options) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [name], [f"{target}.id"], name=f"fk_{table}_{name}_{target}", **options
    )


def upgrade() -> None:
    op.create_table(
        "users",
        column("id", ID),
        column("email", sa.String(254)),
        column("name", sa.Text()),
        column("password_hash", sa.Text()),
        column("created_at", TIMESTAMP),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )
    op.create_table(
        "groups",
        column("id", ID),
        column("name", sa.Text()),
        column("is_default", sa.Boolean()),
        column("share_token", sa.Text(), nullable=True),
        column("created_at", TIMESTAMP),
        sa.PrimaryKeyConstraint("id", name="pk_groups"),
    )
    op.create_table(
        "tokens",
        column("token_hash", sa.String(64)),
        column("user_id", ID),
        column("expires_at", TIMESTAMP),
        foreign_key("tokens", "user_id", "users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("token_hash", name="pk_tokens"),
    )
    op.create_index("ix_tokens_user_id", "tokens", ["user_id"])
    op.create_table(
        "group_members",
        column("id", ID),
        column("group_id", ID),
        column("user_id", ID, nullable=True),
        column("display_name", sa.Text()),
        column("position", sa.Integer()),
        foreign_key("group_members", "group_id", "groups"),
        foreign_key("group_members", "user_id", "users"),
        sa.PrimaryKeyConstraint("id", name="pk_group_members"),
    )
    op.create_index("ix_group_members_group_id", "group_members", ["group_id"])
    op.create_table(
        "categories",
        column("id", ID),
        column("group_id", ID),
        column("name", sa.Text()),
        column("default_split", JSON),
        column("archived", sa.Boolean()),
        column("position", sa.Integer()),
        foreign_key("categories", "group_id", "groups"),
        sa.PrimaryKeyConstraint("id", name="pk_categories"),
    )
    op.create_index("ix_categories_group_id", "categories", ["group_id"])
    op.create_table(
        "expenses",
        column("id", ID),
        column("group_id", ID),
        column("kind", sa.String(16)),
        column("amount", MONEY),
        column("description", sa.Text()),
        column("category_id", ID, nullable=True),
        column("paid_by", ID),
        column("occurred_on", sa.Date()),
        column("split_overridden", sa.Boolean()),
        column("source", sa.String(16)),
        column("external_id", sa.Text(), nullable=True),
        column("created_by", ID),
        column("created_at", TIMESTAMP),
        column("updated_at", TIMESTAMP),
        column("deleted_at", TIMESTAMP, nullable=True),
        sa.CheckConstraint("amount > 0", name=op.f("ck_expenses_amount_positive")),
        sa.CheckConstraint("kind IN ('expense', 'transfer')", name=op.f("ck_expenses_kind")),
        sa.CheckConstraint("source IN ('pwa', 'wallet', 'mcp')", name=op.f("ck_expenses_source")),
        foreign_key("expenses", "group_id", "groups"),
        foreign_key("expenses", "category_id", "categories"),
        sa.ForeignKeyConstraint(
            ["paid_by"], ["group_members.id"], name="fk_expenses_paid_by_group_members"
        ),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name="fk_expenses_created_by_users"),
        sa.PrimaryKeyConstraint("id", name="pk_expenses"),
        sa.UniqueConstraint("source", "external_id", name="uq_expenses_source_external_id"),
    )
    op.create_index("ix_expenses_group_id", "expenses", ["group_id"])
    op.create_table(
        "expense_shares",
        column("expense_id", ID),
        column("member_id", ID),
        column("share_amount", MONEY),
        foreign_key("expense_shares", "expense_id", "expenses", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["member_id"], ["group_members.id"], name="fk_expense_shares_member_id_group_members"
        ),
        sa.PrimaryKeyConstraint("expense_id", "member_id", name="pk_expense_shares"),
    )


def downgrade() -> None:
    for table in (
        "expense_shares",
        "expenses",
        "categories",
        "group_members",
        "tokens",
        "groups",
        "users",
    ):
        op.drop_table(table)
