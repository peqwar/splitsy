import { useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { ErrorText, Message, PageTitle } from '../components/Layout';
import {
  draftFromPercents,
  formatSplit,
  PercentInputs,
  percentsFromDraft,
  type PercentDraft,
} from '../components/PercentInputs';
import { useUndoToast } from '../components/UndoToast';
import { todayISO } from '../lib/dates';
import { centsToInput, formatCents, parseAmountToCents } from '../lib/money';
import { computeShares, sharesToPercents } from '../lib/split';
import { useCurrentSession } from '../services/context';
import {
  useCategories,
  useDeleteExpense,
  useExpense,
  useRestoreExpense,
  useSaveExpense,
} from '../services/queries';
import type { Category, Expense, ExpenseInput, ExpenseKind, Percents } from '../services/types';

type SplitMode = 'default' | 'mine' | 'theirs' | 'custom';

export function ExpenseFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { group } = useCurrentSession();
  const existing = useExpense(id);
  const categories = useCategories(group.id);

  if (categories.isPending || (id && existing.isPending)) return <Message>Loading…</Message>;
  if (categories.isError) return <ErrorText>Couldn't load categories.</ErrorText>;
  if (id && !existing.data) return <Message>Expense not found.</Message>;

  return (
    <ExpenseForm
      key={id ?? 'new'}
      existing={existing.data}
      initialKind={params.get('kind') === 'transfer' ? 'transfer' : 'expense'}
      categories={categories.data}
    />
  );
}

