/**
 * The Connectors screen's reads. The marketplace's: every search page is read once for
 * the visit, and an act on a connection reads none of them again. The agent kinds': read
 * once as the screen opens and once at each regain of the window's focus, as its siblings.
 * The connections': a landed list says whether it is being read again; the listings do of
 * either read they are combined from.
 */
import { installedMarketplacePluginsKey, readAgain } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { connectableListingsKey, connectionsKey } from './keys';
import {
  agentKind,
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  fullProjection,
  kindsAnswer,
  listing,
  makeClient,
  readsDelivered,
  renderWithProviders,
  scopedProjection,
  searchPage,
} from './test-utils';
import { renderPage } from './test-utils-page';
import { type ConnectionsReads, useConnectionsReads } from './use-connections-reads';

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
      deleteConnection: vi.fn().mockResolvedValue({ vendor_revocation: 'revoked' }),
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

/** The hook's reads alone, as the last render read them. */
async function renderReads(
  overrides: Parameters<typeof makeClient>[0],
  projection = fullProjection(),
) {
  const client = makeClient(overrides);
  let last: ConnectionsReads | null = null;
  function Probe(): ReactNode {
    last = useConnectionsReads();
    return null;
  }
  const { queryClient } = renderWithProviders(<Probe />, { client, projection });
  await readsDelivered();
  const reads = (): ConnectionsReads => {
    if (last === null) throw new Error('the reads were not rendered');
    return last;
  };
  return { client, queryClient, reads };
}

describe('the connections', () => {
  it('says of a landed list that it is being read again, until the re-read lands', async () => {
    const again = deferred<ReturnType<typeof connectionsAnswer>>();
    const listConnections = vi
      .fn()
      .mockResolvedValueOnce(connectionsAnswer([]))
      .mockReturnValueOnce(again.promise);
    const { queryClient, reads } = await renderReads({ listConnections });
    await waitFor(() => {
      expect(reads().connections).toEqual({ status: 'ready', data: [], rereading: false });
    });
    act(() => {
      void readAgain(queryClient, connectionsKey);
    });
    await readsDelivered();
    expect(reads().connections).toEqual({ status: 'ready', data: [], rereading: true });
    again.resolve(connectionsAnswer([connection()]));
    await readsDelivered();
    expect(reads().connections).toEqual({
      status: 'ready',
      data: [connection()],
      rereading: false,
    });
  });
});

describe('the listings', () => {
  it.each([
    { read: 'installed rows', queryKey: installedMarketplacePluginsKey },
    { read: 'search pages', queryKey: connectableListingsKey },
  ])('say that they are being read again while the $read are', async ({ queryKey }) => {
    const again = deferred<never>();
    let landed = false;
    const once = <T,>(answer: T) => vi.fn(() => (landed ? again.promise : Promise.resolve(answer)));
    const { queryClient, reads } = await renderReads({
      listInstalledMarketplacePlugins: once({ installed: [] }),
      searchMarketplace: once(searchPage([listing()])),
    });
    await waitFor(() => {
      expect(reads().listings).toMatchObject({ status: 'ready', rereading: false });
    });
    landed = true;
    act(() => {
      void readAgain(queryClient, queryKey);
    });
    await readsDelivered();
    expect(reads().listings).toMatchObject({ status: 'ready', rereading: true });
  });
});

describe('the listings whose second page fails', () => {
  /** The first page of two read, the second refused; the search's mock, and the hook's reads. */
  async function renderCutShort() {
    const searchMarketplace = vi.fn(({ page = 1 }: { page?: number } = {}) =>
      page === 1
        ? Promise.resolve(searchPage([listing()], { page, total: 150 }))
        : Promise.reject(new Error('registry down')),
    );
    const { reads } = await renderReads({ searchMarketplace });
    await waitFor(() => {
      expect(reads().listings).toMatchObject({ status: 'failed' });
    });
    return { searchMarketplace, reads };
  }

  function retry(reads: () => ConnectionsReads): void {
    const { listings } = reads();
    if (listings.status !== 'failed') throw new Error('the listings did not fail');
    const { retry: again } = listings;
    act(() => {
      again();
    });
  }

  it('are loading while the retry runs, and fail again where it fails', async () => {
    const { searchMarketplace, reads } = await renderCutShort();
    const again = deferred<ReturnType<typeof searchPage>>();
    searchMarketplace.mockReturnValue(again.promise);
    retry(reads);
    await readsDelivered();
    expect(reads().listings).toEqual({ status: 'loading' });
    again.reject(new Error('registry still down'));
    await waitFor(() => {
      expect(reads().listings).toMatchObject({
        status: 'failed',
        error: new Error('registry still down'),
      });
    });
    expect(reads().rereads.listings.some((read) => read.isRefetchError)).toBe(false);
  });

  it('are the whole list once a retry reads every page', async () => {
    const { searchMarketplace, reads } = await renderCutShort();
    searchMarketplace.mockImplementation(({ page = 1 } = {}) =>
      Promise.resolve(
        searchPage([listing({ ref: `acme/mail-${String(page)}` })], { page, total: 150 }),
      ),
    );
    retry(reads);
    await waitFor(() => {
      expect(reads().listings).toMatchObject({
        status: 'ready',
        data: [{ ref: 'acme/mail-1' }, { ref: 'acme/mail-2' }],
      });
    });
  });
});

describe('the agent kinds', () => {
  async function regainFocus(): Promise<void> {
    act(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    await readsDelivered();
  }

  const named = vi.fn(() => Promise.resolve(kindsAnswer([agentKind()])));

  it('are read once at the open and once per regained focus, as every other read is', async () => {
    const { client } = await renderReads({});
    const reads = [
      client.listAgentKinds,
      client.listConnectors,
      client.listConnections,
      client.listInstalledMarketplacePlugins,
      client.searchMarketplace,
    ];
    for (const read of reads) expect(read).toHaveBeenCalledTimes(1);
    await regainFocus();
    for (const read of reads) expect(read).toHaveBeenCalledTimes(2);
    await regainFocus();
    for (const read of reads) expect(read).toHaveBeenCalledTimes(3);
  });

  it('keep the kinds read where a re-read fails, the failure handed to the line', async () => {
    const listAgentKinds = vi
      .fn()
      .mockResolvedValueOnce(kindsAnswer([agentKind()]))
      .mockRejectedValue(new Error('kinds down'));
    const { reads } = await renderReads({ listAgentKinds });
    expect(reads().rereads.signInKinds.isRefetchError).toBe(false);
    await regainFocus();
    expect(reads().signInKinds).toEqual({
      status: 'ready',
      data: new Map([['acme_files', ['acme-agent']]]),
      rereading: false,
    });
    expect(reads().rereads.signInKinds).toMatchObject({
      isRefetchError: true,
      error: new Error('kinds down'),
    });
  });

  it('are not read for a session that does not reach their route', async () => {
    const { reads } = await renderReads(
      { listAgentKinds: named },
      scopedProjection({ routes: [{ path: '/api/connections', methods: ['GET'] }] }),
    );
    expect(named).not.toHaveBeenCalled();
    expect(reads().signInKinds).toEqual({ status: 'refused' });
  });
});
