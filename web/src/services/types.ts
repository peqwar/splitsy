/**
 * Domain types shared by the UI and every Backend implementation.
 *
 * Wire contract with the FastAPI backend: JSON in camelCase, money as integer
 * cents (`amountCents`, `shares`), dates as YYYY-MM-DD. On the Python side this is
 * Pydantic with `alias_generator=to_camel`; the DB keeps numeric(12,2).
 */

/** memberId -> whole percent (0–100); the values add up to 100. */
export type Percents = Record<string, number>;

/** memberId -> share in integer cents; the values add up to the expense amount. */
export type Shares = Record<string, number>;

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Member {
  id: string;
  /** null for non-user members of v4 trip groups */
  userId: string | null;
  displayName: string;
}

export interface Group {
  id: string;
  name: string;
  members: Member[];
}

/** What GET /me returns: the user, their default (couple) group and their member id in it. */
export interface Session {
  user: User;
  group: Group;
  memberId: string;
}

export interface Category {
  id: string;
  groupId: string;
  name: string;
  defaultSplit: Percents;
  archived: boolean;
}

export type ExpenseKind = 'expense' | 'transfer';
export type ExpenseSource = 'pwa' | 'wallet' | 'mcp';

export interface Expense {
  id: string;
  groupId: string;
  kind: ExpenseKind;
  amountCents: number;
  description: string;
  /** null for transfers */
  categoryId: string | null;
  /** member who paid (for a transfer: the sender) */
  paidBy: string;
  occurredOn: string;
  splitOverridden: boolean;
  source: ExpenseSource;
  /** materialized at save time; for a transfer: { [receiver]: amount } */
  shares: Shares;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type SplitChoice = { type: 'default' } | { type: 'percent'; percents: Percents };

export type ExpenseInput =
  | {
      kind: 'expense';
      amountCents: number;
      description: string;
      categoryId: string;
      paidBy: string;
      occurredOn: string;
      split: SplitChoice;
    }
  | {
      kind: 'transfer';
      amountCents: number;
      description: string;
      /** sender */
      paidBy: string;
      /** receiver */
      to: string;
      occurredOn: string;
    };

/** All filters combine with AND. Dates are inclusive. */
export interface ExpenseFilters {
  from?: string;
  to?: string;
  categoryId?: string;
  paidBy?: string;
  limit?: number;
}

export interface MemberBalance {
  memberId: string;
  netCents: number;
}

export interface CategoryInput {
  name: string;
  defaultSplit: Percents;
}

export interface CategoryPatch {
  name?: string;
  defaultSplit?: Percents;
  archived?: boolean;
}

/** Accounts offered on the sign-in screen by the mock (stand-ins for Google accounts). */
export interface DemoAccount {
  email: string;
  name: string;
  allowlisted: boolean;
}
