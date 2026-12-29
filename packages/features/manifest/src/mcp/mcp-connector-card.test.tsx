/** The servers the connectors mount: their cards, and the pick of an installed connector's tools. */
import { ApiError, type McpToolFilter } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { McpServersSection } from './mcp-servers';
import {
  advertisedTools,
  connector,
  connectorsAnswer,
  DISCARD_PROMPT,
  MANIFEST,
  MCP_SCHEMA,
  reload,
  renderWithProviders,
  scopedProjection,
  subService,
} from './test-utils-mcp-servers';

type RenderOptions = Parameters<typeof renderWithProviders>[1];

const BOUND = { bound: { acme_files: ['a'] }, failed: [] };
const failedWith = (category: string, message: string) => ({
  bound: {},
  failed: [{ title: 'acme_files', status: 'McpError', category, message, http_status: null }],
});

/** The block over one connector, whose server advertises a and b and keeps the pick it is sent. */
function renderBlock({
  client = {},
  projection,
}: {
  readonly client?: RenderOptions['client'];
  readonly projection?: RenderOptions['projection'];
} = {}) {
  let stored: McpToolFilter = { include: ['a'], exclude: [] };
  const setMcpToolFilter = vi.fn().mockImplementation((_title: string, pick: McpToolFilter) => {
    stored = pick;
    return Promise.resolve(reload(0));
  });
  const { navigate } = renderWithProviders(<McpServersSection />, {
    client: {
      getMcpStatus: vi.fn().mockResolvedValue(BOUND),
      getManifestPreserved: vi.fn().mockResolvedValue({ ...MANIFEST, mcp: [] }),
      getMcpConfigSchema: vi.fn().mockResolvedValue(MCP_SCHEMA),
      listExtensions: vi.fn().mockResolvedValue([]),
      listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([connector()])),
      listMcpAdvertisedTools: vi.fn((title: string) =>
        Promise.resolve({
          ...advertisedTools(title, [{ name: 'a' }, { name: 'b' }]),
          include: [...stored.include],
          exclude: [...stored.exclude],
        }),
      ),
      setMcpToolFilter,
      ...client,
    },
    projection,
  });
  return { user: userEvent.setup(), navigate, setMcpToolFilter };
}

const findCard = (name = /^Connector Acme Files/) => screen.findByRole('group', { name });
const saveButton = () => screen.getByRole('button', { name: 'Save tools' });

async function includeB(user: ReturnType<typeof userEvent.setup>) {
  const card = within(await findCard());
  await user.click(await card.findByRole('combobox', { name: 'Included tools: choose a tool' }));
  await user.click(await screen.findByRole('option', { name: 'b' }));
  await user.click(card.getByRole('button', { name: 'Add to included tools' }));
}

