import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BackendError, type Backend } from './backend';
import { createMockBackend, MOCK_STORAGE_KEY } from './mockBackend';
import { ALEX, GROUP_ID, SAM } from './mockSeed';
import type { ExpenseInput } from './types';

const NOW = new Date('2026-12-07T12:00:00');
const GROCERIES = 'c-groceries'; // 60/40, Alex/Sam
const GENERAL = 'c-general'; // 50/50

function backend(options: Parameters<typeof createMockBackend>[0] = {}): Backend {
  let n = 0;
  return createMockBackend({
    now: () => NOW,
    newId: () => `id-${++n}`,
    withDemoExpenses: false,
    signedInAs: 'alex@example.com',
    ...options,
  });
}

function expense(overrides: Partial<Extract<ExpenseInput, { kind: 'expense' }>> = {}): ExpenseInput {
  return {
    kind: 'expense',
    amountCents: 5000,
    description: 'Groceries',
    categoryId: GROCERIES,
    paidBy: ALEX,
    occurredOn: '2026-12-07',
    split: { type: 'default' },
    ...overrides,
  };
}

async function expectStatus(promise: Promise<unknown>, status: number) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(BackendError);
  expect((error as BackendError).status).toBe(status);
}

const net = async (b: Backend) =>
  Object.fromEntries((await b.getBalance(GROUP_ID)).map((x) => [x.memberId, x.netCents]));

describe('mock backend: auth (US1)', () => {
  it('signs in an allowlisted account with a session of at least 30 days', async () => {
    let now = NOW;
    const b = createMockBackend({ now: () => now });
    expect(await b.getSession()).toBeNull();

    const session = await b.signIn('alex@example.com');
    expect(session.user.email).toBe('alex@example.com');
    expect(session.memberId).toBe(ALEX);

    now = new Date(NOW.getTime() + 29 * 24 * 3600 * 1000);
    expect(await b.getSession()).not.toBeNull();
    now = new Date(NOW.getTime() + 31 * 24 * 3600 * 1000);
    expect(await b.getSession()).toBeNull();
  });

  it('denies a non-allowlisted account with a clear message and creates no user', async () => {
    const storage = new Map<string, string>();
    const store = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
    };
    const b = createMockBackend({ storage: store });
    const error = await b.signIn('jordan@example.com').catch((e: BackendError) => e);
    expect(error).toBeInstanceOf(BackendError);
    expect((error as BackendError).status).toBe(403);
    expect((error as BackendError).message).toMatch(/isn't allowed/);

    const state = JSON.parse(storage.get(MOCK_STORAGE_KEY)!);
    expect(state.users.map((u: { email: string }) => u.email)).not.toContain('jordan@example.com');
    expect(state.session).toBeNull();
  });

  it('answers 401 to every data call without a session', async () => {
    const b = backend({ signedInAs: undefined });
    await expectStatus(b.getBalance(GROUP_ID), 401);
    await expectStatus(b.listExpenses(GROUP_ID), 401);
    await expectStatus(b.listCategories(GROUP_ID), 401);
    await expectStatus(b.createExpense(GROUP_ID, expense()), 401);
    await expectStatus(b.getExpense('e-seed-1'), 401);
  });

  it('signs out', async () => {
    const b = backend();
    await b.signOut();
    expect(await b.getSession()).toBeNull();
  });
});

