import { Link } from 'react-router';
import { BalanceCard } from '../components/BalanceCard';
import { ExpenseList } from '../components/ExpenseList';
import { ErrorText, Message } from '../components/Layout';
import { useCurrentSession } from '../services/context';
import { useCategories, useExpenses } from '../services/queries';

const RECENT = 10;

export function HomePage() {
  const { group } = useCurrentSession();
  const expenses = useExpenses(group.id, { limit: RECENT });
  const categories = useCategories(group.id);

  return (
    <div className="space-y-5">
      <BalanceCard />

      <div className="flex gap-3">
        <Link
          to="/add"
          className="flex-1 rounded-xl bg-teal-700 py-3 text-center font-semibold text-white shadow"
        >
          + Add
        </Link>
        <Link
          to="/add?kind=transfer"
          className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-center font-medium text-slate-700"
        >
          Log transfer
        </Link>
      </div>

      <section aria-label="Recent expenses">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Recent</h2>
        {expenses.isPending || categories.isPending ? (
          <Message>Loading…</Message>
        ) : expenses.isError ? (
          <ErrorText>Couldn't load expenses.</ErrorText>
        ) : expenses.data.length === 0 ? (
          <Message>No expenses yet. Tap “+ Add” to log the first one.</Message>
        ) : (
          <ExpenseList expenses={expenses.data} categories={categories.data ?? []} />
        )}
      </section>
    </div>
  );
}
