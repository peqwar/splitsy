import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { UndoProvider } from './components/UndoToast';
import { BackendError, type Backend } from './services';
import { BackendProvider } from './services/context';
import { queryKeys } from './services/queries';

export function createQueryClient(options: { retry?: boolean } = {}): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // A 401 anywhere means the session is gone: drop back to the sign-in screen.
      onError: (error) => {
        if (error instanceof BackendError && error.status === 401) {
          client.setQueryData(queryKeys.session, null);
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: options.retry === false ? false : (count, error) =>
          count < 2 && !(error instanceof BackendError && error.status >= 400 && error.status < 500),
      },
    },
  });
  return client;
}

export function AppProviders({
  backend,
  queryClient,
  children,
}: {
  backend: Backend;
  queryClient?: QueryClient;
  children: ReactNode;
}) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  return (
    <BackendProvider backend={backend}>
      <QueryClientProvider client={client}>
        <UndoProvider>{children}</UndoProvider>
      </QueryClientProvider>
    </BackendProvider>
  );
}
