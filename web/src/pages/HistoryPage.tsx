import { useMemo, useState } from 'react';
import { ExpenseList } from '../components/ExpenseList';
import { ErrorText, Message, PageTitle } from '../components/Layout';
import { formatMonth, monthKey, monthRange } from '../lib/dates';
import { useCurrentSession } from '../services/context';
import { useCategories, useExpenses } from '../services/queries';
import type { Expense, ExpenseFilters } from '../services/types';

export function HistoryPage() {
  const { group, nameOf } = useCurrentSession();
  const [month, setMonth] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paidBy, setPaidBy] = useState('');

  const filters: ExpenseFilters = {
    ...(month ? monthRange(month) : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(paidBy ? { paidBy } : {}),
  };
  const expenses = useExpenses(group.id, filters);
  const categories = useCategories(group.id);
  const byMonth = useMemo(() => groupByMonth(expenses.data ?? []), [expenses.data]);
  const filtered = Boolean(month || categoryId || paidBy);

  return (
    <div className="space-y-4">
      <PageTitle>History</PageTitle>

      <div className="grid grid-cols-2 gap-2 text-sm">
        <label className="col-span-2 text-slate-600">
          Month
          <input
            type="month"
            className={select}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
        <label className="text-slate-600">
          Category
          <select className={select} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived ? ' (archived)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="text-slate-600">
          Paid by
          <select className={select} value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            <option value="">Anyone</option>
            {group.members.map((m) => (
              <option key={m.id} value={m.id}>
                {nameOf(m.id)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {filtered && (
        <button
          type="button"
          className="text-sm font-medium text-teal-700"
          onClick={() => {
            setMonth('');
            setCategoryId('');
            setPaidBy('');
          }}
        >
          Clear filters
        </button>
      )}

      {expenses.isPending ? (
        <Message>Loading…</Message>
      ) : expenses.isError ? (
        <ErrorText>Couldn't load expenses.</ErrorText>
      ) : byMonth.length === 0 ? (
        <Message>{filtered ? 'Nothing matches these filters.' : 'No expenses yet.'}</Message>
      ) : (
        byMonth.map(([key, rows]) => (
          <section key={key} aria-label={formatMonth(key)}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
              {formatMonth(key)}
            </h2>
            <ExpenseList expenses={rows} categories={categories.data ?? []} />
          </section>
        ))
      )}
    </div>
  );
}

/** Keeps the API's newest-first order. */
function groupByMonth(expenses: Expense[]): Array<[string, Expense[]]> {
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) {
    const key = monthKey(e.occurredOn);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.entries()];
}

const select =
  'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900';
