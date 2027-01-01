import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, StrictMode } from 'react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SchemaForm } from '../schema-form/SchemaForm';
import { ATTACHMENTS_ONLY_SCHEMA, refuseTypedEntry } from '../schema-form/test-attachment-form';
import { listingRefusal, renderWithRefusalReaders } from '../test-listing-refusals';
import { FormDialog } from './form-dialog';

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

/** A promise whose settlement the test drives, for the in-flight/failure paths. */
function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Drains every queued microtask. A macrotask turn runs only after the whole
 * microtask queue empties, so awaiting it settles the internal submit chain in
 * full — including the promise-adoption tick before its resolve/reject branch —
 * giving a stable point to assert against a late second `onClose`.
 */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** The required props, so each test states only what it is exercising. */
function renderFormDialog(overrides: Partial<Parameters<typeof FormDialog>[0]> = {}) {
  const onSubmit = vi.fn<() => void | Promise<void>>();
  const onClose = vi.fn();
  renderWithRefusalReaders(
    <FormDialog
      errorScope="save"
      title="Create scope"
      submitLabel="Create scope"
      pendingLabel="Creating"
      onSubmit={onSubmit}
      onClose={onClose}
      {...overrides}
    >
      {overrides.children ?? <input aria-label="Name" name="name" />}
    </FormDialog>,
  );
  return { onSubmit, onClose };
}

afterEach(() => {
  cleanup();
});

