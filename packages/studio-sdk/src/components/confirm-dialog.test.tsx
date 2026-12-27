import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { listingRefusal, renderWithRefusalReaders } from '../test-listing-refusals';
import { pressHeld } from '../test-press-held';
import { ConfirmDialog, type ConfirmDialogProps } from './confirm-dialog';

/** The required props, so each test states only what it is exercising. */
function renderConfirm(overrides: Partial<ConfirmDialogProps> = {}) {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  renderWithRefusalReaders(
    <ConfirmDialog
      title="Delete scope"
      confirmLabel="Delete scope"
      pendingLabel="Deleting"
      onConfirm={onConfirm}
      onClose={onClose}
      isPending={false}
      {...overrides}
    >
      <p>This removes every binding in the scope.</p>
    </ConfirmDialog>,
  );
  return { onConfirm, onClose };
}

describe('ConfirmDialog', () => {
  it('is a modal named by its title, showing the prompt and both actions', () => {
    renderConfirm();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Delete scope');
    expect(
      within(dialog).getByText('This removes every binding in the scope.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Delete scope' })).toBeInTheDocument();
  });

  it('runs the action when the confirm button is pressed', async () => {
    const user = userEvent.setup();
    const { onConfirm, onClose } = renderConfirm();
    await user.click(screen.getByRole('button', { name: 'Delete scope' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes without running the action when Cancel is pressed', async () => {
    const user = userEvent.setup();
    const { onConfirm, onClose } = renderConfirm();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('closes on Escape — Radix owns the dismiss, the dialog does not add a second one', async () => {
    const user = userEvent.setup();
    const { onClose } = renderConfirm();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows no failure when none is given or the one given holds no error', () => {
    renderConfirm();
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    renderConfirm({ failure: { error: null, scope: 'delete scope' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads "<pending label>…" on the aria-disabled confirm while the action runs, its one name', () => {
    renderConfirm({ isPending: true });
    const confirm = screen.getByRole('button', { name: 'Deleting…' });
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    expect(confirm).toHaveTextContent(/^Deleting…$/);
    expect(screen.queryByRole('button', { name: /Delete scope/ })).toBeNull();
  });

  it('renders a failed action loudly', () => {
    renderConfirm({
      failure: { error: new Error('scope is referenced by 3 agents'), scope: 'delete scope' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('scope is referenced by 3 agents');
  });

  it('shows a failure refused because an MCP server is still starting as that refusal', () => {
    const message = "MCP server 'relay' start still in progress after 10s";
    renderConfirm({
      failure: { error: listingRefusal('mcp-server-starting', message), scope: 'delete scope' },
    });
    const refusal = screen.getByRole('alert');
    expect(refusal).toHaveClass('tai-warn-state');
    expect(refusal).toHaveTextContent('An MCP server is still starting');
    expect(refusal).toHaveTextContent(message);
  });

  it('renders a bare message string as loudly as a thrown Error', () => {
    renderConfirm({ failure: { error: 'scope is referenced by 3 agents', scope: 'delete scope' } });
    expect(screen.getByRole('alert')).toHaveTextContent('scope is referenced by 3 agents');
  });

  it('shows a muted disabledNote in place of the loud error and blocks the confirm', () => {
    // The OFF (disabled-feature) case: the note takes the error slot, no red alert
    // renders even when an error is also present, and the confirm cannot re-fire.
    renderConfirm({
      failure: { error: new Error('marketplace not configured'), scope: 'delete scope' },
      disabledNote: <p data-testid="off-note">Marketplace is not configured.</p>,
    });
    expect(screen.getByTestId('off-note')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete scope' })).toBeDisabled();
  });

  it.each([[false], [null], [''], [[false, null]]])(
    'takes a disabledNote that draws nothing (%j) as none',
    (disabledNote) => {
      renderConfirm({
        failure: { error: new Error('scope is referenced by 3 agents'), scope: 'delete scope' },
        disabledNote,
      });
      expect(screen.getByRole('alert')).toHaveTextContent('scope is referenced by 3 agents');
      expect(screen.getByRole('button', { name: 'Delete scope' })).toBeEnabled();
    },
  );

  it('keeps the focus on the confirm whose own answer brings the disabledNote', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    function Confirm() {
      const [off, setOff] = useState(false);
      return (
        <ConfirmDialog
          title="Delete scope"
          confirmLabel="Delete scope"
          pendingLabel="Deleting"
          onConfirm={() => {
            onConfirm();
            setOff(true);
          }}
          onClose={vi.fn()}
          isPending={false}
          disabledNote={off ? <p>Marketplace is not configured.</p> : undefined}
        >
          Body
        </ConfirmDialog>
      );
    }
    renderWithRefusalReaders(<Confirm />);
    const confirm = screen.getByRole('button', { name: 'Delete scope' });
    await user.click(confirm);
    expect(screen.getByText('Marketplace is not configured.')).toBeInTheDocument();
    await pressHeld(user, confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('lands its actions in the shared dialog-actions row', () => {
    renderConfirm();
    const actions = document.querySelector('.tai-dialog-actions');
    expect(actions).not.toBeNull();
    expect(within(actions as HTMLElement).getAllByRole('button')).toHaveLength(2);
  });

  it('renders the destructive confirm differently from the non-destructive one', () => {
    renderConfirm();
    const destructive = screen.getByRole('button', { name: 'Delete scope' }).outerHTML;
    cleanup();
    renderConfirm({ confirmVariant: 'primary' });
    const primary = screen.getByRole('button', { name: 'Delete scope' }).outerHTML;
    // `danger` is the default, so the two variants must not render identically.
    expect(primary).not.toBe(destructive);
  });

  it('renders its prompt and keeps its accessible name', () => {
    renderConfirm();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Delete scope');
    expect(screen.getByText('This removes every binding in the scope.')).toBeInTheDocument();
  });

  it('defaults the cancel label to Cancel and honours a custom one', async () => {
    const user = userEvent.setup();
    const { onClose } = renderConfirm({ cancelLabel: 'Keep existing' });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    const keep = screen.getByRole('button', { name: 'Keep existing' });
    await user.click(keep);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('holds the confirm disabled while confirmDisabled is set', async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderConfirm({ confirmDisabled: true });
    const confirm = screen.getByRole('button', { name: 'Delete scope' });
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('holds the cancel disabled while cancelDisabled is set', async () => {
    const user = userEvent.setup();
    const { onClose } = renderConfirm({ cancelDisabled: true });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel).toBeDisabled();
    await user.click(cancel);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('names a failure that carries a recycle roll with the scope the caller gives it', () => {
    const failed = new Error('boom');
    renderWithRefusalReaders(
      <ConfirmDialog
        title="Delete scope"
        confirmLabel="Delete scope"
        pendingLabel="Deleting"
        onConfirm={vi.fn()}
        onClose={vi.fn()}
        isPending={false}
        failure={{ error: failed, scope: 'remove entry' }}
      >
        Body
      </ConfirmDialog>,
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
    expect(screen.getByRole('region', { name: 'Worker recycle — remove entry' })).toBeVisible();
  });
});

describe('ConfirmDialog — the modal line of a failed re-read', () => {
  it('says its own reads under the noun its caller gives, above its body', () => {
    renderConfirm({
      refreshNoun: 'people',
      refreshReads: [
        { isRefetchError: true, error: new Error('timed out'), refetch: () => Promise.resolve() },
      ],
    });
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(
      'Could not refresh people: timed out',
    );
  });
});
