import type { TeamThing } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { TeamThingActDialog } from './team-thing-act-dialog';
import { directoryRead, memberRow, renderAsAdmin } from './test-principal-harness';

const NIGHTLY: TeamThing = { kind: 'schedules', name: 'nightly', owner: 'p-1', enabled: false };

describe('TeamThingActDialog', () => {
  it("shows a failed re-read of the directory as the confirm's line, the picker kept", async () => {
    const refetch = vi.fn(() => Promise.resolve());
    renderAsAdmin(
      <TeamThingActDialog
        act="transfer"
        row={NIGHTLY}
        told="owner"
        directory={directoryRead([memberRow('m-1', 'alice@example.com', ['p-a'])], {
          isRefetchError: true,
          error: new Error('directory down'),
          refetch,
        })}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Transfer nightly' });
    expect(
      within(dialog).getByText('Could not refresh people: directory down'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'New owner' })).toBeInTheDocument();
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('holds Transfer until a person is picked', () => {
    renderAsAdmin(
      <TeamThingActDialog
        act="transfer"
        row={NIGHTLY}
        told="owner"
        directory={directoryRead([memberRow('m-1', 'alice@example.com', ['p-a'])])}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
        onClose={vi.fn()}
      />,
    );
    expect(
      within(screen.getByRole('dialog', { name: 'Transfer nightly' })).getByRole('button', {
        name: 'Transfer',
      }),
    ).toBeDisabled();
  });

  it('sends the picked person with Transfer', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    renderAsAdmin(
      <TeamThingActDialog
        act="transfer"
        row={NIGHTLY}
        told="administrators"
        directory={directoryRead([memberRow('m-1', 'alice@example.com', ['p-a'])])}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );
    const user = userEvent.setup();
    const dialog = screen.getByRole('dialog', { name: 'Transfer nightly' });
    await user.click(within(dialog).getByRole('combobox', { name: 'New owner' }));
    await user.click(screen.getByRole('option', { name: 'alice@example.com' }));
    await user.click(within(dialog).getByRole('button', { name: 'Transfer' }));
    expect(onConfirm).toHaveBeenCalledWith('p-a');
  });
});