describe('FormDialog', () => {
  it('stays open after a submit that landed where its caller shows what came of it', async () => {
    const { onSubmit, onClose } = renderFormDialog({ closesOnSubmit: false });
    fireEvent.click(screen.getByRole('button', { name: 'Create scope' }));
    await settle();
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is a modal named by its title, with a real form and both actions', () => {
    renderFormDialog();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Create scope');
    expect(dialog.querySelector('form')).not.toBeNull();
    expect(within(dialog).getByLabelText('Name')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    const submit = within(dialog).getByRole('button', { name: 'Create scope' });
    expect(submit).toHaveAttribute('type', 'submit');
  });

  it('holds the Cancel disabled while cancelDisabled is set', async () => {
    const user = userEvent.setup();
    const { onClose } = renderFormDialog({ cancelDisabled: true });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel).toBeDisabled();
    await user.click(cancel);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('takes no Escape as the close while cancelDisabled is set, and closes after it', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const dialog = (held: boolean) => (
      <FormDialog
        errorScope="save"
        title="Create scope"
        submitLabel="Create scope"
        pendingLabel="Creating"
        onSubmit={vi.fn()}
        onClose={() => {
          if (!held) onClose();
        }}
        cancelDisabled={held}
      >
        <input aria-label="Name" name="name" />
      </FormDialog>
    );
    const { rerender } = render(dialog(true));
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    rerender(dialog(false));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['form window', true],
    ['plain form', false],
  ])('submits its own form alone, not the %s around it', async (_around, inWindow) => {
    const user = userEvent.setup();
    const onOuter = vi.fn();
    const onInner = vi.fn();
    const inner = (
      <FormDialog
        errorScope="save"
        title="Add owner"
        submitLabel="Add"
        pendingLabel="Adding"
        onSubmit={onInner}
        onClose={vi.fn()}
      >
        <input aria-label="Owner" />
      </FormDialog>
    );
    renderWithRefusalReaders(
      inWindow ? (
        <FormDialog
          errorScope="save"
          title="Create scope"
          submitLabel="Create scope"
          pendingLabel="Creating"
          onSubmit={onOuter}
          onClose={vi.fn()}
        >
          {inner}
        </FormDialog>
      ) : (
        <form onSubmit={onOuter}>{inner}</form>
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await settle();
    expect(onInner).toHaveBeenCalledTimes(1);
    expect(onOuter).not.toHaveBeenCalled();
  });

  it('takes no submit of another form drawn from inside it', async () => {
    const { onSubmit } = renderFormDialog({
      children: createPortal(<form data-testid="other" />, document.body),
    });
    fireEvent.submit(screen.getByTestId('other'));
    await settle();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('says a failed re-read of the reads it shows on its own line, under the title', () => {
    const refetch = vi.fn(() => Promise.resolve());
    renderFormDialog({
      refreshNoun: 'this form',
      refreshReads: [{ isRefetchError: true, error: new Error('names down'), refetch }],
    });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Could not refresh this form: names down',
    );
    expect(within(dialog).getByLabelText('Name')).toBeInTheDocument();
  });

  it('submits on Enter in a field (HTML implicit submission), then closes on success', async () => {
    const user = userEvent.setup();
    const { onSubmit, onClose } = renderFormDialog();
    await user.type(screen.getByLabelText('Name'), 'archive{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('submits when the default button is clicked', async () => {
    const user = userEvent.setup();
    const { onSubmit, onClose } = renderFormDialog();
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('closes exactly once on a successful submit under StrictMode double-invoke', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<() => void | Promise<void>>().mockResolvedValue();
    const onClose = vi.fn();
    render(
      <StrictMode>
        <FormDialog
          errorScope="save"
          title="Create scope"
          submitLabel="Create scope"
          pendingLabel="Creating"
          onSubmit={onSubmit}
          onClose={onClose}
        >
          <input aria-label="Name" name="name" />
        </FormDialog>
      </StrictMode>,
    );
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('does not submit on Enter when the default submit is disabled', async () => {
    const user = userEvent.setup();
    const { onSubmit, onClose } = renderFormDialog({ submitDisabled: true });
    expect(screen.getByRole('button', { name: 'Create scope' })).toBeDisabled();
    await user.type(screen.getByLabelText('Name'), 'archive{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('reads "<pending label>…" on the aria-disabled submit while the action runs, its one name', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const onSubmit = vi.fn(() => gate.promise);
    const { onClose } = renderFormDialog({ onSubmit });
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const submit = await screen.findByRole('button', { name: 'Creating…' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).toHaveTextContent(/^Creating…$/);
    expect(onClose).not.toHaveBeenCalled();
    gate.resolve();
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('does not fire the action twice while a submit is in flight', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const onSubmit = vi.fn(() => gate.promise);
    renderFormDialog({ onSubmit });
    const field = screen.getByLabelText('Name');
    await user.type(field, '{Enter}');
    await user.type(field, '{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('stays open and surfaces the error when the action rejects — never closing on failure', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const { onClose } = renderFormDialog({ onSubmit: () => gate.promise });
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    gate.reject(new Error('scope name already in use'));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('scope name already in use'),
    );
    expect(onClose).not.toHaveBeenCalled();
    // The button leaves its busy state so the operator can retry.
    expect(screen.getByRole('button', { name: 'Create scope' })).not.toBeDisabled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('names the write in the report a rejected reply carries', async () => {
    const user = userEvent.setup();
    const failed = new Error('Internal Server Error');
    renderWithRefusalReaders(
      <FormDialog
        errorScope="create scope"
        title="Create scope"
        submitLabel="Create scope"
        pendingLabel="Creating"
        onSubmit={() => Promise.reject(failed)}
        onClose={vi.fn()}
      >
        <input aria-label="Name" name="name" />
      </FormDialog>,
      {
        failedReplyRoll: (error: unknown) =>
          error === failed
            ? {
                summary: {
                  status: 'converged',
                  note: null,
                  failures: [],
                  error: null,
                  awaiting: [{ name: 'serve-a', keys: ['TAI_KEY'], reading: 'unstated' }],
                  restartsPending: [],
                  reloadsUnconfirmed: [],
                  spanReleaseError: null,
                },
                recycle: null,
              }
            : null,
      },
    );
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    expect(await screen.findByText('1 worker has settings it has not applied —')).toHaveTextContent(
      '1 worker has settings it has not applied — create scope',
    );
  });

  it('shows a rejection because the answering worker has not loaded an MCP server as that refusal', async () => {
    const user = userEvent.setup();
    const message = "MCP server 'relay' is not loaded on this worker; a reload binds it";
    renderFormDialog({
      onSubmit: () => Promise.reject(listingRefusal('mcp-server-not-loaded', message)),
    });
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    const refusal = await screen.findByRole('alert');
    expect(refusal).toHaveClass('tai-warn-state');
    expect(refusal).toHaveTextContent('An MCP server is not loaded on the worker that answered');
    expect(refusal).toHaveTextContent(message);
  });

  it('surfaces a synchronous throw the same way, keeping the dialog open', async () => {
    const user = userEvent.setup();
    const { onClose } = renderFormDialog({
      onSubmit: () => {
        throw new Error('name is required');
      },
    });
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('name is required'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('clears a prior error when the form is resubmitted', async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('transient failure'))
      .mockResolvedValueOnce();
    const onClose = vi.fn();
    renderWithRefusalReaders(
      <FormDialog
        errorScope="save"
        title="Create scope"
        submitLabel="Create scope"
        pendingLabel="Creating"
        onSubmit={onSubmit}
        onClose={onClose}
      >
        <input aria-label="Name" name="name" />
      </FormDialog>,
    );
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes without running the action when Cancel is pressed', async () => {
    const user = userEvent.setup();
    const { onSubmit, onClose } = renderFormDialog();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('fires onClose only once when Cancel lands mid-submit and the action later resolves', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const onSubmit = vi.fn(() => gate.promise);
    const { onClose } = renderFormDialog({ onSubmit });
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    // A close gesture lands while the submit is still in flight.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // The in-flight action then resolves; drain the resolution chain in full,
    // then assert its success branch did not close a second time.
    gate.resolve();
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('fires onClose only once when Escape lands mid-submit and the action later resolves', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const onSubmit = vi.fn(() => gate.promise);
    const { onClose } = renderFormDialog({ onSubmit });
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    gate.resolve();
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not close again or set state after the caller unmounts on a mid-submit close', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const onSubmit = vi.fn(() => gate.promise);
    const onClose = vi.fn();
    const { unmount } = render(
      <FormDialog
        errorScope="save"
        title="Create scope"
        submitLabel="Create scope"
        pendingLabel="Creating"
        onSubmit={onSubmit}
        onClose={onClose}
      >
        <input aria-label="Name" name="name" />
      </FormDialog>,
    );
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    // Escape closes mid-submit; the caller owns mount/unmount and tears the
    // dialog down on that close.
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    // The action resolves against an unmounted component: after the resolution
    // chain fully drains there is no second close and no state-after-close work.
    gate.resolve();
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not close or set state when the caller unmounts mid-submit without a close gesture', async () => {
    const user = userEvent.setup();
    const gate = deferred();
    const onSubmit = vi.fn(() => gate.promise);
    const onClose = vi.fn();
    // A parent owns whether the dialog is rendered. Flipping `show` to false
    // unmounts FormDialog with no Cancel/Escape/overlay gesture, so the close latch
    // never sets and only `mountedRef` flips — isolating the mounted guard.
    function Parent({ show }: { show: boolean }): ReactNode {
      return show ? (
        <FormDialog
          errorScope="save"
          title="Create scope"
          submitLabel="Create scope"
          pendingLabel="Creating"
          onSubmit={onSubmit}
          onClose={onClose}
        >
          <input aria-label="Name" name="name" />
        </FormDialog>
      ) : null;
    }
    const { rerender } = render(<Parent show />);
    await user.click(screen.getByRole('button', { name: 'Create scope' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    // The caller stops rendering the dialog while the action is still in flight.
    rerender(<Parent show={false} />);
    // The action resolves against an unmounted component: the `mountedRef` guard
    // makes the success branch bail before it closes, so no `onClose` fires.
    gate.resolve();
    await settle();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape — Radix owns the dismiss, the dialog does not add a second one', async () => {
    const user = userEvent.setup();
    const { onClose } = renderFormDialog();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lands its actions in the shared dialog-actions row', () => {
    renderFormDialog();
    const actions = document.querySelector('.tai-dialog-actions');
    expect(actions).not.toBeNull();
    expect(within(actions as HTMLElement).getAllByRole('button')).toHaveLength(2);
  });

  it('renders the destructive submit differently from the primary one', () => {
    renderFormDialog();
    const primary = screen.getByRole('button', { name: 'Create scope' }).outerHTML;
    cleanup();
    renderFormDialog({ submitVariant: 'danger' });
    const danger = screen.getByRole('button', { name: 'Create scope' }).outerHTML;
    expect(danger).not.toBe(primary);
  });

  it('does not repeat a failure its body shows, and still shows any other', async () => {
    const user = userEvent.setup();
    const shown = new Error('the name is taken');
    const onSubmit = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(shown)
      .mockRejectedValueOnce(new Error('the store is offline'));
    const { onClose } = renderFormDialog({
      onSubmit,
      failureShownInBody: (error) => error === shown,
    });
    const submit = () => screen.getByRole('button', { name: 'Create scope' });
    await user.click(submit());
    await waitFor(() => {
      expect(submit()).toBeEnabled();
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('the name is taken')).toBeNull();
    await user.click(submit());
    expect(await screen.findByText('the store is offline')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('holds its submit, by click, by Enter and by the form, while a field of its form is not ready', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithRefusalReaders(
      <FormDialog
        errorScope="save"
        title="Attach files"
        submitLabel="Save"
        pendingLabel="Saving"
        onSubmit={onSubmit}
        onClose={vi.fn()}
      >
        <SchemaForm schema={ATTACHMENTS_ONLY_SCHEMA} value={{}} onChange={vi.fn()} />
        <input aria-label="Note" />
      </FormDialog>,
    );
    const entry = await refuseTypedEntry(user);
    const save = screen.getByRole('button', { name: 'Save' });
    const form = save.closest('form');
    if (form === null) throw new Error('no form');
    const expectHeld = async () => {
      await settle();
      expect(onSubmit).not.toHaveBeenCalled();
    };
    await user.click(save);
    await expectHeld();
    // The typed entry stops its own Enter, so implicit submission is driven from another box.
    await user.type(screen.getByRole('textbox', { name: 'Note' }), '{Enter}');
    await expectHeld();
    fireEvent.submit(form);
    await expectHeld();
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toHaveAttribute('disabled');

    await user.clear(entry);
    expect(save).not.toHaveAttribute('aria-disabled');
    fireEvent.submit(form);
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
  });
});
