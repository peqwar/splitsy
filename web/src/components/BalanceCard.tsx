import { describeBalance } from '../lib/balance';
import { useCurrentSession } from '../services/context';
import { useBalance } from '../services/queries';

export function BalanceCard() {
  const { group, memberId, partner } = useCurrentSession();
  const balance = useBalance(group.id);

  let text = 'Loading balance…';
  let tone = 'bg-slate-700';
  if (balance.isError) {
    text = "Couldn't load the balance";
  } else if (balance.data) {
    const mine = balance.data.find((b) => b.memberId === memberId)?.netCents ?? 0;
    text = describeBalance(mine, partner.displayName);
    tone = mine > 0 ? 'bg-teal-700' : mine < 0 ? 'bg-rose-700' : 'bg-slate-700';
  }

  return (
    <section aria-label="Balance" className={`rounded-2xl px-5 py-6 text-white shadow ${tone}`}>
      <p className="text-sm opacity-80">Balance</p>
      <p data-testid="balance" className="mt-1 text-2xl font-bold">
        {text}
      </p>
    </section>
  );
}