describe('mock backend: expenses', () => {
  it('materializes the category default split (US3)', async () => {
    const b = backend();
    const created = await b.createExpense(GROUP_ID, expense());
    expect(created.shares).toEqual({ [ALEX]: 3000, [SAM]: 2000 });
    expect(created.splitOverridden).toBe(false);
    expect(created.source).toBe('pwa');
    expect(await net(b)).toEqual({ [ALEX]: 2000, [SAM]: -2000 });
  });

  it('gives the leftover cent to the payer (US3)', async () => {
    const b = backend();
    const created = await b.createExpense(GROUP_ID, expense({ amountCents: 1001, categoryId: GENERAL }));
    expect(created.shares).toEqual({ [ALEX]: 501, [SAM]: 500 });
  });

  it('applies an override without touching the category default (US4)', async () => {
    const b = backend();
    const created = await b.createExpense(
      GROUP_ID,
      expense({ amountCents: 4000, split: { type: 'percent', percents: { [ALEX]: 0, [SAM]: 100 } } }),
    );
    expect(created.shares).toEqual({ [ALEX]: 0, [SAM]: 4000 });
    expect(created.splitOverridden).toBe(true);
    const groceries = (await b.listCategories(GROUP_ID)).find((c) => c.id === GROCERIES)!;
    expect(groceries.defaultSplit).toEqual({ [ALEX]: 60, [SAM]: 40 });
  });

  it.each([
    ['percentages not adding up to 100', expense({ split: { type: 'percent', percents: { [ALEX]: 60, [SAM]: 30 } } })],
    ['zero amount', expense({ amountCents: 0 })],
    ['negative amount', expense({ amountCents: -100 })],
    ['fractional cents', expense({ amountCents: 10.5 })],
    ['empty description', expense({ description: '  ' })],
    ['unknown category', expense({ categoryId: 'nope' })],
    ['payer outside the group', expense({ paidBy: 'm-stranger' })],
    ['invalid date', expense({ occurredOn: '2026-02-30' })],
  ])('rejects %s with 422 and stores nothing', async (_label, input) => {
    const b = backend();
    await expectStatus(b.createExpense(GROUP_ID, input), 422);
    expect(await b.listExpenses(GROUP_ID)).toEqual([]);
  });

  it('logs a transfer that evens the balance (US6)', async () => {
    const b = backend();
    await b.createExpense(GROUP_ID, expense());
    expect(await net(b)).toEqual({ [ALEX]: 2000, [SAM]: -2000 });

    const transfer = await b.createExpense(GROUP_ID, {
      kind: 'transfer',
      amountCents: 2000,
      description: '',
      paidBy: SAM,
      to: ALEX,
      occurredOn: '2026-12-07',
    });
    expect(transfer.categoryId).toBeNull();
    expect(transfer.shares).toEqual({ [ALEX]: 2000 });
    expect(await net(b)).toEqual({ [ALEX]: 0, [SAM]: 0 });
  });

  it('rejects a transfer to yourself', async () => {
    const b = backend();
    await expectStatus(
      b.createExpense(GROUP_ID, {
        kind: 'transfer',
        amountCents: 100,
        description: '',
        paidBy: ALEX,
        to: ALEX,
        occurredOn: '2026-12-07',
      }),
      422,
    );
  });

  it('recomputes shares on edit (US7)', async () => {
    const b = backend();
    const created = await b.createExpense(GROUP_ID, expense());
    const updated = await b.updateExpense(created.id, expense({ amountCents: 10000 }));
    expect(updated.shares).toEqual({ [ALEX]: 6000, [SAM]: 4000 });
    expect(await net(b)).toEqual({ [ALEX]: 4000, [SAM]: -4000 });
  });

  it("can't turn an expense into a transfer", async () => {
    const b = backend();
    const created = await b.createExpense(GROUP_ID, expense());
    await expectStatus(
      b.updateExpense(created.id, {
        kind: 'transfer',
        amountCents: 100,
        description: '',
        paidBy: ALEX,
        to: SAM,
        occurredOn: '2026-12-07',
      }),
      422,
    );
  });

  it('soft-deletes and restores (US7)', async () => {
    const b = backend();
    const created = await b.createExpense(GROUP_ID, expense());
    await b.deleteExpense(created.id);
    expect(await b.listExpenses(GROUP_ID)).toEqual([]);
    expect(await net(b)).toEqual({ [ALEX]: 0, [SAM]: 0 });
    await expectStatus(b.getExpense(created.id), 404);

    await b.restoreExpense(created.id);
    expect(await b.listExpenses(GROUP_ID)).toHaveLength(1);
    expect(await net(b)).toEqual({ [ALEX]: 2000, [SAM]: -2000 });
  });

  it('filters combine with AND and results are newest first (US7)', async () => {
    const b = backend();
    await b.createExpense(GROUP_ID, expense({ description: 'Nov groceries', occurredOn: '2026-11-15' }));
    await b.createExpense(GROUP_ID, expense({ description: 'Dec groceries', occurredOn: '2026-12-02' }));
    await b.createExpense(GROUP_ID, expense({ description: 'Dec groceries Sam', occurredOn: '2026-12-05', paidBy: SAM }));
    await b.createExpense(GROUP_ID, expense({ description: 'Dec general', occurredOn: '2026-12-06', categoryId: GENERAL }));

    const all = await b.listExpenses(GROUP_ID);
    expect(all.map((e) => e.description)).toEqual([
      'Dec general',
      'Dec groceries Sam',
      'Dec groceries',
      'Nov groceries',
    ]);

    const filtered = await b.listExpenses(GROUP_ID, {
      from: '2026-12-01',
      to: '2026-12-31',
      categoryId: GROCERIES,
      paidBy: ALEX,
    });
    expect(filtered.map((e) => e.description)).toEqual(['Dec groceries']);

    expect(await b.listExpenses(GROUP_ID, { limit: 2 })).toHaveLength(2);
  });
});

