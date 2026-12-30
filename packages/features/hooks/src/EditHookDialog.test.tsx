/** The edit dialog's save replaces the whole hook, so the attempts it stores travel with it. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EditHookDialog } from './EditHookDialog';
import { clickWhenInteractable, gateOffProjection, hook, renderWithProviders } from './test-utils';

function openDialog() {
  const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'notify-on-event' });
  const onClose = vi.fn();
  renderWithProviders(
    <EditHookDialog
      hook={hook({ runs_as: null, run_max_attempts: 7 })}
      onFailed={vi.fn()}
      onClose={onClose}
    />,
    {
      client: { listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }), registerHook },
      projection: gateOffProjection(),
    },
  );
  return { registerHook, onClose };
}

describe('EditHookDialog — max attempts', () => {
  it('opens with the stored attempts, and an untouched save keeps them', async () => {
    const user = userEvent.setup({ delay: null });
    const { registerHook, onClose } = openDialog();
    expect(await screen.findByRole('spinbutton', { name: 'Max attempts' })).toHaveValue(7);
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).toMatchObject({ run_max_attempts: 7 });
  });

  it('sends none once the field is cleared', async () => {
    const user = userEvent.setup({ delay: null });
    const { registerHook } = openDialog();
    await user.clear(await screen.findByRole('spinbutton', { name: 'Max attempts' }));
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).toMatchObject({ run_max_attempts: null });
  });

  it('sends nothing while the attempts are no number, and says so at the field', async () => {
    const user = userEvent.setup({ delay: null });
    const { registerHook } = openDialog();
    const attempts = await screen.findByRole('spinbutton', { name: 'Max attempts' });
    const save = screen.getByRole('button', { name: 'Save changes' });
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(attempts, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(attempts, { target: { value: '' } });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(attempts);
    await user.keyboard('{Enter}');
    expect(attempts).toHaveAccessibleDescription(/Enter a number$/);
    await user.click(save);
    fireEvent.submit(screen.getByRole('form', { name: 'Edit hook' }));
    expect(registerHook).not.toHaveBeenCalled();
  });
});
