import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendError } from './backend';
import { createHttpBackend, TOKEN_STORAGE_KEY, toQuery } from './httpBackend';
import type { ExpenseInput } from './types';

function fakeFetch(response: { status?: number; body?: unknown } = {}) {
  const { status = 200, body = {} } = response;
  return vi.fn<typeof fetch>(async () =>
    status === 204
      ? new Response(null, { status })
      : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

const input: ExpenseInput = {
  kind: 'expense',
  amountCents: 5000,
  description: 'Groceries',
  categoryId: 'c1',
  paidBy: 'm1',
  occurredOn: '2026-12-07',
  split: { type: 'default' },
};

describe('http backend: endpoint mapping (plan §6)', () => {
  it.each([
    ['getBalance', (b: ReturnType<typeof createHttpBackend>) => b.getBalance('g1'), 'GET', '/api/groups/g1/balance'],
    ['listExpenses', (b: ReturnType<typeof createHttpBackend>) => b.listExpenses('g1'), 'GET', '/api/groups/g1/expenses'],
    ['getExpense', (b: ReturnType<typeof createHttpBackend>) => b.getExpense('e1'), 'GET', '/api/expenses/e1'],
    ['createExpense', (b: ReturnType<typeof createHttpBackend>) => b.createExpense('g1', input), 'POST', '/api/groups/g1/expenses'],
    ['updateExpense', (b: ReturnType<typeof createHttpBackend>) => b.updateExpense('e1', input), 'PATCH', '/api/expenses/e1'],
    ['restoreExpense', (b: ReturnType<typeof createHttpBackend>) => b.restoreExpense('e1'), 'POST', '/api/expenses/e1/restore'],
    ['listCategories', (b: ReturnType<typeof createHttpBackend>) => b.listCategories('g1'), 'GET', '/api/groups/g1/categories'],
    [
      'createCategory',
      (b: ReturnType<typeof createHttpBackend>) => b.createCategory('g1', { name: 'Pets', defaultSplit: {} }),
      'POST',
      '/api/groups/g1/categories',
    ],
    [
      'updateCategory',
      (b: ReturnType<typeof createHttpBackend>) => b.updateCategory('g1', 'c1', { archived: true }),
      'PATCH',
      '/api/groups/g1/categories/c1',
    ],
  ] as const)('%s -> %s %s', async (_name, call, method, url) => {
    const fetchImpl = fakeFetch();
    await call(createHttpBackend('/api/', fetchImpl));
    const [calledUrl, init] = fetchImpl.mock.calls[0];
    expect(calledUrl).toBe(url);
    expect(init?.method).toBe(method);
  });

  it('sends the body as JSON', async () => {
    const fetchImpl = fakeFetch();
    await createHttpBackend('/api', fetchImpl).createExpense('g1', input);
    const init = fetchImpl.mock.calls[0][1]!;
    expect(JSON.parse(init.body as string)).toEqual(input);
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('handles 204 on delete', async () => {
    const fetchImpl = fakeFetch({ status: 204 });
    await expect(createHttpBackend('/api', fetchImpl).deleteExpense('e1')).resolves.toBeUndefined();
    expect(fetchImpl.mock.calls[0][1]?.method).toBe('DELETE');
  });

  it('builds filter query strings with the plan names', () => {
    expect(toQuery({ from: '2026-12-01', to: '2026-12-31', categoryId: 'c1', paidBy: 'm1', limit: 10 })).toBe(
      '?from=2026-12-01&to=2026-12-31&category=c1&paid_by=m1&limit=10',
    );
    expect(toQuery({})).toBe('');
  });
});

describe('http backend: bearer token', () => {
  const session = { memberId: 'm1' };

  beforeEach(() => localStorage.clear());

  it('signs in, keeps the token and sends it afterwards', async () => {
    const fetchImpl = fakeFetch({ body: { accessToken: 't0k3n', tokenType: 'bearer', session } });
    const b = createHttpBackend('/api', fetchImpl);
    await expect(b.signIn('alex@example.com', 'secret')).resolves.toEqual(session);
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/auth/login');
    expect(JSON.parse(fetchImpl.mock.calls[0][1]!.body as string)).toEqual({
      email: 'alex@example.com',
      password: 'secret',
    });

    await b.getBalance('g1');
    expect(fetchImpl.mock.calls[1][1]!.headers).toEqual({ Authorization: 'Bearer t0k3n' });
  });

  it('forgets the token on sign out', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 't0k3n');
    const fetchImpl = fakeFetch({ status: 204 });
    await createHttpBackend('/api', fetchImpl).signOut();
    expect(fetchImpl.mock.calls[0][1]!.headers).toEqual({ Authorization: 'Bearer t0k3n' });
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('forgets a rejected token', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'stale');
    const b = createHttpBackend('/api', fakeFetch({ status: 401, body: { detail: 'Not signed in.' } }));
    await expect(b.getSession()).resolves.toBeNull();
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });
});

describe('http backend: errors', () => {
  it('returns null session on 401 from /me', async () => {
    const b = createHttpBackend('/api', fakeFetch({ status: 401, body: { detail: 'Not authenticated' } }));
    await expect(b.getSession()).resolves.toBeNull();
  });

  it('maps FastAPI 422 details to a readable message', async () => {
    const b = createHttpBackend(
      '/api',
      fakeFetch({ status: 422, body: { detail: [{ msg: 'Split must add up to 100' }] } }),
    );
    const error = await b.createExpense('g1', input).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackendError);
    expect(error).toMatchObject({ status: 422, message: 'Split must add up to 100' });
  });

  it('maps network failures to status 0', async () => {
    const b = createHttpBackend('/api', vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('offline'))));
    await expect(b.getBalance('g1')).rejects.toMatchObject({ status: 0 });
  });
});
