import { useLocation, useNavigate } from 'react-router';
import { ErrorText } from '../components/Layout';
import { useBackend } from '../services/context';
import { useSignIn } from '../services/queries';

const AUTH_ERRORS: Record<string, string> = {
  not_allowed: "This Google account isn't allowed to use Splitsy.",
};

export function SignInPage() {
  const backend = useBackend();
  const signIn = useSignIn();
  const location = useLocation();
  const navigate = useNavigate();
  // Whatever URL the user was on (a deep link, or Settings after signing out), start on Home.
  const signInTo = (email?: string) =>
    signIn.mutate(email, { onSuccess: () => navigate('/', { replace: true }) });
  // The real backend redirects back with ?auth_error=... when Google sign-in is refused.
  const authError = new URLSearchParams(location.search).get('auth_error');
  const error = signIn.error?.message ?? (authError ? (AUTH_ERRORS[authError] ?? 'Sign-in failed.') : null);

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <div className="text-center">
        <img src="/icon.svg" alt="" className="mx-auto h-16 w-16" />
        <h1 className="mt-4 text-3xl font-bold text-slate-900">Splitsy</h1>
        <p className="mt-1 text-slate-500">Shared expenses and a live balance for two.</p>
      </div>

      {error && <ErrorText>{error}</ErrorText>}

      {backend.demoAccounts ? (
        <div className="space-y-3">
          <p className="text-center text-sm text-slate-500">
            Demo mode: Google sign-in is simulated. Pick an account.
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
        <button
          type="button"
          disabled={signIn.isPending}
          onClick={() => signInTo()}
          className="w-full rounded-xl bg-teal-700 px-4 py-3 font-semibold text-white disabled:opacity-60"
        >
          Sign in with Google
        </button>
      )}
    </div>
  );
}
