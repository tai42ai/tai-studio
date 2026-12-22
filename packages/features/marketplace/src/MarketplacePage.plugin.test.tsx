/**
 * The page of one plugin is that plugin's alone: an open confirm does not carry over to the
 * plugin the person moves to, and a refused act names the plugin it was sent for.
 */
import { ApiError } from '@tai42/api-client';
import { heldWrite } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MarketplacePage } from './MarketplacePage';
import { detailFixture, installedRow, reads, renderWithProviders } from './test-utils';

const OTHER = 'tai42/other';
const TOOLBOX = 'tai42/toolbox';

/** The page on the toolbox plugin, its Uninstall confirm open; the other plugin was read before. */
async function openUninstall() {
  const held = heldWrite();
  const { rerender } = renderWithProviders(<MarketplacePage search={{ plugin: OTHER }} />, {
    client: {
      ...reads(detailFixture(), [installedRow(), installedRow({ ref: OTHER })]),
      getMarketplacePlugin: vi.fn((namespace: string, name: string) =>
        Promise.resolve({ ...detailFixture(), namespace, name }),
      ),
      uninstallMarketplacePlugin: held.write,
    },
  });
  const user = userEvent.setup();
  const go = (plugin: string): void => {
    rerender(<MarketplacePage search={{ plugin }} />);
  };
  await screen.findByRole('button', { name: 'Uninstall' });
  go(TOOLBOX);
  await user.click(await screen.findByRole('button', { name: 'Uninstall' }));
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent(`Uninstall ${TOOLBOX}?`);
  return { ...held, go, user, dialog };
}

describe('MarketplacePage: a move from one plugin to another', () => {
  it('leaves an open Uninstall confirm behind, and uninstalls nothing', async () => {
    const { go, write } = await openUninstall();
    go(OTHER);
    expect(await screen.findByRole('button', { name: 'Uninstall' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it('has a refused uninstall name the plugin it was sent for', async () => {
    const { go, refuse, write, user, dialog } = await openUninstall();
    await user.click(within(dialog).getByRole('button', { name: 'Uninstall' }));
    await waitFor(() => {
      expect(write).toHaveBeenCalledOnce();
    });
    go(OTHER);
    await refuse(new ApiError('the index is away', 503));
    expect(await screen.findAllByText(/the index is away/)).toHaveLength(1);
    expect(
      screen.getByText(`Could not uninstall ${TOOLBOX}: the index is away`),
    ).toBeInTheDocument();
  });
});
