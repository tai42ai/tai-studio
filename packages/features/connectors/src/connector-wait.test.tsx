/** The wait for an installed connector: found, missed after a converged reload, timed out. */
import type { ApiClient } from '@tai42/api-client';
import { Dialog } from '@tai42/studio-sdk';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConnectorWait, INSTALL_SETTLE_TIMEOUT_MS } from './connector-wait';
import { connector, connectorsAnswer, makeClient, renderWithProviders } from './test-utils';

const GAVE_UP = 'Acme Files was installed, but this server does not list acme_files yet.';

afterEach(() => {
  vi.useRealTimers();
});

function wait(listConnectors: ApiClient['listConnectors'], converged: boolean) {
  const onReady = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(
    <Dialog title="Install" open>
      <ConnectorWait
        name="Acme Files"
        connectorId="acme_files"
        converged={converged}
        onReady={onReady}
        onClose={onClose}
      />
    </Dialog>,
    { client: makeClient({ listConnectors }) },
  );
  return { onReady, onClose };
}

describe('the wait for a connector', () => {
  it('hands the listed connector on once', async () => {
    const { onReady } = wait(vi.fn().mockResolvedValue(connectorsAnswer([connector()])), true);
    await waitFor(() => {
      expect(onReady).toHaveBeenCalledExactlyOnceWith(connector());
    });
  });

  it('gives up at once where the reload converged, and finds it on "Check again"', async () => {
    const list = vi.fn().mockResolvedValue(connectorsAnswer([]));
    const { onReady, onClose } = wait(list, true);
    expect(await screen.findByText(GAVE_UP)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
    list.mockResolvedValue(connectorsAnswer([connector()]));
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => {
      expect(onReady).toHaveBeenCalledOnce();
    });
  });

  it('says why a check failed', async () => {
    wait(vi.fn().mockRejectedValue(new Error('the store is down')), true);
    expect(await screen.findByText(/the store is down/)).toBeInTheDocument();
  });

  it('keeps checking after a reload that fell short, until its time is up', async () => {
    vi.useFakeTimers();
    const list = vi.fn().mockResolvedValue(connectorsAnswer([]));
    wait(list, false);
    await act(() => vi.advanceTimersByTimeAsync(INSTALL_SETTLE_TIMEOUT_MS - 1_000));
    expect(screen.queryByText(GAVE_UP)).not.toBeInTheDocument();
    expect(list.mock.calls.length).toBeGreaterThan(5);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(screen.getByText(GAVE_UP)).toBeInTheDocument();
  });
});
