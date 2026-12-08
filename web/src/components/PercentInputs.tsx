import { isValidPercents } from '../lib/split';
import type { Member, Percents } from '../services/types';

/** Text values of the percentage inputs, keyed by member id. */
export type PercentDraft = Record<string, string>;

export function draftFromPercents(percents: Percents, memberIds: string[]): PercentDraft {
  return Object.fromEntries(memberIds.map((id) => [id, String(percents[id] ?? 0)]));
}

/** null when any field isn't a whole number 0–100 or they don't add up to 100. */
export function percentsFromDraft(draft: PercentDraft, memberIds: string[]): Percents | null {
  const percents: Percents = {};
  for (const id of memberIds) {
    const raw = (draft[id] ?? '').trim();
    if (!/^\d{1,3}$/.test(raw)) return null;
    percents[id] = Number(raw);
  }
  return isValidPercents(percents, memberIds) ? percents : null;
}

export function PercentInputs({
  members,
  nameOf,
  value,
  onChange,
}: {
  members: Member[];
  nameOf: (memberId: string) => string;
  value: PercentDraft;
  onChange: (next: PercentDraft) => void;
}) {
  const ids = members.map((m) => m.id);
  const valid = percentsFromDraft(value, ids) !== null;
  return (
    <div>
      <div className="flex gap-3">
        {members.map((m) => (
          <label key={m.id} className="flex-1 text-sm text-slate-600">
            {nameOf(m.id) === 'You' ? 'Your %' : `${nameOf(m.id)} %`}
            <input
              inputMode="numeric"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900"
              value={value[m.id] ?? ''}
              onChange={(e) => onChange({ ...value, [m.id]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {!valid && (
        <p className="mt-1 text-sm text-rose-700">Whole numbers that add up to 100.</p>
      )}
    </div>
  );
}

export function formatSplit(percents: Percents, members: Member[], nameOf: (id: string) => string): string {
  return members.map((m) => `${nameOf(m.id)} ${percents[m.id] ?? 0}%`).join(' · ');
}
