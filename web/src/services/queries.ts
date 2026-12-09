import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBackend } from './context';
import type { CategoryInput, CategoryPatch, ExpenseFilters, ExpenseInput } from './types';

/** TanStack Query bindings over the Backend. Components use these, never the Backend directly for data. */

export const queryKeys = {
  session: ['session'] as const,
  balance: (groupId: string) => ['balance', groupId] as const,
  expenses: (groupId: string, filters: ExpenseFilters = {}) => ['expenses', groupId, filters] as const,
  expense: (id: string) => ['expense', id] as const,
  categories: (groupId: string) => ['categories', groupId] as const,
};

export function useSession() {
  const backend = useBackend();
  return useQuery({ queryKey: queryKeys.session, queryFn: () => backend.getSession() });
}

export function useBalance(groupId: string) {
  const backend = useBackend();
  return useQuery({ queryKey: queryKeys.balance(groupId), queryFn: () => backend.getBalance(groupId) });
}

export function useExpenses(groupId: string, filters: ExpenseFilters = {}) {
  const backend = useBackend();
  return useQuery({
    queryKey: queryKeys.expenses(groupId, filters),
    queryFn: () => backend.listExpenses(groupId, filters),
  });
}

export function useExpense(id: string | undefined) {
  const backend = useBackend();
  return useQuery({
    queryKey: queryKeys.expense(id ?? ''),
    queryFn: () => backend.getExpense(id!),
    enabled: id !== undefined,
  });
}

export function useCategories(groupId: string) {
  const backend = useBackend();
  return useQuery({
    queryKey: queryKeys.categories(groupId),
    queryFn: () => backend.listCategories(groupId),
  });
}

/** Anything that changes the ledger refreshes lists, single expenses and the balance. */
function useInvalidateLedger() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['expenses'] }),
      qc.invalidateQueries({ queryKey: ['expense'] }),
      qc.invalidateQueries({ queryKey: ['balance'] }),
    ]);
}

export function useSaveExpense(groupId: string) {
  const backend = useBackend();
  const invalidate = useInvalidateLedger();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ExpenseInput }) =>
      id ? backend.updateExpense(id, input) : backend.createExpense(groupId, input),
    onSuccess: invalidate,
  });
}

export function useDeleteExpense() {
  const backend = useBackend();
  const invalidate = useInvalidateLedger();
  return useMutation({ mutationFn: (id: string) => backend.deleteExpense(id), onSuccess: invalidate });
}

export function useRestoreExpense() {
  const backend = useBackend();
  const invalidate = useInvalidateLedger();
  return useMutation({ mutationFn: (id: string) => backend.restoreExpense(id), onSuccess: invalidate });
}

export function useCreateCategory(groupId: string) {
  const backend = useBackend();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CategoryInput) => backend.createCategory(groupId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.categories(groupId) }),
  });
}

export function useUpdateCategory(groupId: string) {
  const backend = useBackend();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: CategoryPatch }) =>
      backend.updateCategory(groupId, id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.categories(groupId) }),
  });
}

export function useSignIn() {
  const backend = useBackend();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password?: string }) =>
      backend.signIn(email, password),
    onSuccess: (session) => qc.setQueryData(queryKeys.session, session),
  });
}

export function useSignOut() {
  const backend = useBackend();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => backend.signOut(),
    onSuccess: () => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      qc.setQueryData(queryKeys.session, null);
    },
  });
}

export function useResetDemoData() {
  const backend = useBackend();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await backend.resetDemoData?.();
    },
    onSuccess: () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' }),
  });
}
