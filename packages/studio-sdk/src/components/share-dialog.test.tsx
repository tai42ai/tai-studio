import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithRefusalReaders } from '../test-listing-refusals';
import type { PrincipalListQuery } from './principal-picker';
import { SHARE_NEVER_SHARED_NOTE, ShareDialog, type ShareDialogProps } from './share-dialog';

const IDLE = { isPending: false, failure: null };

const PEOPLE = [
  { user_id: 'u-alice', display_name: 'Alice' },
  { user_id: 'u-bob', display_name: 'Bob' },
];

function listed(data = PEOPLE): PrincipalListQuery {
  return {
    data,
    isPending: false,
    isError: false,
    isLoadingError: false,
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
  };
}

function refused(): PrincipalListQuery {
  return {
    data: undefined,
    isPending: false,
    isError: true,
    isLoadingError: true,
    isRefetchError: false,
    error: Object.assign(new Error('admin only'), { status: 403 }),
    refetch: vi.fn(() => Promise.resolve()),
  };
}

function failed(data?: typeof PEOPLE): PrincipalListQuery {
  return {
    data,
    isPending: false,
    isError: true,
    isLoadingError: data === undefined,
    isRefetchError: data !== undefined,
    error: new Error('bad gateway'),
    refetch: vi.fn(() => Promise.resolve()),
  };
}

function renderShare(overrides: Partial<ShareDialogProps> = {}) {
  const onShare = vi.fn();
  const onUnshare = vi.fn();
  const onClose = vi.fn();
  renderWithRefusalReaders(
    <ShareDialog
      name="planner"
      sharedWith={null}
      principals={listed()}
      onShare={onShare}
      onUnshare={onUnshare}
      shareWrite={IDLE}
      unshareWrite={IDLE}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onShare, onUnshare, onClose, dialog: screen.getByRole('dialog') };
}