describe('mock backend: categories (US8)', () => {
  it('changing a default affects new expenses only', async () => {
    const b = backend();
    const before = await b.createExpense(GROUP_ID, expense());
    await b.updateCategory(GROUP_ID, GROCERIES, { defaultSplit: { [ALEX]: 50, [SAM]: 50 } });
    const after = await b.createExpense(GROUP_ID, expense());

    expect(after.shares).toEqual({ [ALEX]: 2500, [SAM]: 2500 });
    expect((await b.getExpense(before.id)).shares).toEqual({ [ALEX]: 3000, [SAM]: 2000 });
  });

  it('archives instead of deleting, and keeps the expenses that use it', async () => {
    const b = backend();
    const created = await b.createExpense(GROUP_ID, expense());
    await b.updateCategory(GROUP_ID, GROCERIES, { archived: true });

    const groceries = (await b.listCategories(GROUP_ID)).find((c) => c.id === GROCERIES);
    expect(groceries?.archived).toBe(true);
    expect((await b.getExpense(created.id)).categoryId).toBe(GROCERIES);
  });

  it('creates categories and validates them', async () => {
    const b = backend();
    const pets = await b.createCategory(GROUP_ID, { name: ' Pets ', defaultSplit: { [ALEX]: 30, [SAM]: 70 } });
    expect(pets.name).toBe('Pets');
    await expectStatus(b.createCategory(GROUP_ID, { name: '', defaultSplit: { [ALEX]: 50, [SAM]: 50 } }), 422);
    await expectStatus(
      b.createCategory(GROUP_ID, { name: 'Bad', defaultSplit: { [ALEX]: 50, [SAM]: 49 } }),
      422,
    );
  });
});

describe('mock backend: persistence and demo data', () => {
  it('keeps state between instances through storage', async () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    const first = backend({ storage });
    await first.createExpense(GROUP_ID, expense());

    const second = createMockBackend({ storage, now: () => NOW });
    expect(await second.getSession()).not.toBeNull();
    expect(await second.listExpenses(GROUP_ID)).toHaveLength(1);
  });

  it('seeds demo expenses whose balance is consistent, and can reset them', async () => {
    const b = createMockBackend({ now: () => NOW, signedInAs: 'sam@example.com' });
    const seeded = await b.listExpenses(GROUP_ID);
    expect(seeded.length).toBeGreaterThan(10);
    for (const e of seeded) {
      expect(Object.values(e.shares).reduce((a, s) => a + s, 0)).toBe(e.amountCents);
    }
    const balance = await net(b);
    expect(balance[ALEX] + balance[SAM]).toBe(0);

    await b.createExpense(GROUP_ID, expense());
    await b.resetDemoData!();
    expect(await b.listExpenses(GROUP_ID)).toHaveLength(seeded.length);
    expect(await b.getSession()).not.toBeNull();
  });
});

