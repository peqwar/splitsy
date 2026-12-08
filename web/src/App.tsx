import { Navigate, Route, Routes } from 'react-router';
import { Layout, Message } from './components/Layout';
import { SessionProvider } from './services/context';
import { useSession } from './services/queries';
import { ExpenseFormPage } from './pages/ExpenseFormPage';
import { HistoryPage } from './pages/HistoryPage';
import { HomePage } from './pages/HomePage';
import { SettingsPage } from './pages/SettingsPage';
import { SignInPage } from './pages/SignInPage';

export function App() {
  const session = useSession();

  if (session.isPending) return <Message>Loading…</Message>;
  if (session.isError) {
    return (
      <div className="py-8 text-center">
        <Message>Couldn't reach the server.</Message>
        <button type="button" className="font-medium text-teal-700" onClick={() => session.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (!session.data) return <SignInPage />;

  return (
    <SessionProvider session={session.data}>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/add" element={<ExpenseFormPage />} />
          <Route path="/expenses/:id/edit" element={<ExpenseFormPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </SessionProvider>
  );
}
