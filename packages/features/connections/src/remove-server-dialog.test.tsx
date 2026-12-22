/** The "Remove this server?" confirm over the uninstall of a server added by its address. */
import { type ApiClient, ApiError, type MarketplaceUninstallResult } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { connectionsKey, connectorsKey } from './keys';
import { RemoveServerDialog } from './remove-server-dialog';
import { connector, installReceipt, makeClient, renderWithProviders } from './test-utils';

const server = connector({
  id: 'remote_files',
  item: 'remote_files',
  display_name: 'Remote files',
});

function removed(reload: MarketplaceUninstallResult['reload']): MarketplaceUninstallResult {
  return { ref: 'remote_files', uninstalled: true, manifest_written: true, notes: [], reload };
}

function open(uninstallMarketplacePlugin: ApiClient['uninstallMarketplacePlugin']) {
  const onClose = vi.fn();
  const ends = { act: { onDone: vi.fn(), onFailed: vi.fn() }, reload: { onFailed: vi.fn() } };
  const utils = renderWithProviders(
    <RemoveServerDialog connector={server} ends={ends} onClose={onClose} />,
    {
      client: makeClient({ uninstallMarketplacePlugin }),
    },
  );
  return { ...utils, ends, onClose, uninstallMarketplacePlugin };
}

const remove = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
};

describe('the remove confirm', () => {
  it.each([
    { what: 'a converged reload', reload: installReceipt().reload },
    { what: 'no reload', reload: null },
  ])('removes the server by its ref and closes on $what', async ({ reload }) => {
    const { ends, onClose, queryClient, uninstallMarketplacePlugin } = open(
      vi.fn().mockResolvedValue(removed(reload)),
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    expect(screen.getByRole('dialog', { name: 'Remove this server?' })).toHaveTextContent(
      'This removes “Remote files” from the list. Disconnect its accounts first.',
    );
    remove();
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(ends.act.onDone).toHaveBeenCalledOnce();
    expect(ends.act.onFailed).not.toHaveBeenCalled();
    expect(uninstallMarketplacePlugin).toHaveBeenCalledExactlyOnceWith({ ref: 'remote_files' });
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      connectorsKey,
      connectionsKey,
      ['marketplace', 'installed'],
    ]);
  });

  it("stays through the request and on its refusal, the server's text shown", async () => {
    const answer = deferred<MarketplaceUninstallResult>();
    const { onClose } = open(vi.fn(() => answer.promise));
    remove();
    expect(await screen.findByRole('button', { name: 'Removing…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    answer.reject(new ApiError('2 connections of remote_files are still in use', 409));
    expect(
      await screen.findByText('2 connections of remote_files are still in use'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays on the report of a reload that fell short, Remove held', async () => {
    const reload = {
      ...installReceipt().reload,
      awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }],
    };
    const { onClose } = open(vi.fn().mockResolvedValue(removed(reload)));
    remove();
    expect(await screen.findByText('serve-a')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