/**
 * US5: for any sequence of adds, edits, deletes, restores and transfers, the balance
 * equals Σ paid − Σ share per member, shares add up to each amount, and nets sum to zero.
 */
describe('mock backend: balance invariant (property-based)', () => {
  const member = fc.constantFrom(ALEX, SAM);
  const amount = fc.integer({ min: 1, max: 10_000_000 });
  const split = fc.oneof(
    fc.constant({ type: 'default' as const }),
    fc.integer({ min: 0, max: 100 }).map((p) => ({
      type: 'percent' as const,
      percents: { [ALEX]: p, [SAM]: 100 - p },
    })),
  );
  const expenseInput = fc.record({
    kind: fc.constant('expense' as const),
    amountCents: amount,
    description: fc.constant('x'),
    categoryId: fc.constantFrom(GROCERIES, GENERAL, 'c-rent'),
    paidBy: member,
    occurredOn: fc.constant('2026-12-07'),
    split,
  });
  const transferInput = fc.record({ amountCents: amount, paidBy: member }).map(({ amountCents, paidBy }) => ({
    kind: 'transfer' as const,
    amountCents,
    description: '',
    paidBy,
    to: paidBy === ALEX ? SAM : ALEX,
    occurredOn: '2026-12-07',
  }));
  const op = fc.oneof(
    fc.record({ type: fc.constant('add' as const), input: fc.oneof(expenseInput, transferInput) }),
    fc.record({ type: fc.constant('edit' as const), pick: fc.nat(), input: expenseInput }),
    fc.record({ type: fc.constant('delete' as const), pick: fc.nat() }),
    fc.record({ type: fc.constant('restore' as const), pick: fc.nat() }),
    fc.record({
      type: fc.constant('changeDefault' as const),
      pct: fc.integer({ min: 0, max: 100 }),
    }),
  );

  it('holds for random operation sequences', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(op, { maxLength: 30 }), async (ops) => {
        const b = backend();
        const created: string[] = [];
        const deleted = new Set<string>();

        for (const o of ops) {
          if (o.type === 'add') {
            created.push((await b.createExpense(GROUP_ID, o.input)).id);
            continue;
          }
          if (o.type === 'changeDefault') {
            await b.updateCategory(GROUP_ID, GROCERIES, { defaultSplit: { [ALEX]: o.pct, [SAM]: 100 - o.pct } });
            continue;
          }
          if (created.length === 0) continue;
          const id = created[o.pick % created.length];
          const current = await b.getExpense(id).catch(() => null);
          if (o.type === 'edit' && current?.kind === 'expense') await b.updateExpense(id, o.input);
          if (o.type === 'delete' && current) {
            await b.deleteExpense(id);
            deleted.add(id);
          }
          if (o.type === 'restore' && deleted.has(id)) {
            await b.restoreExpense(id);
            deleted.delete(id);
          }
        }

        const expenses = await b.listExpenses(GROUP_ID);
        expect(expenses).toHaveLength(created.length - deleted.size);
        const expected: Record<string, number> = { [ALEX]: 0, [SAM]: 0 };
        for (const e of expenses) {
          const sum = Object.values(e.shares).reduce((a, s) => a + s, 0);
          expect(sum).toBe(e.amountCents);
          expected[e.paidBy] += e.amountCents;
          for (const [m, s] of Object.entries(e.shares)) expected[m] -= s;
        }
        const actual = await net(b);
        expect(actual).toEqual(expected);
        expect(actual[ALEX] + actual[SAM]).toBe(0);
      }),
      { numRuns: 200 },
    );
  });
});
