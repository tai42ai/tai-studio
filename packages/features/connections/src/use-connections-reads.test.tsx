/**
 * The marketplace reads of the Connections screen: every search page is read once for
 * the visit, and an act on a connection reads none of them again.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  listing,
  searchPage,
} from './test-utils';
import { renderPage } from './test-utils-page';

afterEach(() => {
  vi.restoreAllMocks();
});

/** A catalog of three search pages, each with one listing that ships a connector. */
function threePages() {
  return vi.fn(({ page = 1 }: { page?: number } = {}) =>
    Promise.resolve(
      searchPage(
        [
          listing({
            ref: `acme/mail-${String(page)}`,
            name: `mail-${String(page)}`,
            display_name: `Mail ${String(page)}`,
          }),
        ],
        { page, total: 250 },
      ),
    ),
  );
}

async function chooseAct(name: string): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Acme Files' }));
  fireEvent.click(screen.getByRole('menuitem', { name }));
}

const acts = [
  { act: 'an unshare', run: () => chooseAct('Unshare') },
  {
    act: 'a disconnect',
    run: async () => {
      await chooseAct('Disconnect');
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Disconnect' }),
      );
    },
  },
];

describe('the marketplace listings', () => {
  /** The list with its three listings read; `acted` waits for an act's read of the connections to show. */
  async function renderListed() {
    const searchMarketplace = threePages();
    const shared = connection({ visibility: 'shared' });
    const listConnections = vi
      .fn()
      .mockResolvedValueOnce(connectionsAnswer([shared]))
      .mockResolvedValue(connectionsAnswer([{ ...shared, account_identity: 'read-again' }]));
    renderPage({
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listConnections,
      searchMarketplace,
      unshareConnection: vi.fn().mockResolvedValue({}),
      deleteConnection: vi.fn().mockResolvedValue({ upstream_revoke_outcome: 'revoked' }),
    });
    expect(await screen.findByText('Mail 3')).toBeInTheDocument();
    expect(searchMarketplace).toHaveBeenCalledTimes(3);
    const acted = async (): Promise<void> => {
      await waitFor(() => {
        expect(screen.getByText('read-again')).toBeInTheDocument();
      });
    };
    return { searchMarketplace, acted };
  }

  it('are read to the last page where each page answers before the screen renders its request', async () => {
    const searchMarketplace = threePages();
    renderPage({ searchMarketplace });
    expect(await screen.findByText('Mail 3')).toBeInTheDocument();
    expect(searchMarketplace.mock.calls.map(([query]) => query?.page)).toEqual([1, 2, 3]);
  });

  it.each(acts)('are not read again by $act', async ({ run }) => {
    const { searchMarketplace, acted } = await renderListed();
    await run();
    await acted();
    expect(searchMarketplace).toHaveBeenCalledTimes(3);
  });

  it.each(acts)('stand after $act made while the registry fails', async ({ run }) => {
    const { searchMarketplace, acted } = await renderListed();
    searchMarketplace.mockRejectedValue(new Error('registry down'));
    await run();
    await acted();
    for (const name of ['Mail 1', 'Mail 2', 'Mail 3']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.queryByText(/registry down/)).not.toBeInTheDocument();
  });
});
