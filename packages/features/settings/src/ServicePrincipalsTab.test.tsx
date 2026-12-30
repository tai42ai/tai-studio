import { type ApiClient, ApiError, type ListedPrincipal } from '@tai42/api-client';
import {
  cancelDialog,
  completionOwed,
  heldWrite,
  refocusWindow,
  unheldLineEnds,
} from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ServicePrincipalsTab } from './ServicePrincipalsTab';
import { fullProjection, renderWithProviders } from './test-utils';

function principal(overrides: Partial<ListedPrincipal>): ListedPrincipal {
  return {
    user_id: 'p-robot',
    display_name: 'Robot',
    kind: 'service',
    created_at: '2026-07-11T00:00:00Z',
    created_by: 'p-admin',
    disabled: false,
    role: 'viewer',
    ...overrides,
  };
}

const LISTING: ListedPrincipal[] = [
  principal({ user_id: 'p-zed', display_name: 'Zed', role: null, disabled: true }),
  principal({ user_id: 'p-admin', display_name: 'Admin', kind: 'human', role: 'admin' }),
  principal({ user_id: 'p-dep', display_name: 'Deployment', kind: 'deployment', role: null }),
  principal({}),
];

function renderTab(client: Partial<ApiClient>) {
  const api = {
    listPrincipals: vi.fn().mockResolvedValue(LISTING),
    listRoles: vi.fn().mockResolvedValue([{ name: 'viewer' }, { name: 'editor' }]),
    ...client,
  };
  const onOwed = vi.fn();
  renderWithProviders(<ServicePrincipalsTab onOwed={onOwed} lineEnds={unheldLineEnds} />, {
    client: api as unknown as ApiClient,
    projection: fullProjection(),
  });
  return { ...api, onOwed };
}

