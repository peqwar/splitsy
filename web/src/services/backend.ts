import type {
  Category,
  CategoryInput,
  CategoryPatch,
  DemoAccount,
  Expense,
  ExpenseFilters,
  ExpenseInput,
  MemberBalance,
  Session,
} from './types';

/**
 * The single entry point for everything the app asks of the server.
 * UI code never calls fetch: it goes through this interface (via the hooks in
 * ./queries.ts), so the real API and the in-browser mock are interchangeable.
 *
 * HTTP mapping (see httpBackend.ts), following _docs/plan.md §6:
 *   getSession       GET    /me
 *   signIn           GET    /auth/google/login (browser redirect)
 *   signOut          POST   /auth/logout                       (*)
 *   getBalance       GET    /groups/{id}/balance
 *   listExpenses     GET    /groups/{id}/expenses?from&to&category&paid_by&limit
 *   getExpense       GET    /expenses/{id}                     (*)
 *   createExpense    POST   /groups/{id}/expenses
 *   updateExpense    PATCH  /expenses/{id}
 *   deleteExpense    DELETE /expenses/{id}
 *   restoreExpense   POST   /expenses/{id}/restore             (*) undo of a soft delete
 *   listCategories   GET    /groups/{id}/categories
 *   createCategory   POST   /groups/{id}/categories
 *   updateCategory   PATCH  /groups/{id}/categories/{categoryId}
 * (*) not in the plan's endpoint table yet; the backend needs to add them.
 */
export interface Backend {
  /** null when nobody is signed in (or the session expired). */
  getSession(): Promise<Session | null>;
  /** Mock: signs in as `email`. HTTP: redirects to Google and never resolves. */
  signIn(email?: string): Promise<Session>;
  signOut(): Promise<void>;

  getBalance(groupId: string): Promise<MemberBalance[]>;
  /** Newest first (occurredOn, then createdAt). Soft-deleted expenses are excluded. */
  listExpenses(groupId: string, filters?: ExpenseFilters): Promise<Expense[]>;
  getExpense(expenseId: string): Promise<Expense>;
  createExpense(groupId: string, input: ExpenseInput): Promise<Expense>;
  /** Recomputes shares from the input. The kind of an entry can't change. */
  updateExpense(expenseId: string, input: ExpenseInput): Promise<Expense>;
  deleteExpense(expenseId: string): Promise<void>;
  restoreExpense(expenseId: string): Promise<Expense>;

  /** Includes archived categories; the UI decides what to show. */
  listCategories(groupId: string): Promise<Category[]>;
  createCategory(groupId: string, input: CategoryInput): Promise<Category>;
  updateCategory(groupId: string, categoryId: string, patch: CategoryPatch): Promise<Category>;

  /** Mock only: accounts to pick on the sign-in screen. */
  readonly demoAccounts?: readonly DemoAccount[];
  /** Mock only: restore the seeded demo data. */
  resetDemoData?(): Promise<void>;
}

/** Any failed backend call. `status` mirrors HTTP (0 = network error). */
export class BackendError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'BackendError';
    this.status = status;
  }
}
