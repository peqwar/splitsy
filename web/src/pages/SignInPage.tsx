import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ErrorText } from '../components/Layout';
import { useBackend } from '../services/context';
import { useSignIn } from '../services/queries';

export function SignInPage() {
  const backend = useBackend();
  const signIn = useSignIn();
  const navigate = useNavigate();
  // Whatever URL the user was on (a deep link, or Settings after signing out), start on Home.
  const signInTo = (email: string, password?: string) =>
    signIn.mutate({ email, password }, { onSuccess: () => navigate('/', { replace: true }) });

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <div className="text-center">
        <img src="/icon.svg" alt="" className="mx-auto h-16 w-16" />
        <h1 className="mt-4 text-3xl font-bold text-slate-900">Splitsy</h1>
        <p className="mt-1 text-slate-500">Shared expenses and a live balance for two.</p>
      </div>

      {signIn.error && <ErrorText>{signIn.error.message}</ErrorText>}

      {backend.demoAccounts ? (
        <div className="space-y-3">
          <p className="text-center text-sm text-slate-500">
            Demo mode: sign-in is simulated. Pick an account.
          </p>
          {backend.demoAccounts.map((account) => (
            <button
              key={account.email}
              type="button"
              disabled={signIn.isPending}
              onClick={() => signInTo(account.email)}
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-left shadow-sm disabled:opacity-60"
            >
              <span className="block font-medium text-slate-900">Continue as {account.name}</span>
              <span className="block text-sm text-slate-500">
                {account.email}
                {!account.allowlisted && ' · not on the allowlist'}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <PasswordForm pending={signIn.isPending} onSubmit={signInTo} />
      )}
    </div>
  );
}

function PasswordForm({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (email: string, password: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit(email, password);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <label className="block text-sm text-slate-600">
        Email
        <input
          type="email"
          autoComplete="username"
          required
          className={field}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="block text-sm text-slate-600">
        Password
        <input
          type="password"
          autoComplete="current-password"
          required
          className={field}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-teal-700 px-4 py-3 font-semibold text-white disabled:opacity-60"
      >
        Sign in
      </button>
    </form>
  );
}

const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900';
