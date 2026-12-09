import { BackendError, type Backend } from './backend';
import type {
  Category,
  CategoryInput,
  CategoryPatch,
  Expense,
  ExpenseFilters,
  ExpenseInput,
  MemberBalance,
  Session,
} from './types';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export const TOKEN_STORAGE_KEY = 'splitsy.token';

type TokenStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface LoginResult {
  accessToken: string;
  session: Session;
}

/** Real implementation: talks to the FastAPI backend with a bearer token. */
export function createHttpBackend(
  baseUrl: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  storage: TokenStore = window.localStorage,
): Backend {
  const base = baseUrl.replace(/\/$/, '');

  async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = storage.getItem(TOKEN_STORAGE_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;

    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new BackendError(0, "Can't reach the server. Check your connection.");
    }
    if (!res.ok) {
      // The token is expired or revoked: forget it.
      if (res.status === 401) storage.removeItem(TOKEN_STORAGE_KEY);
      throw new BackendError(res.status, await errorMessage(res));
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  const enc = encodeURIComponent;

  return {
    async getSession() {
      try {
        return await request<Session>('GET', '/me');
      } catch (err) {
        if (err instanceof BackendError && err.status === 401) return null;
        throw err;
      }
    },

    async signIn(email, password) {
      const result = await request<LoginResult>('POST', '/auth/login', { email, password });
      storage.setItem(TOKEN_STORAGE_KEY, result.accessToken);
      return result.session;
    },

    async signOut() {
      await request<void>('POST', '/auth/logout');
      storage.removeItem(TOKEN_STORAGE_KEY);
    },

    getBalance: (groupId) => request<MemberBalance[]>('GET', `/groups/${enc(groupId)}/balance`),

    listExpenses: (groupId, filters) =>
      request<Expense[]>('GET', `/groups/${enc(groupId)}/expenses${toQuery(filters)}`),

    getExpense: (id) => request<Expense>('GET', `/expenses/${enc(id)}`),

    createExpense: (groupId, input: ExpenseInput) =>
      request<Expense>('POST', `/groups/${enc(groupId)}/expenses`, input),

    updateExpense: (id, input: ExpenseInput) => request<Expense>('PATCH', `/expenses/${enc(id)}`, input),

    deleteExpense: (id) => request<void>('DELETE', `/expenses/${enc(id)}`),

    restoreExpense: (id) => request<Expense>('POST', `/expenses/${enc(id)}/restore`),

    listCategories: (groupId) => request<Category[]>('GET', `/groups/${enc(groupId)}/categories`),

    createCategory: (groupId, input: CategoryInput) =>
      request<Category>('POST', `/groups/${enc(groupId)}/categories`, input),

    updateCategory: (groupId, categoryId, patch: CategoryPatch) =>
      request<Category>('PATCH', `/groups/${enc(groupId)}/categories/${enc(categoryId)}`, patch),
  };
}

/** Query string with the plan's parameter names: from, to, category, paid_by, limit. */
export function toQuery(filters: ExpenseFilters = {}): string {
  const params = new URLSearchParams();
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.categoryId) params.set('category', filters.categoryId);
  if (filters.paidBy) params.set('paid_by', filters.paidBy);
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** FastAPI errors: { detail: "text" } or, for 422, { detail: [{ msg }, ...] }. */
async function errorMessage(res: Response): Promise<string> {
  try {
    const data: unknown = await res.json();
    const detail = (data as { detail?: unknown }).detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      const msgs = detail.map((d) => (d as { msg?: unknown }).msg).filter((m) => typeof m === 'string');
      if (msgs.length) return msgs.join('; ');
    }
  } catch {
    // not JSON: fall through
  }
  return `Request failed (${res.status})`;
}