describe('ConnectorServers — the cards', () => {
  it('links each server to its connector, by its mounted title', async () => {
    const { user, navigate } = renderBlock();
    const card = await findCard();
    expect(within(card).getByText('acme_files')).toBeInTheDocument();
    await user.click(within(card).getByRole('link', { name: 'Connector Acme Files' }));
    expect(navigate).toHaveBeenCalledWith('connectors', { connector: 'acme_files' });
  });

  it('shows one card per server of a connector that mounts several, each by its own name', async () => {
    const mail = subService('mail', 'suite_mail');
    const files = subService('files', 'suite_files');
    renderBlock({
      client: {
        listConnectors: vi
          .fn()
          .mockResolvedValue(
            connectorsAnswer([
              connector({ id: 'suite', display_name: 'Suite', sub_services: [mail, files] }),
            ]),
          ),
      },
    });
    const card = await findCard(/suite_mail/);
    expect(within(card).getByText('mail')).toBeInTheDocument();
    expect(await findCard(/suite_files/)).toBeInTheDocument();
  });

  it('shows a custom connector read-only', async () => {
    const { setMcpToolFilter } = renderBlock({
      client: {
        listConnectors: vi.fn().mockResolvedValue(
          connectorsAnswer([
            connector({
              source: { ...connector().source, kind: 'custom', type: 'mcp' } as never,
            }),
          ]),
        ),
      },
    });
    expect(await findCard()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save tools' })).toBeNull();
    expect(setMcpToolFilter).not.toHaveBeenCalled();
  });

  it('shows no pick to a session that may not write one', async () => {
    renderBlock({ projection: scopedProjection() });
    expect(await findCard()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save tools' })).toBeNull();
  });

  it('says there are none', async () => {
    renderBlock({ client: { listConnectors: vi.fn().mockResolvedValue(connectorsAnswer([])) } });
    expect(await screen.findByText('No connector servers')).toBeInTheDocument();
  });

  it('says a failed read, and reads again on Retry', async () => {
    const listConnectors = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('connectors down', 500))
      .mockResolvedValue(connectorsAnswer([connector()]));
    const { user } = renderBlock({ client: { listConnectors } });
    expect(await screen.findByText('connectors down')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await findCard()).toBeInTheDocument();
  });
});

describe('ConnectorServers — the pick of an installed connector', () => {
  it('saves the edited lists and shows them as the server keeps them', async () => {
    const { user, setMcpToolFilter } = renderBlock();
    await findCard();
    expect(await screen.findByRole('button', { name: 'Save tools' })).toBeDisabled();
    await includeB(user);
    await user.click(saveButton());
    await waitFor(() => {
      expect(setMcpToolFilter).toHaveBeenCalledWith('acme_files', {
        include: ['a', 'b'],
        exclude: [],
      });
    });
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove b' })).toBeInTheDocument();
    // The pressed button keeps the focus, so it is disabled for the reader and stays reachable.
    expect(saveButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('offers no extension stack', async () => {
    renderBlock();
    const card = within(await findCard());
    await card.findByRole('combobox', { name: 'Included tools: choose a tool' });
    expect(card.queryByText(/New entry/)).toBeNull();
  });

  it('keeps the draft of a refused save, with the holders of the tools it would unpick', async () => {
    const refusal = new ApiError('a tool is in use\nhook h1', 409, undefined, undefined, {
      code: 'tools_in_use',
      holders: [{ kind: 'hook', tag: 'hooks', name: 'h1', locator: {}, summary: "hook 'h1'" }],
    });
    const { user } = renderBlock({
      client: { setMcpToolFilter: vi.fn().mockRejectedValue(refusal) },
    });
    await includeB(user);
    await user.click(screen.getByRole('button', { name: 'Remove a' }));
    await user.click(saveButton());
    const holders = await screen.findByRole('list', {
      name: 'Holders of the tools this change would unpick',
    });
    expect(within(holders).getByText(/h1/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove b' })).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('asks before an unsaved pick is left', async () => {
    const { user, navigate } = renderBlock();
    await includeB(user);
    await user.click(screen.getByRole('link', { name: 'Connector Acme Files' }));
    expect(await screen.findByText(DISCARD_PROMPT)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    [
      "one nobody connected yet, in the server's words",
      failedWith('auth', 'acme_files needs a connection of connector acme_files'),
      'acme_files needs a connection of connector acme_files',
    ],
    ['one still starting', failedWith('starting', 'raw text'), /still starting/],
    ['one not loaded', { bound: {}, failed: [] }, /not loaded/],
  ])('says why there are no tools to pick: %s', async (_case, mcpStatus, words) => {
    renderBlock({ client: { getMcpStatus: vi.fn().mockResolvedValue(mcpStatus) } });
    const card = within(await findCard());
    expect(await card.findByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save tools' })).toBeNull();
  });

  it("says a failed read of the server's tools, and reads again on Retry", async () => {
    const listMcpAdvertisedTools = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('listing down', 502))
      .mockResolvedValue(advertisedTools('acme_files', [{ name: 'a' }]));
    const { user } = renderBlock({ client: { listMcpAdvertisedTools } });
    const card = within(await findCard());
    expect(await card.findByText('listing down')).toBeInTheDocument();
    await user.click(card.getByRole('button', { name: 'Retry' }));
    expect(await card.findByRole('button', { name: 'Save tools' })).toBeDisabled();
  });
});
