import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { AppProviders, createQueryClient } from './AppProviders';
import type { Backend } from './services';
import { createMockBackend } from './services/mockBackend';
import { ALEX, GROUP_ID, SAM } from './services/mockSeed';
import type { ExpenseInput } from './services/types';

/** null = nobody signed in. */
function setup(signedInAs: string | null = 'alex@example.com') {
  const backend = createMockBackend({ withDemoExpenses: false, signedInAs: signedInAs ?? undefined });
  return { backend, user: userEvent.setup() };
}

function renderApp(backend: Backend, path = '/') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders backend={backend} queryClient={createQueryClient({ retry: false })}>
        <App />
      </AppProviders>
    </MemoryRouter>,
  );
}

const groceries = (overrides: Partial<Extract<ExpenseInput, { kind: 'expense' }>> = {}): ExpenseInput => ({
  kind: 'expense',
  amountCents: 5000,
  description: 'Groceries run',
  categoryId: 'c-groceries',
  paidBy: ALEX,
  occurredOn: '2026-12-01',
  split: { type: 'default' },
  ...overrides,
});

const expectBalance = (text: string) =>
  waitFor(() => expect(screen.getByTestId('balance')).toHaveTextContent(text));

describe('navigation', () => {
  it('opens every page at the top, so Home shows the balance', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    const { backend, user } = setup();
    renderApp(backend, '/settings');
    await screen.findByRole('button', { name: 'Sign out' });
    scrollTo.mockClear();

    await user.click(screen.getByRole('link', { name: 'Home' }));

    await expectBalance("You're even");
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });
});