describe('ShareDialog', () => {
  it('is named "Share <name>" and carries the kind lead before the shared sentence', () => {
    const { dialog } = renderShare({ lead: 'People you share with can open their own sessions.' });
    expect(dialog).toHaveAccessibleName('Share planner');
    expect(dialog).toHaveAccessibleDescription(
      `People you share with can open their own sessions. ${SHARE_NEVER_SHARED_NOTE}`,
    );
  });

  it('with no lead carries the shared sentence alone', () => {
    const { dialog } = renderShare();
    expect(dialog).toHaveAccessibleDescription(SHARE_NEVER_SHARED_NOTE);
  });

  it('shares with everyone by default, and offers no Unshare on a private record', async () => {
    const { onShare, dialog } = renderShare();
    expect(
      within(dialog).getByRole('radio', { name: 'Everyone in this deployment' }),
    ).toBeChecked();
    expect(within(dialog).queryByRole('button', { name: 'Unshare' })).toBeNull();
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledWith('*');
  });

  it('named people: Share waits for a person, then shares with the picked ids', async () => {
    const user = userEvent.setup();
    const { onShare, dialog } = renderShare();
    await user.click(within(dialog).getByRole('radio', { name: 'Named people' }));
    const share = within(dialog).getByRole('button', { name: 'Share' });
    expect(share).toBeDisabled();
    await user.click(within(dialog).getByRole('combobox', { name: 'Add a person' }));
    await user.click(screen.getByRole('option', { name: 'Bob (u-bob)' }));
    expect(within(dialog).getByRole('listitem')).toHaveTextContent('Bob');
    await user.click(share);
    expect(onShare).toHaveBeenCalledWith(['u-bob']);
  });

  it('opens on the record named people, with them chosen, and offers Unshare', async () => {
    const { onUnshare, dialog } = renderShare({ sharedWith: ['u-alice'] });
    expect(within(dialog).getByRole('radio', { name: 'Named people' })).toBeChecked();
    expect(within(dialog).getByRole('listitem')).toHaveTextContent('Alice');
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Unshare' }));
    expect(onUnshare).toHaveBeenCalledTimes(1);
  });

  it('a session that cannot list people types each id, with the note saying why', async () => {
    const user = userEvent.setup();
    const { onShare, dialog } = renderShare({ principals: refused() });
    await user.click(within(dialog).getByRole('radio', { name: 'Named people' }));
    expect(within(dialog).getByText(/cannot list people/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Person id' }), 'u-carol{Enter}');
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledWith(['u-carol']);
  });

  it.each([
    { when: 'at opening', principals: failed(), alice: 'u-alice', bob: 'u-bob' },
    { when: 'on a later re-read', principals: failed(PEOPLE), alice: 'Alice', bob: 'Bob' },
  ])(
    'a people read that fails $when keeps the named people shown, and Share sends those left',
    async ({ principals, alice, bob }) => {
      const user = userEvent.setup();
      const { onShare, dialog } = renderShare({ sharedWith: ['u-alice', 'u-bob'], principals });
      expect(within(dialog).getByText(/bad gateway/)).toBeInTheDocument();
      const shown = () => within(dialog).queryAllByRole('listitem');
      expect(shown().map((person) => person.textContent)).toEqual([alice, bob]);
      await user.click(within(dialog).getByRole('button', { name: `Remove ${alice}` }));
      expect(shown().map((person) => person.textContent)).toEqual([bob]);
      const share = within(dialog).getByRole('button', { name: 'Share' });
      await user.click(share);
      expect(onShare).toHaveBeenCalledWith(['u-bob']);
      await user.click(within(dialog).getByRole('button', { name: `Remove ${bob}` }));
      expect(share).toBeDisabled();
    },
  );

  it('says a failed re-read of the people on the dialog\'s line, named "people"', () => {
    const { dialog } = renderShare({ sharedWith: ['u-alice'], principals: failed(PEOPLE) });
    expect(within(dialog).getByText('Could not refresh people: bad gateway')).toBeInTheDocument();
  });

  it("shows the route's refusal text in the dialog", () => {
    const { dialog } = renderShare({
      sharedWith: '*',
      unshareWrite: {
        isPending: false,
        failure: Object.assign(
          new Error('file a.md cannot be unshared — held by: the deployment'),
          { status: 409 },
        ),
      },
    });
    expect(
      within(dialog).getByText('file a.md cannot be unshared — held by: the deployment'),
    ).toBeInTheDocument();
  });

  it('a share in flight holds both writes and reads "Sharing" on Share alone', () => {
    const { dialog } = renderShare({
      sharedWith: '*',
      shareWrite: { isPending: true, failure: null },
    });
    const share = within(dialog).getByRole('button', { name: /Share$/ });
    const unshare = within(dialog).getByRole('button', { name: /Unshare$/ });
    expect(share).toBeDisabled();
    expect(unshare).toBeDisabled();
    expect(within(share).getByRole('status', { name: 'Sharing' })).toBeInTheDocument();
    expect(within(unshare).queryByRole('status')).toBeNull();
  });

  it('an unshare in flight holds both writes and reads "Unsharing" on Unshare alone', () => {
    const { dialog } = renderShare({
      sharedWith: '*',
      unshareWrite: { isPending: true, failure: null },
    });
    const share = within(dialog).getByRole('button', { name: /Share$/ });
    const unshare = within(dialog).getByRole('button', { name: /Unshare$/ });
    expect(share).toBeDisabled();
    expect(unshare).toBeDisabled();
    expect(within(unshare).getByRole('status', { name: 'Unsharing' })).toBeInTheDocument();
    expect(within(share).queryByRole('status')).toBeNull();
  });

  it('names a failed unshare "Unshare <name>"', () => {
    const failed = new Error('unshare refused');
    renderWithRefusalReaders(
      <ShareDialog
        name="planner"
        sharedWith="*"
        principals={listed()}
        onShare={vi.fn()}
        onUnshare={vi.fn()}
        shareWrite={IDLE}
        unshareWrite={{ isPending: false, failure: failed }}
        onClose={vi.fn()}
      />,
      {
        failedReplyRoll: (error: unknown) =>
          error === failed
            ? {
                summary: {
                  status: 'converged',
                  note: null,
                  failures: [],
                  error: null,
                  awaiting: [],
                  restartsPending: [],
                  reloadsUnconfirmed: [],
                  spanReleaseError: null,
                },
                recycle: {
                  recycle: [],
                  skipped: [],
                  fresh: [],
                  recycle_stopped: { kind: 'backend', name: 'w1', detail: 'stopped' },
                },
              }
            : null,
      },
    );
    expect(screen.getByRole('region', { name: 'Worker recycle — Unshare planner' })).toBeVisible();
  });

  it('Cancel closes without a write', async () => {
    const { onClose, onShare, dialog } = renderShare();
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onShare).not.toHaveBeenCalled();
  });
});
