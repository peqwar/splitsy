import { computeNetBalances } from '../lib/balance';
import { isISODate } from '../lib/dates';
import { MAX_CENTS } from '../lib/money';
import { computeShares, isValidPercents, transferShares } from '../lib/split';
import { BackendError, type Backend } from './backend';
import { createSeedState, DEMO_ACCOUNTS, type MockState, type StoredExpense } from './mockSeed';
import type { Category, Expense, ExpenseInput, Session } from './types';

export const MOCK_STORAGE_KEY = 'splitsy.mock.v1';
const SESSION_DAYS = 30;

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface MockBackendOptions {
  /** Where to persist state between reloads (localStorage in the app). null = memory only. */
  storage?: KeyValueStore | null;
  /** Fake network delay per call, in ms. */
  latencyMs?: number;
  now?: () => Date;
  newId?: () => string;
  /** Seed the ledger with demo expenses (default true). Categories are always seeded. */
  withDemoExpenses?: boolean;
  /** Start already signed in as this email (handy in tests). */
  signedInAs?: string;
}

/**
 * In-browser fake of the FastAPI backend. It enforces the same rules the real API
 * must (allowlist, 401 without session, 422 validation, materialized shares, soft
 * delete), so the whole app can run and be tested with no server.
 */
export function createMockBackend(options: MockBackendOptions = {}): Backend {
  const storage = options.storage ?? null;
  const latencyMs = options.latencyMs ?? 0;
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? defaultId;
  const seed = () => createSeedState(now(), { withExpenses: options.withDemoExpenses ?? true });

  let state: MockState = load() ?? seed();
  if (options.signedInAs) startSession(options.signedInAs);
  save();

  function load(): MockState | null {
    try {
      const raw = storage?.getItem(MOCK_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as MockState) : null;
      return parsed?.version === 1 ? parsed : null;
    } catch {
      return null;
    }
  }

  function save() {
    storage?.setItem(MOCK_STORAGE_KEY, JSON.stringify(state));
  }

  /** Runs one "request": fake latency, then the handler, then persist. Returns a copy. */
  async function call<T>(handler: () => T): Promise<T> {
    if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
    const result = handler();
    save();
    return result === undefined ? result : (JSON.parse(JSON.stringify(result)) as T);
  }

  function startSession(email: string): Session {
    const normalized = email.trim().toLowerCase();
    if (!state.allowlist.includes(normalized)) {
      throw new BackendError(403, "This Google account isn't allowed to use Splitsy.");
    }
    const user = state.users.find((u) => u.email === normalized);
    if (!user) throw new BackendError(403, "This Google account isn't allowed to use Splitsy.");
    const expiresAt = new Date(now().getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    state.session = { userId: user.id, expiresAt: expiresAt.toISOString() };
    return currentSession()!;
  }

  function currentSession(): Session | null {
    const s = state.session;
    if (!s || new Date(s.expiresAt) <= now()) return null;
    const user = state.users.find((u) => u.id === s.userId);
    const member = state.group.members.find((m) => m.userId === s.userId);
    if (!user || !member) return null;
    return { user, group: state.group, memberId: member.id };
  }

  function requireSession(): Session {
    const session = currentSession();
    if (!session) throw new BackendError(401, 'Not signed in.');
    return session;
  }

  function requireGroup(groupId: string) {
    requireSession();
    if (groupId !== state.group.id) throw new BackendError(404, 'Group not found.');
    return state.group;
  }

  function findExpense(id: string, { includeDeleted = false } = {}): StoredExpense {
    requireSession();
    const expense = state.expenses.find((e) => e.id === id);
    if (!expense || (expense.deletedAt && !includeDeleted)) {
      throw new BackendError(404, 'Expense not found.');
    }
    return expense;
  }

  function findCategory(groupId: string, id: string): Category {
    requireGroup(groupId);
    const category = state.categories.find((c) => c.id === id && c.groupId === groupId);
    if (!category) throw new BackendError(404, 'Category not found.');
    return category;
  }

  const memberIds = () => state.group.members.map((m) => m.id);
  const invalid = (message: string) => new BackendError(422, message);

  /** Validates input and materializes shares, like the API does at save time. */
  function materialize(input: ExpenseInput) {
    const ids = memberIds();
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0 || input.amountCents > MAX_CENTS) {
      throw invalid('Amount must be greater than 0, with at most 2 decimals.');
    }
    if (!isISODate(input.occurredOn)) throw invalid('Date must be YYYY-MM-DD.');
    if (!ids.includes(input.paidBy)) throw invalid('Payer must be a member of the group.');

    if (input.kind === 'transfer') {
      if (!ids.includes(input.to) || input.to === input.paidBy) {
        throw invalid('A transfer goes to the other member.');
      }
      return {
        kind: 'transfer' as const,
        amountCents: input.amountCents,
        description: input.description.trim() || 'Transfer',
        categoryId: null,
        paidBy: input.paidBy,
        occurredOn: input.occurredOn,
        splitOverridden: false,
        shares: transferShares(input.amountCents, input.to),
      };
    }

    const description = input.description.trim();
    if (!description) throw invalid('Description is required.');
    const category = state.categories.find((c) => c.id === input.categoryId);
    if (!category) throw invalid('Unknown category.');
    const percents = input.split.type === 'default' ? category.defaultSplit : input.split.percents;
    if (!isValidPercents(percents, ids)) {
      throw invalid('Split percentages must be whole numbers that add up to 100.');
    }
    return {
      kind: 'expense' as const,
      amountCents: input.amountCents,
      description,
      categoryId: category.id,
      paidBy: input.paidBy,
      occurredOn: input.occurredOn,
      splitOverridden: input.split.type === 'percent',
      shares: computeShares(input.amountCents, percents, input.paidBy, ids),
    };
  }

  const toExpense = ({ deletedAt: _deleted, ...expense }: StoredExpense): Expense => expense;
  const activeExpenses = () => state.expenses.filter((e) => !e.deletedAt);

  const backend: Backend = {
    demoAccounts: DEMO_ACCOUNTS,

    getSession: () => call(() => currentSession()),

    signIn: (email) =>
      call(() => {
        if (!email) throw new BackendError(400, 'Pick an account to sign in with.');
        return startSession(email);
      }),

    signOut: () =>
      call(() => {
        state.session = null;
      }),

    getBalance: (groupId) =>
      call(() => {
        const group = requireGroup(groupId);
        const net = computeNetBalances(activeExpenses(), memberIds());
        return group.members.map((m) => ({ memberId: m.id, netCents: net[m.id] ?? 0 }));
      }),

    listExpenses: (groupId, filters = {}) =>
      call(() => {
        requireGroup(groupId);
        const rows = activeExpenses()
          .filter(
            (e) =>
              (!filters.from || e.occurredOn >= filters.from) &&
              (!filters.to || e.occurredOn <= filters.to) &&
              (!filters.categoryId || e.categoryId === filters.categoryId) &&
              (!filters.paidBy || e.paidBy === filters.paidBy),
          )
          .sort(
            (a, b) =>
              b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt),
          );
        return (filters.limit !== undefined ? rows.slice(0, filters.limit) : rows).map(toExpense);
      }),

    getExpense: (id) => call(() => toExpense(findExpense(id))),

    createExpense: (groupId, input) =>
      call(() => {
        requireGroup(groupId);
        const session = requireSession();
        const timestamp = now().toISOString();
        const expense: StoredExpense = {
          id: newId(),
          groupId,
          source: 'pwa',
          createdBy: session.user.id,
          createdAt: timestamp,
          updatedAt: timestamp,
          deletedAt: null,
          ...materialize(input),
        };
        state.expenses.push(expense);
        return toExpense(expense);
      }),

    updateExpense: (id, input) =>
      call(() => {
        const expense = findExpense(id);
        if (input.kind !== expense.kind) throw invalid("An entry's kind can't change.");
        Object.assign(expense, materialize(input), { updatedAt: now().toISOString() });
        return toExpense(expense);
      }),

    deleteExpense: (id) =>
      call(() => {
        findExpense(id).deletedAt = now().toISOString();
      }),

    restoreExpense: (id) =>
      call(() => {
        const expense = findExpense(id, { includeDeleted: true });
        expense.deletedAt = null;
        return toExpense(expense);
      }),

    listCategories: (groupId) =>
      call(() => {
        requireGroup(groupId);
        return state.categories.filter((c) => c.groupId === groupId);
      }),

    createCategory: (groupId, input) =>
      call(() => {
        requireGroup(groupId);
        const name = input.name.trim();
        if (!name) throw invalid('Category name is required.');
        if (!isValidPercents(input.defaultSplit, memberIds())) {
          throw invalid('Split percentages must be whole numbers that add up to 100.');
        }
        const category: Category = {
          id: newId(),
          groupId,
          name,
          defaultSplit: { ...input.defaultSplit },
          archived: false,
        };
        state.categories.push(category);
        return category;
      }),

    updateCategory: (groupId, categoryId, patch) =>
      call(() => {
        const category = findCategory(groupId, categoryId);
        if (patch.name !== undefined && !patch.name.trim()) throw invalid('Category name is required.');
        if (patch.defaultSplit && !isValidPercents(patch.defaultSplit, memberIds())) {
          throw invalid('Split percentages must be whole numbers that add up to 100.');
        }
        // Changing a default never touches past expenses: their shares are materialized.
        if (patch.name !== undefined) category.name = patch.name.trim();
        if (patch.defaultSplit) category.defaultSplit = { ...patch.defaultSplit };
        if (patch.archived !== undefined) category.archived = patch.archived;
        return category;
      }),

    resetDemoData: () =>
      call(() => {
        const session = state.session;
        state = seed();
        state.session = session;
      }),
  };

  return backend;
}

function defaultId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
