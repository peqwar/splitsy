import { Link, useLocation } from 'react-router';
import { formatDay } from '../lib/dates';
import { formatCents } from '../lib/money';
import { useCurrentSession } from '../services/context';
import type { Category, Expense } from '../services/types';

export function ExpenseList({ expenses, categories }: { expenses: Expense[]; categories: Category[] }) {
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
      {expenses.map((e) => (
        <li key={e.id}>
          <ExpenseRow expense={e} category={categories.find((c) => c.id === e.categoryId)} />
        </li>
      ))}
    </ul>
  );
}

function ExpenseRow({ expense, category }: { expense: Expense; category?: Category }) {
  const { memberId, nameOf } = useCurrentSession();
  const location = useLocation();
  const isTransfer = expense.kind === 'transfer';
  const receiver = Object.keys(expense.shares)[0];
  const myShare = expense.shares[memberId] ?? 0;

  return (
    <Link
      to={`/expenses/${expense.id}/edit`}
      state={{ from: location.pathname }}
      className={`flex items-center gap-3 px-4 py-3 ${isTransfer ? 'bg-sky-50' : ''}`}
      data-testid="expense-row"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-900">
          {isTransfer ? `⇄ ${nameOf(expense.paidBy)} → ${nameOf(receiver)}` : expense.description}
        </p>
        <p className="text-xs text-slate-500">
          {formatDay(expense.occurredOn)} ·{' '}
          {isTransfer ? 'Transfer' : `${category?.name ?? 'No category'} · paid by ${nameOf(expense.paidBy)}`}
          {expense.splitOverridden && (
            <span className="ml-1 inline-block whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
              custom split
            </span>
          )}
        </p>
      </div>
      <div className="text-right">
        <p className="font-semibold text-slate-900">{formatCents(expense.amountCents)}</p>
        {!isTransfer && <p className="text-xs text-slate-500">your share {formatCents(myShare)}</p>}
      </div>
    </Link>
  );
}
