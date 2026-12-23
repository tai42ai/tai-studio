/**
 * How an act on a server ends on the Connections page: the dialog that started it alone shows
 * its refusal, or its reload that fell short, while it is open; once it left with its view, the
 * view the person is on carries that as its line.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  connection,
  connectionsAnswer,
  connector,
  connectorsAnswer,
  discovered,
  installedServer,
  installReceipt,
  readsDelivered,
} from './test-utils';
import { part, renderRoutedPage } from './test-utils-page';

const REFUSAL = 'the server refused it';

const server = connector({
  id: 'remote_files',
  item: 'remote_files',
  display_name: 'Remote files',
});

const press = (name: string): void => {
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
};

async function chooseOffer(name: string): Promise<void> {
  const services = within(part('Services'));
  fireEvent.click(
    await services.findByRole('button', { name: 'Actions for the Remote files service' }),
  );
  fireEvent.click(screen.getByRole('menuitem', { name }));
}

/** Each act on a server: its route, the way to its request, and its refusal's line. */
const acts = [
  {
    what: 'the add',
    route: 'installMarketplacePlugin',
    start: async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add MCP server' }));
      fireEvent.change(screen.getByLabelText('Server address'), {
        target: { value: 'https://mcp.example.com/mcp' },
      });
      press('Look up');
      await screen.findByLabelText('Identifier');
      press('Add');
    },
    refused: `Could not add Remote files: ${REFUSAL}`,
  },
  {
    what: 'the removal',
    route: 'uninstallMarketplacePlugin',
    start: async () => {
      await chooseOffer('Remove');
      press('Remove');
    },
    refused: `Could not remove Remote files: ${REFUSAL}`,
  },
  {
    what: "the credentials' save",
    route: 'setVendorApp',
    start: async () => {
      await chooseOffer('Client credentials');
      const id = screen.getByLabelText('Client ID');
      await waitFor(() => {
        expect(id).toBeEnabled();
      });
      fireEvent.change(id, { target: { value: 'the-id' } });
      press('Save');
    },
    refused: `Could not save the client credentials of Remote files: ${REFUSAL}`,
  },
] as const;

/** The page on its list with `started`'s request in flight, its answer the test's to give. */
async function startOnList({ route, start }: (typeof acts)[number]) {
  let answer = deferred<unknown>();
  const request = vi.fn(() => answer.promise);
  const page = renderRoutedPage({
    listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([server])),
    listConnections: vi.fn().mockResolvedValue(connectionsAnswer([connection()])),
    getConnection: vi.fn().mockResolvedValue(connection()),
    listInstalledMarketplacePlugins: vi.fn().mockResolvedValue({ installed: [installedServer()] }),
    lookUpMarketplaceAddress: vi.fn().mockResolvedValue(discovered()),
    getVendorAppDiscovery: vi.fn().mockResolvedValue({
      authorization_servers: ['https://login.example.com'],
      client_set: false,
      redirect_uri: null,
    }),
    [route]: request,
  });
  await readsDelivered();
  const startAct = async (requests: number): Promise<void> => {
    answer = deferred<unknown>();
    await start();
    await waitFor(() => {
      expect(request).toHaveBeenCalledTimes(requests);
    });
  };
  await startAct(1);
  const settle = async (end: () => void): Promise<void> => {
    await act(async () => {
      end();
      await answer.promise.catch(() => undefined);
    });
    await readsDelivered();
  };
  return {
    ...page,
    startAgain: () => startAct(2),
    refuse: () =>
      settle(() => {
        answer.reject(new ApiError(REFUSAL, 409));
      }),
    grant: (result: unknown) =>
      settle(() => {
        answer.resolve(result);
      }),
  };
}

/** `started` in flight again on the list, over the line its first, refused run left there. */
async function startOverFormerLine(started: (typeof acts)[number]) {
  const page = await startOnList(started);
  page.visit({ connection: 'conn-1' });
  page.visit({});
  await page.refuse();
  expect(screen.getByText(started.refused)).toBeInTheDocument();
  await page.startAgain();
  return page;
}

describe.each(acts)('$what the server refuses', (started) => {
  it('is said on the view the person moved to, and leaves with it', async () => {
    const { visit, refuse } = await startOnList(started);
    visit({ connection: 'conn-1' });
    await refuse();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(started.refused)).toBeInTheDocument();
    visit({});
    await readsDelivered();
    expect(screen.queryByText(started.refused)).not.toBeInTheDocument();
  });

  it('is said by its dialog alone while that is open', async () => {
    const { refuse } = await startOnList(started);
    await refuse();
    expect(within(screen.getByRole('dialog')).getByText(REFUSAL)).toBeInTheDocument();
    expect(screen.getAllByText(new RegExp(REFUSAL))).toHaveLength(1);
  });
});

const short = {
  ...installReceipt().reload,
  awaiting_respawn: [{ name: 'serve-a', keys: ['TAI_KEY'] }],
};

describe.each([
  { started: acts[0], done: 'Remote files was added.' },
  { started: acts[1], done: 'Remote files was removed.' },
])('a reload that fell short after $started.what', ({ started, done }) => {
  it('is reported on the view the person moved to, and leaves with it', async () => {
    const { visit, grant } = await startOnList(started);
    visit({ connection: 'conn-1' });
    await grant({ ...installReceipt(), reload: short });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(done)).toBeInTheDocument();
    expect(screen.getByText('serve-a')).toBeInTheDocument();
    visit({});
    await readsDelivered();
    expect(screen.queryByText('serve-a')).not.toBeInTheDocument();
  });

  it('is reported by its dialog alone while that is open', async () => {
    const { grant } = await startOnList(started);
    await grant({ ...installReceipt(), reload: short });
    expect(within(screen.getByRole('dialog')).getByText('serve-a')).toBeInTheDocument();
    expect(screen.getAllByText('serve-a')).toHaveLength(1);
    expect(screen.queryByText(done)).not.toBeInTheDocument();
  });

  it('ends the line a former act left, said by its dialog alone', async () => {
    const { grant } = await startOverFormerLine(started);
    await grant({ ...installReceipt(), reload: short });
    expect(within(screen.getByRole('dialog')).getByText('serve-a')).toBeInTheDocument();
    expect(screen.queryByText(started.refused)).not.toBeInTheDocument();
    expect(screen.queryByText(done)).not.toBeInTheDocument();
    press('Close');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(started.refused)).not.toBeInTheDocument();
    expect(screen.queryByText(done)).not.toBeInTheDocument();
    expect(screen.queryByText('serve-a')).not.toBeInTheDocument();
  });
});

describe.each(acts)('$what that goes through', (started) => {
  it('leaves no line on the view the person moved to', async () => {
    const { visit, grant } = await startOnList(started);
    visit({ connection: 'conn-1' });
    await grant(installReceipt());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/Remote files/)).not.toBeInTheDocument();
  });

  it('ends the line a former act left', async () => {
    const { grant } = await startOverFormerLine(started);
    await grant(installReceipt());
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(started.refused)).not.toBeInTheDocument();
  });
});
