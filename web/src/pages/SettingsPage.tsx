import { useState, type FormEvent } from 'react';
import { ErrorText, Message, PageTitle } from '../components/Layout';
import {
  draftFromPercents,
  formatSplit,
  PercentInputs,
  percentsFromDraft,
  type PercentDraft,
} from '../components/PercentInputs';
import { useBackend, useCurrentSession } from '../services/context';
import {
  useCategories,
  useCreateCategory,
  useResetDemoData,
  useSignOut,
  useUpdateCategory,
} from '../services/queries';
import type { Category } from '../services/types';

export function SettingsPage() {
  const backend = useBackend();
  const { group, user, memberIds } = useCurrentSession();
  const categories = useCategories(group.id);
  const update = useUpdateCategory(group.id);
  const signOut = useSignOut();
  const reset = useResetDemoData();

  const active = categories.data?.filter((c) => !c.archived) ?? [];
  const archived = categories.data?.filter((c) => c.archived) ?? [];

  return (
    <div className="space-y-6">
      <PageTitle>Settings</PageTitle>

      <section aria-label="Categories" className="space-y-3">
        <h2 className={heading}>Categories and default splits</h2>
        {categories.isPending ? (
          <Message>Loading…</Message>
        ) : categories.isError ? (
          <ErrorText>Couldn't load categories.</ErrorText>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl bg-white shadow-sm">
            {active.map((c) => (
              <li key={c.id}>
                <CategoryRow category={c} />
              </li>
            ))}
          </ul>
        )}
        <NewCategoryForm key={categories.data?.length ?? 0} memberIds={memberIds} />
      </section>

      {archived.length > 0 && (
        <section aria-label="Archived categories" className="space-y-2">
          <h2 className={heading}>Archived</h2>
          <ul className="divide-y divide-slate-100 rounded-xl bg-white shadow-sm">
            {archived.map((c) => (
              <li key={c.id} className="flex items-center justify-between px-4 py-3">
                <span className="text-slate-500">{c.name}</span>
                <button
                  type="button"
                  className="text-sm font-medium text-teal-700"
                  onClick={() => update.mutate({ id: c.id, patch: { archived: false } })}
                >
                  Restore {c.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Account" className="space-y-2">
        <h2 className={heading}>Account</h2>
        <div className="flex items-center justify-between rounded-xl bg-white px-4 py-3 shadow-sm">
          <span className="text-sm text-slate-600">{user.email}</span>
          <button
            type="button"
            className="text-sm font-medium text-rose-700"
            onClick={() => signOut.mutate()}
          >
            Sign out
          </button>
        </div>
        {backend.resetDemoData && (
          <button
            type="button"
            className="text-sm text-slate-500 underline"
            disabled={reset.isPending}
            onClick={() => reset.mutate()}
          >
            {reset.isSuccess ? 'Demo data restored' : 'Reset demo data'}
          </button>
        )}
      </section>
    </div>
  );
}

function CategoryRow({ category }: { category: Category }) {
  const { group, memberIds, nameOf } = useCurrentSession();
  const update = useUpdateCategory(group.id);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [draft, setDraft] = useState<PercentDraft>(() => draftFromPercents(category.defaultSplit, memberIds));
  const percents = percentsFromDraft(draft, memberIds);

  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="font-medium text-slate-900">{category.name}</p>
          <p className="text-sm text-slate-500">{formatSplit(category.defaultSplit, group.members, nameOf)}</p>
        </div>
        <div className="flex gap-3 text-sm font-medium">
          <button type="button" className="text-teal-700" onClick={() => setEditing(true)}>
            Edit <span className="sr-only">{category.name}</span>
          </button>
          <button
            type="button"
            className="text-slate-500"
            onClick={() => update.mutate({ id: category.id, patch: { archived: true } })}
          >
            Remove <span className="sr-only">{category.name}</span>
          </button>
        </div>
      </div>
    );
  }

  function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!percents || !name.trim()) return;
    update.mutate(
      { id: category.id, patch: { name, defaultSplit: percents } },
      { onSuccess: () => setEditing(false) },
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-3 px-4 py-3" aria-label={`Edit ${category.name}`}>
      <label className="block text-sm text-slate-600">
        Name
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <PercentInputs members={group.members} nameOf={nameOf} value={draft} onChange={setDraft} />
      {update.error && <ErrorText>{update.error.message}</ErrorText>}
      <div className="flex gap-3">
        <button type="submit" disabled={!percents || !name.trim()} className={primary}>
          Save
        </button>
        <button type="button" className="text-sm text-slate-500" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
      <p className="text-xs text-slate-500">New expenses use the new split. Past expenses keep theirs.</p>
    </form>
  );
}

function NewCategoryForm({ memberIds }: { memberIds: string[] }) {
  const { group, nameOf } = useCurrentSession();
  const create = useCreateCategory(group.id);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState<PercentDraft>(() =>
    Object.fromEntries(memberIds.map((id) => [id, String(100 / memberIds.length)])),
  );
  const percents = percentsFromDraft(draft, memberIds);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!percents || !name.trim()) return;
    create.mutate({ name, defaultSplit: percents });
  }

  return (
    <form onSubmit={handleSubmit} aria-label="New category" className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <label className="block text-sm text-slate-600">
        New category
        <input
          className={input}
          placeholder="e.g. Pets"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <PercentInputs members={group.members} nameOf={nameOf} value={draft} onChange={setDraft} />
      {create.error && <ErrorText>{create.error.message}</ErrorText>}
      <button type="submit" disabled={!percents || !name.trim() || create.isPending} className={primary}>
        Add category
      </button>
    </form>
  );
}

const heading = 'text-sm font-semibold uppercase tracking-wide text-slate-500';
const input = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900';
const primary = 'rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
