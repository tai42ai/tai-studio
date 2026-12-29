import type { ApiClient } from '@tai42/api-client';
import { completionOwed, refusalReaders } from '@tai42/test-support';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MembersPage } from './MembersPage';
import { wrapper } from './test-utils';

const DISABLED = 'the principal was disabled; its enforcement was not refreshed';
const REMOVED = 'the principal was removed; its enforcement was not refreshed';

const ada = {
  id: 'p-hand',
  email: null,
  role: 'editor',
  created_at: '2026-07-11T00:00:00Z',
  principals: [{ user_id: 'p-hand', display_name: 'Ada', disabled: false, role: 'editor' }],
  disabled: false,
  handle: null,
  provider_name: null,
  action_keys: [],
};

describe('MembersPage — two acts that land with their completion owed', () => {
  it.each(['held until both are answered', 'answered at once'])(
    'says the text of the later act, the reads %s',
    async (reads) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let ready = Promise.resolve();
      const client = {
        ...refusalReaders,
        listMembers: vi.fn(() => ready.then(() => ({ members: [ada], invites: [] }))),
        listMemberActions: vi.fn().mockResolvedValue({ actions: [] }),
        updatePrincipal: vi.fn().mockRejectedValue(completionOwed(DISABLED)),
        getPrincipalEnd: vi.fn().mockResolvedValue({ owns: [], used_by_others: [] }),
        deletePrincipal: vi.fn().mockRejectedValue(completionOwed(REMOVED)),
      } as unknown as ApiClient;
      render(<MembersPage search={{}} />, { wrapper: wrapper(client) });
      const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
      const actOnAda = async (item: string, name: string, button: string): Promise<void> => {
        const group = await screen.findByRole('group', { name: 'Actions for Ada' });
        await user.click(within(group).getByRole('button', { name: 'Actions for Ada' }));
        await user.click(screen.getByRole('menuitem', { name: item }));
        const act = within(screen.getByRole('dialog', { name })).getByRole('button', {
          name: button,
        });
        await waitFor(() => {
          expect(act).toBeEnabled();
        });
        await user.click(act);
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBeNull();
        });
      };
      await screen.findByRole('group', { name: 'Actions for Ada' });

      if (reads !== 'answered at once') ready = held;
      await actOnAda('Disable', 'Disable Ada', 'Disable');
      await actOnAda('Remove…', 'Remove Ada?', 'Remove');
      release();

      expect(await screen.findByText(REMOVED)).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(1);
    },
  );
});
