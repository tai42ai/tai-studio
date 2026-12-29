import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithRefusalReaders } from '../test-listing-refusals';
import { SHARE_NEVER_SHARED_NOTE, ShareDialog, type ShareDialogProps } from './share-dialog';
import { forbiddenRead, stubQuery } from './test-picker-reads';

const IDLE = { isPending: false, failure: null };

const PEOPLE = [
  { user_id: 'u-alice', display_name: 'Alice' },
  { user_id: 'u-bob', display_name: 'Bob' },
];

function renderShare(overrides: Partial<ShareDialogProps> = {}) {
  const onShare = vi.fn();
  const onUnshare = vi.fn();
  const onClose = vi.fn();
  renderWithRefusalReaders(
    <ShareDialog
      name="planner"
      sharedWith={null}
      principals={stubQuery({ data: PEOPLE })}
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

  it('refuses the choice of everyone where the caller may not, saying why, and shares by name', async () => {
    const user = userEvent.setup();
    const refusal = 'Alice may not share with everyone';
    const { onShare, dialog } = renderShare({ everyoneRefusal: refusal });
    const everyone = within(dialog).getByRole('radio', { name: 'Everyone in this deployment' });
    expect(everyone).toHaveAttribute('aria-disabled', 'true');
    expect(everyone).toHaveAccessibleDescription(refusal);
    expect(within(dialog).getByRole('radio', { name: 'Named people' })).toBeChecked();
    await user.click(everyone);
    expect(everyone).not.toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Share' })).toBeDisabled();
    expect(onShare).not.toHaveBeenCalled();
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

  it('a caller the principals list refuses types each id, with the line saying why', async () => {
    const user = userEvent.setup();
    const { onShare, dialog } = renderShare({ principals: stubQuery(forbiddenRead) });
    await user.click(within(dialog).getByRole('radio', { name: 'Named people' }));
    expect(
      within(dialog).getByText("Only an administrator can list people. Type each person's id."),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Person id' }), 'u-carol{Enter}');
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledWith(['u-carol']);
  });

  it.each([
    {
      when: 'at opening',
      principals: stubQuery<typeof PEOPLE>({ isError: true, error: new Error('bad gateway') }),
      alice: 'u-alice',
      bob: 'u-bob',
    },
    {
      when: 'on a later re-read',
      principals: stubQuery({ data: PEOPLE, isError: true, error: new Error('bad gateway') }),
      alice: 'Alice',
      bob: 'Bob',
    },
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
    const { dialog } = renderShare({
      sharedWith: ['u-alice'],
      principals: stubQuery({ data: PEOPLE, isError: true, error: new Error('bad gateway') }),
    });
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

  it('a share in flight holds both writes and reads "Sharing…" on Share alone, announced once', () => {
    const { dialog } = renderShare({
      sharedWith: '*',
      shareWrite: { isPending: true, failure: null },
    });
    const share = within(dialog).getByRole('button', { name: 'Sharing…' });
    const unshare = within(dialog).getByRole('button', { name: 'Unshare' });
    expect(share).toBeEnabled();
    expect(share).toHaveAttribute('aria-disabled', 'true');
    expect(
      within(dialog)
        .getAllByRole('status')
        .map((status) => status.textContent),
    ).toEqual(['', 'Sharing…']);
    expect(unshare).toBeDisabled();
  });

  it('an unshare in flight keeps focus on Unshare, aria-disabled, reading "Unsharing…" alone, announced once', async () => {
    const user = userEvent.setup();
    const onUnshare = vi.fn();
    function UnshareInFlight(): ReactNode {
      const [isPending, setPending] = useState(false);
      return (
        <ShareDialog
          name="planner"
          sharedWith="*"
          principals={stubQuery({ data: PEOPLE })}
          onShare={vi.fn()}
          onUnshare={() => {
            onUnshare();
            setPending(true);
          }}
          shareWrite={IDLE}
          unshareWrite={{ isPending, failure: null }}
          onClose={vi.fn()}
        />
      );
    }
    renderWithRefusalReaders(<UnshareInFlight />);
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));
    const unshare = within(dialog).getByRole('button', { name: 'Unsharing…' });
    expect(unshare).toHaveFocus();
    expect(unshare).toBeEnabled();
    expect(unshare).toHaveAttribute('aria-disabled', 'true');
    expect(unshare).toHaveTextContent(/^Unsharing…$/);
    const statuses = within(dialog).getAllByRole('status');
    expect(statuses.map((status) => status.textContent)).toEqual(['Unsharing…', '']);
    expect(unshare.contains(statuses[0] ?? null)).toBe(false);
    expect(within(dialog).getByRole('button', { name: 'Share' })).toBeDisabled();
    await user.click(unshare);
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onUnshare).toHaveBeenCalledTimes(1);
  });

  it('names a failed unshare "Unshare <name>"', () => {
    const failed = new Error('unshare refused');
    renderWithRefusalReaders(
      <ShareDialog
        name="planner"
        sharedWith="*"
        principals={stubQuery({ data: PEOPLE })}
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