function ExpenseForm({
  existing,
  initialKind,
  categories,
}: {
  existing?: Expense;
  initialKind: ExpenseKind;
  categories: Category[];
}) {
  const { group, memberId, me, partner, memberIds, nameOf } = useCurrentSession();
  const navigate = useNavigate();
  const location = useLocation();
  const back = (location.state as { from?: string } | null)?.from ?? '/';
  const save = useSaveExpense(group.id);
  const remove = useDeleteExpense();
  const restore = useRestoreExpense();
  const showUndo = useUndoToast();

  const initial = initialSplit(existing, me.id, partner.id, memberIds);
  const [kind, setKind] = useState<ExpenseKind>(existing?.kind ?? initialKind);
  const [amount, setAmount] = useState(existing ? centsToInput(existing.amountCents) : '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [paidBy, setPaidBy] = useState(existing?.paidBy ?? memberId);
  const [occurredOn, setOccurredOn] = useState(existing?.occurredOn ?? todayISO());
  const [splitMode, setSplitMode] = useState<SplitMode>(initial.mode);
  const [customDraft, setCustomDraft] = useState<PercentDraft>(initial.draft);
  const [splitOpen, setSplitOpen] = useState(initial.mode !== 'default');
  const [submitted, setSubmitted] = useState(false);

  const amountCents = parseAmountToCents(amount);
  const category = categories.find((c) => c.id === categoryId);
  const visibleCategories = categories.filter((c) => !c.archived || c.id === categoryId);
  const receiver = memberIds.find((id) => id !== paidBy) ?? paidBy;

  const percents: Percents | null =
    splitMode === 'default'
      ? (category?.defaultSplit ?? null)
      : splitMode === 'mine'
        ? { [me.id]: 100, [partner.id]: 0 }
        : splitMode === 'theirs'
          ? { [me.id]: 0, [partner.id]: 100 }
          : percentsFromDraft(customDraft, memberIds);
  const customInvalid = kind === 'expense' && splitMode === 'custom' && percents === null;
  const preview =
    kind === 'expense' && amountCents && percents
      ? computeShares(amountCents, percents, paidBy, memberIds)
      : null;

  const errors = {
    amount: amountCents === null ? 'Enter an amount greater than 0, with up to 2 decimals.' : null,
    description: kind === 'expense' && !description.trim() ? 'Add a description.' : null,
    category: kind === 'expense' && !category ? 'Pick a category.' : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  function buildInput(): ExpenseInput {
    if (kind === 'transfer') {
      return { kind, amountCents: amountCents!, description, paidBy, to: receiver, occurredOn };
    }
    return {
      kind,
      amountCents: amountCents!,
      description,
      categoryId: categoryId!,
      paidBy,
      occurredOn,
      split: splitMode === 'default' ? { type: 'default' } : { type: 'percent', percents: percents! },
    };
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (hasErrors || customInvalid) return;
    save.mutate(
      { id: existing?.id, input: buildInput() },
      { onSuccess: () => navigate(existing ? back : '/') },
    );
  }

  function handleDelete() {
    if (!existing) return;
    remove.mutate(existing.id, {
      onSuccess: () => {
        showUndo(kind === 'transfer' ? 'Transfer deleted' : 'Expense deleted', () =>
          restore.mutate(existing.id),
        );
        navigate(back);
      },
    });
  }

  const title = existing
    ? kind === 'transfer' ? 'Edit transfer' : 'Edit expense'
    : kind === 'transfer' ? 'Log transfer' : 'Add expense';

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="flex items-center justify-between">
        <PageTitle>{title}</PageTitle>
        <button type="button" onClick={() => navigate(back)} className="text-sm text-slate-500">
          Cancel
        </button>
      </div>

      {!existing && (
        <Toggle
          label="Entry type"
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'transfer', label: 'Transfer' },
          ]}
          value={kind}
          onChange={(v) => setKind(v as ExpenseKind)}
        />
      )}

      <Field label="Amount" error={submitted ? errors.amount : null}>
        <div className="flex items-center rounded-xl border border-slate-300 bg-white px-3">
          <span className="text-2xl text-slate-400">$</span>
          <input
            aria-label="Amount"
            inputMode="decimal"
            autoFocus
            placeholder="0.00"
            className="w-full bg-transparent px-2 py-3 text-3xl font-semibold text-slate-900 outline-none"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
      </Field>

      {kind === 'expense' && (
        <Field label="Category" error={submitted ? errors.category : null}>
          <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
            {visibleCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === categoryId}
                onClick={() => setCategoryId(c.id)}
                className={chip(c.id === categoryId)}
              >
                {c.name}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field
        label={kind === 'transfer' ? 'Note (optional)' : 'Description'}
        error={submitted ? errors.description : null}
      >
        <input
          aria-label={kind === 'transfer' ? 'Note' : 'Description'}
          className={input}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>

      <Field label={kind === 'transfer' ? 'From' : 'Paid by'}>
        <Toggle
          label={kind === 'transfer' ? 'From' : 'Paid by'}
          options={group.members.map((m) => ({ value: m.id, label: nameOf(m.id) }))}
          value={paidBy}
          onChange={setPaidBy}
        />
        {kind === 'transfer' && (
          <p className="mt-2 text-sm text-slate-600">
            To: <strong>{nameOf(receiver)}</strong>
          </p>
        )}
      </Field>

      {kind === 'expense' && (
        <section aria-label="Split" className="rounded-xl bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-slate-500">Split</p>
              <p data-testid="split-summary" className="font-medium text-slate-900">
                {percents
                  ? formatSplit(percents, group.members, nameOf)
                  : customInvalid
                    ? "Percentages don't add up to 100"
                    : 'Pick a category'}
                {splitMode === 'default' && category && (
                  <span className="ml-1 text-sm font-normal text-slate-500">(category default)</span>
                )}
              </p>
              {preview && (
                <p data-testid="share-preview" className="text-sm text-slate-500">
                  {group.members.map((m) => `${nameOf(m.id)} ${formatCents(preview[m.id] ?? 0)}`).join(' · ')}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSplitOpen((open) => !open)}
              className="text-sm font-medium text-teal-700"
            >
              {splitOpen ? 'Done' : 'Change'}
            </button>
          </div>
          {splitOpen && (
            <div className="mt-3 space-y-3">
              <Toggle
                label="Split mode"
                options={[
                  { value: 'default', label: 'Category default' },
                  { value: 'mine', label: '100% mine' },
                  { value: 'theirs', label: '100% theirs' },
                  { value: 'custom', label: 'Custom' },
                ]}
                value={splitMode}
                onChange={(v) => setSplitMode(v as SplitMode)}
                wrap
              />
              {splitMode === 'custom' && (
                <PercentInputs
                  members={group.members}
                  nameOf={nameOf}
                  value={customDraft}
                  onChange={setCustomDraft}
                />
              )}
            </div>
          )}
        </section>
      )}

      <Field label="Date">
        <input
          type="date"
          aria-label="Date"
          className={input}
          value={occurredOn}
          onChange={(e) => setOccurredOn(e.target.value)}
        />
      </Field>

      {save.error && <ErrorText>{save.error.message}</ErrorText>}
      {remove.error && <ErrorText>{remove.error.message}</ErrorText>}

      <button
        type="submit"
        disabled={save.isPending || customInvalid}
        className="w-full rounded-xl bg-teal-700 py-3 font-semibold text-white shadow disabled:opacity-50"
      >
        {save.isPending ? 'Saving…' : 'Save'}
      </button>

      {existing && (
        <button
          type="button"
          onClick={handleDelete}
          disabled={remove.isPending}
          className="w-full rounded-xl border border-rose-200 bg-white py-3 font-medium text-rose-700"
        >
          Delete
        </button>
      )}
    </form>
  );
}

function initialSplit(
  existing: Expense | undefined,
  meId: string,
  partnerId: string,
  memberIds: string[],
): { mode: SplitMode; draft: PercentDraft } {
  const even = draftFromPercents({ [meId]: 50, [partnerId]: 50 }, memberIds);
  if (!existing || existing.kind === 'transfer' || !existing.splitOverridden) {
    return { mode: 'default', draft: even };
  }
  const percents = sharesToPercents(existing.shares, existing.amountCents, memberIds);
  const mode: SplitMode =
    percents[meId] === 100 ? 'mine' : percents[partnerId] === 100 ? 'theirs' : 'custom';
  return { mode, draft: mode === 'custom' ? draftFromPercents(percents, memberIds) : even };
}

const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900';

const chip = (active: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm ${
    active ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white text-slate-700'
  }`;

function Field({ label, error, children }: { label: string; error?: string | null; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-slate-600">{label}</p>
      {children}
      {error && <p className="mt-1 text-sm text-rose-700">{error}</p>}
    </div>
  );
}

function Toggle({
  label,
  options,
  value,
  onChange,
  wrap = false,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  wrap?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={`flex gap-2 ${wrap ? 'flex-wrap' : ''}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`${chip(o.value === value)} ${wrap ? '' : 'flex-1'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
