import { type ApiClient, ApiError, type TeamThing } from '@tai42/api-client';
import { focusManager } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TeamThingsDialog } from './TeamThingsDialog';
import { adminProjection, wrapper } from './test-utils';

const PRIVATE: TeamThing = { kind: 'presets', name: 'digest', owner: 'p-1', enabled: true };
const DISABLED: TeamThing = { kind: 'schedules', name: 'nightly', owner: 'p-1', enabled: false };
const OWN: TeamThing = { kind: 'hooks', name: 'on-alert', owner: 'p-admin', enabled: false };

const SUBJECT = { name: 'alice@example.com', owners: ['p-1'], isOwn: false };

function renderDialog(overrides: Partial<ApiClient> = {}, subject = SUBJECT) {
  const client = {
    listTeamThings: vi.fn().mockResolvedValue({ items: [PRIVATE, DISABLED], next: null }),
    transferTeamThing: vi.fn().mockResolvedValue({}),
    disableTeamThing: vi.fn().mockResolvedValue(PRIVATE),
    enableTeamThing: vi.fn().mockResolvedValue(DISABLED),
    listMembers: vi.fn().mockResolvedValue({
      members: [
        {
          id: 'm-0',
          email: 'admin@example.com',
          role: null,
          created_at: '2026-07-11T00:00:00Z',
          principals: [{ user_id: 'p-admin', disabled: false, role: null }],
          disabled: false,
          handle: 'h-0',
          provider_name: 'Alpha',
          action_keys: [],
        },
      ],
      invites: [],
    }),
    listPrincipals: vi.fn().mockResolvedValue([]),
    ...overrides,
  } as unknown as ApiClient;
  render(<TeamThingsDialog subject={subject} onClose={vi.fn()} />, {
    wrapper: wrapper(client, adminProjection()),
  });
  return client;
}

async function openRowAct(rowName: string, act: string): Promise<void> {
  const user = userEvent.setup();
  const row = (await screen.findAllByTestId('team-thing-row')).find((r) =>
    within(r).queryByText(rowName),
  );
  if (row === undefined) throw new Error(`no row ${rowName}`);
  await user.click(within(row).getByRole('button', { name: `Actions for ${rowName}` }));
  await user.click(screen.getByRole('menuitem', { name: act }));
}

describe('TeamThingsDialog', () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("keeps the rows over a failed re-read, said on the dialog's line", async () => {
    renderDialog({
      listTeamThings: vi
        .fn()
        .mockResolvedValueOnce({ items: [PRIVATE], next: null })
        .mockRejectedValue(new Error('view down')),
    });
    const dialog = await screen.findByRole('dialog', { name: 'Team things of alice@example.com' });
    expect(await within(dialog).findByText('digest')).toBeInTheDocument();
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(
      await within(dialog).findByText(
        'Could not refresh team things of alice@example.com: view down',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('digest')).toBeInTheDocument();
  });

  it('keeps the rows when Show more fails, its error and Retry under them', async () => {
    const listTeamThings = vi
      .fn()
      .mockResolvedValueOnce({ items: [PRIVATE], next: { kind: 'presets', name: 'digest' } })
      .mockRejectedValueOnce(new Error('page down'))
      .mockResolvedValueOnce({ items: [DISABLED], next: null });
    renderDialog({ listTeamThings });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('page down')).toBeInTheDocument();
    expect(screen.getByText('digest')).toBeInTheDocument();
    expect(screen.queryByText(/^Could not refresh/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('nightly')).toBeInTheDocument();
  });

  it("lists the view's rows over the person's principals with their state", async () => {
    const client = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Team things of alice@example.com' });
    expect(dialog).toHaveAccessibleDescription(
      'Private things and disabled things of alice@example.com. A shared thing that is enabled is not listed.',
    );
    expect(await within(dialog).findByText('digest')).toBeInTheDocument();
    expect(within(dialog).getByText('Disabled')).toBeInTheDocument();
    expect(client.listTeamThings).toHaveBeenCalledWith(['p-1'], null, expect.anything());
  });

  it('shows the empty text', async () => {
    renderDialog({ listTeamThings: vi.fn().mockResolvedValue({ items: [], next: null }) });
    expect(
      await screen.findByText('alice@example.com has no private or disabled things.'),
    ).toBeInTheDocument();
  });

  it('appends the next page from the cursor with Show more', async () => {
    const listTeamThings = vi
      .fn()
      .mockResolvedValueOnce({ items: [PRIVATE], next: { kind: 'presets', name: 'digest' } })
      .mockResolvedValueOnce({ items: [DISABLED], next: null });
    renderDialog({ listTeamThings });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('nightly')).toBeInTheDocument();
    expect(listTeamThings).toHaveBeenLastCalledWith(
      ['p-1'],
      { kind: 'presets', name: 'digest' },
      expect.anything(),
    );
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('disables a row after asking once, then reads the page again', async () => {
    const client = renderDialog();
    await openRowAct('digest', 'Disable');
    const confirm = screen.getByRole('dialog', { name: 'Disable digest' });
    expect(
      within(confirm).getByText(
        'digest can no longer be used, run or fired. Its owner keeps reading it.',
      ),
    ).toBeInTheDocument();
    await userEvent.setup().click(within(confirm).getByRole('button', { name: 'Disable' }));
    await waitFor(() => {
      expect(client.disableTeamThing).toHaveBeenCalledWith('presets', 'digest');
    });
    await waitFor(() => {
      expect(client.listTeamThings).toHaveBeenCalledTimes(2);
    });
  });

  it('transfers to the picked person, the caller preselected and marked', async () => {
    const client = renderDialog();
    await openRowAct('nightly', 'Transfer…');
    const confirm = screen.getByRole('dialog', { name: 'Transfer nightly' });
    expect(
      within(confirm).getByText(
        'The thing keeps its sharing and its key; it fires again when its new owner sets a key of their own. Its owner is told.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(confirm).getByRole('combobox', { name: 'New owner' })).toHaveTextContent(
        'admin@example.com (you)',
      );
    });
    await userEvent.setup().click(within(confirm).getByRole('button', { name: 'Transfer' }));
    await waitFor(() => {
      expect(client.transferTeamThing).toHaveBeenCalledWith('schedules', 'nightly', 'p-admin');
    });
  });

  it("shows the server's text under the table when an act is refused, the rows read again", async () => {
    const text = 'the notification could not be written';
    const client = renderDialog({
      enableTeamThing: vi.fn().mockRejectedValue(new ApiError(text, 503)),
    });
    await openRowAct('nightly', 'Enable');
    await userEvent.setup().click(
      within(screen.getByRole('dialog', { name: 'Enable nightly' })).getByRole('button', {
        name: 'Enable',
      }),
    );
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    expect(client.listTeamThings).toHaveBeenCalledTimes(2);
  });

  it("offers the caller's own disabled row Enable alone", async () => {
    renderDialog(
      { listTeamThings: vi.fn().mockResolvedValue({ items: [OWN], next: null }) },
      { name: 'admin@example.com', owners: ['p-admin'], isOwn: true },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Actions for on-alert' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Enable']);
  });
});