describe('sign-in (US1)', () => {
  it('denies a non-allowlisted account and lets an allowlisted one in', async () => {
    const { backend, user } = setup(null);
    renderApp(backend);

    await user.click(await screen.findByRole('button', { name: /Continue as Jordan/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent("isn't allowed to use Splitsy");

    await user.click(screen.getByRole('button', { name: /Continue as Alex/ }));
    await expectBalance("You're even");
  });

  it('signs in with email and password when the backend has no demo accounts', async () => {
    const { backend, user } = setup(null);
    const signIn = vi.fn(backend.signIn);
    renderApp({ ...backend, demoAccounts: undefined, signIn });

    await user.type(await screen.findByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await expectBalance("You're even");
    expect(signIn).toHaveBeenCalledWith('alex@example.com', 'secret');
  });

  it('signs out back to the sign-in screen', async () => {
    const { backend, user } = setup();
    renderApp(backend, '/settings');
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('button', { name: /Continue as Alex/ })).toBeInTheDocument();
  });

  it.each(['/history', '/settings', '/add'])('lands on Home after signing in from %s', async (path) => {
    const { backend, user } = setup(null);
    renderApp(backend, path);

    await user.click(await screen.findByRole('button', { name: /Continue as Sam/ }));
    await expectBalance("You're even");
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });

  it('lands on Home when signing back in after signing out from Settings', async () => {
    const { backend, user } = setup();
    renderApp(backend, '/settings');
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    await user.click(await screen.findByRole('button', { name: /Continue as Alex/ }));

    await expectBalance("You're even");
    expect(screen.queryByRole('heading', { name: 'Settings' })).not.toBeInTheDocument();
  });
});

describe('add expense (US2, US3)', () => {
  it('adds a Groceries expense with the 60/40 default and updates the balance', async () => {
    const { backend, user } = setup();
    renderApp(backend);
    await expectBalance("You're even");

    await user.click(screen.getByRole('link', { name: '+ Add' }));
    const amount = await screen.findByLabelText('Amount');
    expect(amount).toHaveFocus();
    expect(within(screen.getByRole('group', { name: 'Paid by' })).getByRole('button', { name: 'You' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.type(amount, '50');
    await user.click(screen.getByRole('button', { name: 'Groceries' }));
    expect(screen.getByTestId('split-summary')).toHaveTextContent('You 60% · Sam 40%');
    expect(screen.getByTestId('share-preview')).toHaveTextContent('You $30.00 · Sam $20.00');

    await user.type(screen.getByLabelText('Description'), 'Weekly shop');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await expectBalance('Sam owes you $20.00');
    const rows = screen.getAllByTestId('expense-row');
    expect(rows[0]).toHaveTextContent('Weekly shop');
    expect(rows[0]).toHaveTextContent('$50.00');
  });

  it('shows the leftover cent going to the payer', async () => {
    const { backend, user } = setup();
    renderApp(backend, '/add');
    await user.type(await screen.findByLabelText('Amount'), '10.01');
    await user.click(screen.getByRole('button', { name: 'General' }));
    expect(screen.getByTestId('share-preview')).toHaveTextContent('You $5.01 · Sam $5.00');
  });

  it.each(['', '0', '-5', '1.234'])('rejects amount %j and stores nothing', async (value) => {
    const { backend, user } = setup();
    renderApp(backend, '/add');
    const amount = await screen.findByLabelText('Amount');
    if (value) await user.type(amount, value);
    await user.click(screen.getByRole('button', { name: 'General' }));
    await user.type(screen.getByLabelText('Description'), 'Something');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText(/Enter an amount greater than 0/)).toBeInTheDocument();
    expect(await backend.listExpenses(GROUP_ID)).toHaveLength(0);
  });
});

describe('split override (US4)', () => {
  it('disables save while a custom split does not add up to 100', async () => {
    const { backend, user } = setup();
    renderApp(backend, '/add');
    await user.type(await screen.findByLabelText('Amount'), '40');
    await user.click(screen.getByRole('button', { name: 'General' }));
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: 'Custom' }));

    const mine = screen.getByLabelText('Your %');
    await user.clear(mine);
    await user.type(mine, '60');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByTestId('split-summary')).toHaveTextContent("Percentages don't add up to 100");

    const partner = screen.getByLabelText('Sam %');
    await user.clear(partner);
    await user.type(partner, '40');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('"100% theirs" puts the whole expense on the partner and marks it as overridden', async () => {
    const { backend, user } = setup();
    renderApp(backend, '/add');
    await user.type(await screen.findByLabelText('Amount'), '40');
    await user.click(screen.getByRole('button', { name: 'General' }));
    await user.type(screen.getByLabelText('Description'), 'Sam’s shoes');
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: '100% theirs' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await expectBalance('Sam owes you $40.00');
    expect(screen.getByTestId('expense-row')).toHaveTextContent('custom split');
    const general = (await backend.listCategories(GROUP_ID)).find((c) => c.id === 'c-general')!;
    expect(general.defaultSplit).toEqual({ [ALEX]: 50, [SAM]: 50 });
  });
});

describe('transfer (US6)', () => {
  it('a transfer from the partner evens the balance', async () => {
    const { backend, user } = setup();
    await backend.createExpense(GROUP_ID, groceries());
    renderApp(backend);
    await expectBalance('Sam owes you $20.00');

    await user.click(screen.getByRole('link', { name: 'Log transfer' }));
    await user.type(await screen.findByLabelText('Amount'), '20');
    expect(screen.queryByRole('group', { name: 'Category' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Split' })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'From' })).getByRole('button', { name: 'Sam' }));
    expect(screen.getByText(/^To:/)).toHaveTextContent('To: You');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await expectBalance("You're even");
    expect(screen.getAllByTestId('expense-row')[0]).toHaveTextContent('Sam → You');
  });
});

describe('edit and delete (US7)', () => {
  it('editing the amount recomputes shares and the balance', async () => {
    const { backend, user } = setup();
    await backend.createExpense(GROUP_ID, groceries());
    renderApp(backend);
    await user.click(await screen.findByRole('link', { name: /Groceries run/ }));

    const amount = await screen.findByLabelText('Amount');
    expect(amount).toHaveValue('50.00');
    await user.clear(amount);
    await user.type(amount, '100');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await expectBalance('Sam owes you $40.00');
  });

  it('deletes with an undo', async () => {
    const { backend, user } = setup();
    await backend.createExpense(GROUP_ID, groceries());
    renderApp(backend);
    await user.click(await screen.findByRole('link', { name: /Groceries run/ }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));

    await expectBalance("You're even");
    expect(screen.queryByTestId('expense-row')).not.toBeInTheDocument();

    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    await expectBalance('Sam owes you $20.00');
    expect(screen.getByTestId('expense-row')).toHaveTextContent('Groceries run');
  });
});

describe('history (US7)', () => {
  it('groups by month newest first and combines filters', async () => {
    const { backend, user } = setup();
    await backend.createExpense(GROUP_ID, groceries({ description: 'Oct shop', occurredOn: '2026-10-10' }));
    await backend.createExpense(GROUP_ID, groceries({ description: 'Nov shop', occurredOn: '2026-11-10' }));
    await backend.createExpense(
      GROUP_ID,
      groceries({ description: 'Nov dinner', occurredOn: '2026-11-20', categoryId: 'c-dining', paidBy: SAM }),
    );
    renderApp(backend, '/history');

    const sections = await screen.findAllByRole('region', { name: /2026/ });
    expect(sections.map((s) => s.getAttribute('aria-label'))).toEqual(['November 2026', 'October 2026']);

    await user.selectOptions(screen.getByLabelText('Category'), 'Groceries');
    await waitFor(() => expect(screen.getAllByTestId('expense-row')).toHaveLength(2));

    await user.selectOptions(screen.getByLabelText('Paid by'), 'Sam');
    expect(await screen.findByText('Nothing matches these filters.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(screen.getAllByTestId('expense-row')).toHaveLength(3));
  });
});

describe('category settings (US8)', () => {
  it('a new default applies to new expenses and past ones keep their shares', async () => {
    const { backend, user } = setup();
    const past = await backend.createExpense(GROUP_ID, groceries());
    renderApp(backend, '/settings');

    await user.click(await screen.findByRole('button', { name: 'Edit Groceries' }));
    const form = screen.getByRole('form', { name: 'Edit Groceries' });
    const mine = within(form).getByLabelText('Your %');
    const partner = within(form).getByLabelText('Sam %');
    await user.clear(mine);
    await user.type(mine, '50');
    await user.clear(partner);
    await user.type(partner, '50');
    await user.click(within(form).getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: 'Edit Groceries' })).toBeInTheDocument();
    const updated = (await backend.listCategories(GROUP_ID)).find((c) => c.id === 'c-groceries')!;
    expect(updated.defaultSplit).toEqual({ [ALEX]: 50, [SAM]: 50 });
    expect((await backend.getExpense(past.id)).shares).toEqual({ [ALEX]: 3000, [SAM]: 2000 });
  });

  it('removing a category archives it and hides it from the picker', async () => {
    const { backend, user } = setup();
    renderApp(backend, '/settings');
    await user.click(await screen.findByRole('button', { name: 'Remove Dining out' }));
    expect(await screen.findByRole('button', { name: 'Restore Dining out' })).toBeInTheDocument();

    const dining = (await backend.listCategories(GROUP_ID)).find((c) => c.name === 'Dining out');
    expect(dining?.archived).toBe(true);
  });
});
