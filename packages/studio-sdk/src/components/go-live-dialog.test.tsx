import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { writeSession } from '../hooks/test-write-session';
import { GoLiveDialog } from './go-live-dialog';

function renderDialog(kind: string, goLive = vi.fn(() => Promise.resolve<unknown>({}))) {
  const onClose = vi.fn();
  render(<GoLiveDialog version={4} kind={kind} goLive={goLive} onClose={onClose} />, {
    wrapper: writeSession({}),
  });
  return { goLive, onClose };
}

const APP_LINE = 'The app restarts on it, with its own start command and port.';

describe('GoLiveDialog', () => {
  it('asks for the version and says what stays', () => {
    renderDialog('files');
    expect(screen.getByRole('dialog', { name: 'Make v4 live?' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Visitors get v4 from the next request; your tools, key and domain stay as they are.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(APP_LINE)).toBeNull();
  });

  it('says that an app restarts', () => {
    renderDialog('app');
    expect(screen.getByText(APP_LINE)).toBeInTheDocument();
  });

  it('closes once the act has landed', async () => {
    const { goLive, onClose } = renderDialog('files');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Go live' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(goLive).toHaveBeenCalledOnce();
  });

  it('keeps a refusal in itself, in the words of the server', async () => {
    const { onClose } = renderDialog(
      'files',
      vi.fn(() => Promise.reject(new Error('v4 is live'))),
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Go live' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('v4 is live');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeEnabled();
  });

  it('takes no close while the act runs', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog(
      'files',
      vi.fn(() => new Promise(() => undefined)),
    );
    await user.click(screen.getByRole('button', { name: 'Go live' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