describe('ServicePrincipalsTab', () => {
  it('lists the service principals alone, in display-name order, with their role and status', async () => {
    renderTab({});
    await screen.findByRole('rowheader', { name: 'Robot' });
    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Name', 'ID', 'Role', 'Status', 'Created', 'Actions']);
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Robot', 'Zed']);
    expect(within(table).getByText('p-robot')).toBeInTheDocument();
    expect(within(table).getByText('viewer')).toBeInTheDocument();
    expect(within(table).getByText('No role')).toBeInTheDocument();
    expect(within(table).getByText('Active')).toBeInTheDocument();
    expect(within(table).getByText('Disabled')).toBeInTheDocument();
    expect(
      screen.getByText(
        "A service principal holds API keys and never signs in; its things are the deployment's, and its notices reach every administrator on the Notifications page.",
      ),
    ).toBeInTheDocument();
  });

  it('shows the empty text where no service principal exists', async () => {
    renderTab({ listPrincipals: vi.fn().mockResolvedValue([LISTING[1]]) });
    expect(await screen.findByText('No service principals')).toBeInTheDocument();
    expect(
      screen.getByText('Create one here, or when minting a key on the API keys tab.'),
    ).toBeInTheDocument();
  });

  it("shows the opening read's failure with Retry", async () => {
    const listPrincipals = vi
      .fn()
      .mockRejectedValueOnce(new Error('principals down'))
      .mockResolvedValueOnce(LISTING);
    renderTab({ listPrincipals });
    expect(await screen.findByText('principals down')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('rowheader', { name: 'Robot' })).toBeInTheDocument();
  });

  it('says a failed re-read of the listing over its rows in its own line, with Retry', async () => {
    let down = false;
    const listPrincipals = vi.fn(() =>
      down ? Promise.reject(new ApiError('principals down', 502)) : Promise.resolve(LISTING),
    );
    renderTab({ listPrincipals });
    await screen.findByRole('rowheader', { name: 'Robot' });
    down = true;
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh service principals: principals down'),
    ).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Robot' })).toBeInTheDocument();
    down = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    });
  });

  it('creates a service principal and reads the listing again', async () => {
    const createPrincipal = vi.fn().mockResolvedValue(principal({ user_id: 'p-new' }));
    const api = renderTab({ createPrincipal });
    const user = userEvent.setup();
    await screen.findByRole('rowheader', { name: 'Robot' });
    await user.click(screen.getByRole('button', { name: 'Create a service principal' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create a service principal' });
    expect(dialog).toHaveAccessibleDescription(
      "A service principal holds API keys and never signs in; its things are the deployment's.",
    );
    await user.type(within(dialog).getByRole('textbox', { name: 'Display name' }), 'Bot');
    await user.click(await within(dialog).findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create principal' }));
    await waitFor(() => {
      expect(createPrincipal).toHaveBeenCalledWith({
        kind: 'service',
        display_name: 'Bot',
        role: 'editor',
      });
    });
    await waitFor(() => {
      expect(api.listPrincipals).toHaveBeenCalledTimes(2);
    });
  });

  it("opens a principal's team things with the administrators told", async () => {
    const listTeamThings = vi.fn().mockResolvedValue({
      items: [{ kind: 'schedules', name: 'nightly', owner: 'p-robot', enabled: false }],
      next: null,
    });
    renderTab({
      listTeamThings,
      listMembers: vi.fn().mockResolvedValue({ members: [], invites: [] }),
    });
    const user = userEvent.setup();
    await screen.findByRole('rowheader', { name: 'Robot' });
    const table = screen.getByRole('table');
    const row = within(table).getByRole('rowheader', { name: 'Robot' }).closest('tr');
    if (row === null) throw new Error('no Robot row');
    await user.click(within(row).getByRole('button', { name: 'Team things…' }));
    expect(await screen.findByRole('dialog', { name: 'Team things of Robot' })).toBeInTheDocument();
    expect(listTeamThings).toHaveBeenCalledWith({ owner: ['p-robot'] }, expect.anything());
    await user.click(await screen.findByRole('button', { name: 'Actions for nightly' }));
    await user.click(screen.getByRole('menuitem', { name: 'Transfer…' }));
    expect(
      within(await screen.findByRole('dialog', { name: 'Transfer nightly' })).getByText(
        /The administrators are told\.$/,
      ),
    ).toBeInTheDocument();
  });

  it("reads the listing again after a landed act that owes its completion, then hands the server's text to its page", async () => {
    const text = 'the principal was disabled; its enforcement was not refreshed';
    const api = renderTab({ updatePrincipal: vi.fn().mockRejectedValue(completionOwed(text)) });
    const user = userEvent.setup();
    await screen.findByRole('rowheader', { name: 'Robot' });
    await user.click(screen.getByRole('button', { name: 'Actions for Robot' }));
    await user.click(screen.getByRole('menuitem', { name: 'Disable' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Disable Robot' })).getByRole('button', {
        name: 'Disable',
      }),
    );
    await waitFor(() => {
      expect(api.onOwed.mock.calls).toEqual([[text, expect.any(Promise)]]);
    });
    expect(api.listPrincipals).toHaveBeenCalledTimes(2);
  });

  it('shows the stored role after a change that answered an error though it landed', async () => {
    const listPrincipals = vi
      .fn()
      .mockResolvedValueOnce(LISTING)
      .mockResolvedValue([principal({ role: 'editor' })]);
    renderTab({
      listPrincipals,
      updatePrincipal: vi.fn().mockRejectedValue(new ApiError('the answer was lost', 502)),
    });
    const user = userEvent.setup();
    await screen.findByRole('rowheader', { name: 'Robot' });
    await user.click(screen.getByRole('button', { name: 'Actions for Robot' }));
    await user.click(screen.getByRole('menuitem', { name: 'Change role…' }));
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('the answer was lost')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('editor')).toBeInTheDocument();
    expect(screen.queryByText('viewer')).toBeNull();
  });

  it('leaves the create opened since, and what is typed there, where a cancelled one lands', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const create = heldWrite();
    const api = renderTab({ createPrincipal: create.write });
    await screen.findByRole('rowheader', { name: 'Robot' });
    await user.click(screen.getByRole('button', { name: 'Create a service principal' }));
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Bot');
    await user.click(await screen.findByRole('combobox', { name: 'Role' }));
    await user.click(await screen.findByRole('option', { name: 'editor' }));
    await user.click(screen.getByRole('button', { name: 'Create principal' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: 'Create a service principal' }));
    await user.type(screen.getByRole('textbox', { name: 'Display name' }), 'Relay');

    await create.land(principal({ user_id: 'p-new' }));
    expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue('Relay');
    expect(api.listPrincipals).toHaveBeenCalledTimes(2);
  });

  it('removes a service principal with the choice over what it owns, and reads the listing again', async () => {
    const user = userEvent.setup();
    const { deletePrincipal, listPrincipals } = renderTab({
      getPrincipalEnd: vi.fn().mockResolvedValue({
        owns: [{ kind: 'schedules', noun: 'schedules', names: ['nightly'] }],
        used_by_others: [],
      }),
      deletePrincipal: vi.fn().mockResolvedValue({}),
    });
    await user.click(await screen.findByRole('button', { name: 'Actions for Robot' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Remove Robot?' }));
    expect(await dialog.findByText('Owns 1 schedules')).toBeInTheDocument();
    await user.click(dialog.getByRole('radio', { name: 'Keep them as mine' }));
    await user.click(dialog.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(listPrincipals).toHaveBeenCalledTimes(2);
    });
    expect(deletePrincipal).toHaveBeenCalledWith('p-robot', { owned: 'keep' });
  });
});
