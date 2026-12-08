import { toISODate } from '../lib/dates';
import { computeShares, transferShares } from '../lib/split';
import type { Category, DemoAccount, Expense, Group, Percents, User } from './types';

export interface StoredExpense extends Expense {
  deletedAt: string | null;
}

export interface MockState {
  version: 1;
  allowlist: string[];
  users: User[];
  group: Group;
  categories: Category[];
  expenses: StoredExpense[];
  session: { userId: string; expiresAt: string } | null;
}

export const GROUP_ID = 'g-couple';
export const ALEX = 'm-alex';
export const SAM = 'm-sam';
const MEMBER_IDS = [ALEX, SAM];

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { email: 'alex@example.com', name: 'Alex', allowlisted: true },
  { email: 'sam@example.com', name: 'Sam', allowlisted: true },
  { email: 'jordan@example.com', name: 'Jordan', allowlisted: false },
];

const split = (alex: number): Percents => ({ [ALEX]: alex, [SAM]: 100 - alex });

const CATEGORIES: Array<[id: string, name: string, alexPct: number]> = [
  ['c-general', 'General', 50],
  ['c-groceries', 'Groceries', 60],
  ['c-rent', 'Rent', 50],
  ['c-dining', 'Dining out', 50],
  ['c-transport', 'Transport', 50],
  ['c-utilities', 'Utilities', 50],
];

type Row =
  | [daysAgo: number, description: string, categoryId: string, paidBy: string, cents: number, override?: Percents]
  | [daysAgo: number, 'transfer', from: string, to: string, cents: number];

const EXPENSES: Row[] = [
  [1, 'Weekly groceries', 'c-groceries', ALEX, 8642],
  [2, 'Dinner at the Italian place', 'c-dining', SAM, 5400],
  [4, 'Taxi to the airport', 'c-transport', ALEX, 1850],
  [6, 'Electricity bill', 'c-utilities', SAM, 4210],
  [9, 'Farmers market', 'c-groceries', SAM, 2375],
  [12, 'Running shoes for Sam', 'c-general', ALEX, 12000, split(0)],
  [16, 'Rent', 'c-rent', ALEX, 90000],
  [20, 'transfer', SAM, ALEX, 20000],
  [24, 'Weekly groceries', 'c-groceries', ALEX, 7120],
  [31, 'Internet', 'c-utilities', ALEX, 3500],
  [38, 'Brunch', 'c-dining', SAM, 3260],
  [45, 'Rent', 'c-rent', ALEX, 90000],
  [52, 'Weekly groceries', 'c-groceries', SAM, 6890],
  [60, 'Concert tickets', 'c-general', SAM, 15000, split(70)],
  [75, 'Rent', 'c-rent', ALEX, 90000],
];

export function createSeedState(now: Date, options: { withExpenses?: boolean } = {}): MockState {
  const { withExpenses = true } = options;
  const createdAt = now.toISOString();

  const users: User[] = [
    { id: 'u-alex', email: 'alex@example.com', name: 'Alex' },
    { id: 'u-sam', email: 'sam@example.com', name: 'Sam' },
  ];

  const categories: Category[] = CATEGORIES.map(([id, name, alexPct]) => ({
    id,
    groupId: GROUP_ID,
    name,
    defaultSplit: split(alexPct),
    archived: false,
  }));

  const expenses: StoredExpense[] = (withExpenses ? EXPENSES : []).map((row, i) => {
    const date = new Date(now);
    date.setDate(date.getDate() - row[0]);
    const base = {
      id: `e-seed-${i + 1}`,
      groupId: GROUP_ID,
      occurredOn: toISODate(date),
      source: 'pwa' as const,
      createdBy: 'u-alex',
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
    if (row[1] === 'transfer') {
      const [, , from, to, cents] = row;
      return {
        ...base,
        kind: 'transfer',
        amountCents: cents,
        description: 'Transfer',
        categoryId: null,
        paidBy: from,
        splitOverridden: false,
        shares: transferShares(cents, to),
      };
    }
    const [, description, categoryId, paidBy, cents, override] = row;
    const percents = override ?? categories.find((c) => c.id === categoryId)!.defaultSplit;
    return {
      ...base,
      kind: 'expense',
      amountCents: cents,
      description,
      categoryId,
      paidBy,
      splitOverridden: override !== undefined,
      shares: computeShares(cents, percents, paidBy, MEMBER_IDS),
    };
  });

  return {
    version: 1,
    allowlist: ['alex@example.com', 'sam@example.com'],
    users,
    group: {
      id: GROUP_ID,
      name: 'Alex & Sam',
      members: [
        { id: ALEX, userId: 'u-alex', displayName: 'Alex' },
        { id: SAM, userId: 'u-sam', displayName: 'Sam' },
      ],
    },
    categories,
    expenses,
    session: null,
  };
}
