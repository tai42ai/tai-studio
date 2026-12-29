/**
 * The route dialog's account on a channel whose accounts are connected with a connector:
 * the connections offered, what a save sends, the reads' states, and a stored connection
 * the list does not offer.
 */
import { ApiError } from '@tai42/api-client';
import { connectorView } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RouteFormDialog } from './RouteFormDialog';
import {
  agentListing,
  apiKey,
  channelListing,
  keySessionProjection,
  makeConnection,
  makeRoute,
  openSelect,
  pickOption,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

type User = ReturnType<typeof userEvent.setup>;

const HELP = 'The number this route answers from: one of yours, or one shared with everyone.';

const line = (connectionId: string, identity: string | null, overrides = {}) =>
  makeConnection({
    connection_id: connectionId,
    connector_id: 'acme_chat',
    account_identity: identity,
    ...overrides,
  });

const connections = (...items: ReturnType<typeof makeConnection>[]) =>
  vi.fn().mockResolvedValue({ items, total: items.length, unhealthy: 0 });

const forbidden = () => vi.fn().mockRejectedValue(new ApiError('forbidden', 403));

const written = () =>
  vi.fn().mockResolvedValue({
    created: true,
    route_name: 'events',
    route: makeRoute(),
    callback_secret: null,
  });

function renderDialog(client: StubApiClient = {}, initial?: ReturnType<typeof makeRoute>) {
  const stub: StubApiClient = {
    listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
    listTools: vi.fn().mockResolvedValue([]),
    listToolTags: vi.fn().mockResolvedValue([]),
    listTokensPayload: vi.fn().mockResolvedValue([apiKey({ user_id: 'svc-events' })]),
    listConversationRoutes: vi.fn().mockResolvedValue({ items: [], total: 0, unreadable: 0 }),
    listChannels: vi.fn().mockResolvedValue(
      channelListing([
        ['chat', null, 'acme_chat'],
        ['mail', null, 'acme_mail'],
        ['plain', 'The address in full.'],
      ]),
    ),
    listConnections: connections(line('conn-1', '+15550000001')),
    listConnectors: vi.fn().mockResolvedValue({
      connectors: [
        connectorView({
          id: 'acme_chat',
          noun: { one: 'number', many: 'numbers' },
          details_labels: [{ key: 'name', label: 'Display name' }],
        }),
      ],
    }),
    ...client,
  };
  renderWithProviders(<RouteFormDialog initial={initial} onClose={vi.fn()} />, {
    client: stub,
    projection: keySessionProjection(),
  });
  return stub;
}

const connectionBox = () => screen.findByRole('combobox', { name: 'Connection' });

async function pickChannel(user: User, channel: string): Promise<void> {
  await pickOption(user, 'Door', 'Channel');
  await pickOption(user, 'Channel', channel);
}

async function fillRoute(user: User): Promise<void> {
  await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
  await pickOption(user, 'Target kind', 'Agent');
  await pickOption(user, 'Agent', 'assistant v1');
  await pickOption(user, 'Runs as', 'svc-events');
}

const storedRoute = () =>
  makeRoute({
    door: 'channel:chat',
    our_identity: '+15550000009',
    connection_id: 'conn-9',
    connection: { connection_id: 'conn-9', account_identity: '+15550000009', refusal: null },
    runs_as: 'svc-events',
  });

describe('RouteFormDialog — connection', () => {
  it("offers the connector's connections that are not revoked and name an account", async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({
      listConnections: connections(
        line('conn-1', '+15550000001', { details: { name: 'Main line' } }),
        line('conn-2', '+15550000002', { state: 'expired', shared_with: '*' }),
        line('conn-3', '+15550000003', { state: 'revoked' }),
        line('conn-4', null),
        makeConnection({ connection_id: 'conn-5', connector_id: 'acme_files' }),
      ),
    });

    await pickChannel(user, 'chat');
    expect(await connectionBox()).toHaveAccessibleDescription(HELP);
    expect(screen.queryByRole('textbox', { name: 'Our identity' })).not.toBeInTheDocument();
    await openSelect(user, 'Connection');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '+15550000001 · Display name: Main line · Connected',
      '+15550000002 · Expired',
    ]);
  });

  it('shows the picked identity and sends the connection alone', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = written();
    renderDialog({ createOrReplaceConversationRoute });

    await fillRoute(user);
    await pickChannel(user, 'chat');
    await connectionBox();
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    expect(await screen.findByText('A connection is required.')).toBeInTheDocument();
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();

    await pickOption(user, 'Connection', '+15550000001 · Connected');
    expect(screen.getByText('Our identity: +15550000001')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({ door: 'channel:chat', connection_id: 'conn-1' }),
      );
    });
    expect(createOrReplaceConversationRoute.mock.lastCall?.[0]).not.toHaveProperty('our_identity');
  });

  it('drops a picked connection with its channel, keeps a typed identity, and reads connections for a connector alone', async () => {
    const user = userEvent.setup({ delay: null });
    const { listConnections, listConnectors } = renderDialog();

    await pickChannel(user, 'plain');
    await user.type(screen.getByRole('textbox', { name: 'Our identity' }), 'desk');
    expect(listConnections).not.toHaveBeenCalled();
    expect(listConnectors).not.toHaveBeenCalled();
    await pickOption(user, 'Channel', 'chat');
    await connectionBox();
    expect(screen.queryByText(/^Our identity/)).not.toBeInTheDocument();
    await pickOption(user, 'Channel', 'plain');
    expect(screen.getByRole('textbox', { name: 'Our identity' })).toHaveValue('desk');
    await pickOption(user, 'Channel', 'chat');
    await connectionBox();
    await pickOption(user, 'Connection', '+15550000001 · Connected');
    await pickOption(user, 'Channel', 'plain');
    expect(screen.getByRole('textbox', { name: 'Our identity' })).toHaveValue('');
  });

  it("shows the server's refusal of the connection under the field", async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'connection conn-1 is not yours';
    renderDialog({
      createOrReplaceConversationRoute: vi.fn().mockRejectedValue(
        new ApiError(refusal, 400, undefined, undefined, {
          error: refusal,
          field: 'connection_id',
        }),
      ),
    });

    await fillRoute(user);
    await pickChannel(user, 'chat');
    await connectionBox();
    await pickOption(user, 'Connection', '+15550000001 · Connected');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByText(refusal)).toHaveClass('tai-field-error');
    expect(await connectionBox()).toHaveAccessibleDescription(`${HELP} ${refusal}`);
  });

  it('says where to connect one when the caller has none', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ listConnections: connections() });

    await pickChannel(user, 'chat');
    const note = await screen.findByText(/You have no numbers on chat/);
    expect(note).toHaveTextContent(
      'You have no numbers on chat. Connect one on the Connectors screen.',
    );
    expect(screen.getByRole('link', { name: 'Connectors screen' })).toBeInTheDocument();
    expect(await connectionBox()).toBeDisabled();
  });
});

describe('RouteFormDialog — connection reads', () => {
  it('holds the select while the connections are read', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ listConnections: vi.fn(() => new Promise<never>(() => undefined)) });

    await pickChannel(user, 'chat');
    expect(await connectionBox()).toBeDisabled();
    expect(await connectionBox()).toHaveTextContent('Loading connections…');
  });

  it.each(['listConnections', 'listConnectors'] as const)(
    'shows a failed %s with a retry that brings the options',
    async (read) => {
      const user = userEvent.setup({ delay: null });
      const stub = renderDialog();
      vi.mocked(stub[read] as () => Promise<unknown>).mockRejectedValueOnce(
        new ApiError('boom', 500),
      );

      await pickChannel(user, 'chat');
      expect(await screen.findByText('boom')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Retry' }));
      await connectionBox();
      await pickOption(user, 'Connection', '+15550000001 · Connected');
      expect(screen.getByText('Our identity: +15550000001')).toBeInTheDocument();
    },
  );

  it('says the session cannot list connections, and still offers the stored one', async () => {
    renderDialog({ listConnections: forbidden() }, storedRoute());

    expect(await screen.findByText(/This session cannot list connections/)).toBeInTheDocument();
    expect(await connectionBox()).toHaveTextContent('+15550000009');
  });

  it("calls them connections where the session cannot read the connector's words", async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ listConnectors: forbidden() });

    await pickChannel(user, 'chat');
    await waitFor(async () => {
      expect(await connectionBox()).toBeEnabled();
    });
    expect(await connectionBox()).toHaveAccessibleDescription(
      'The connection this route answers from: one of yours, or one shared with everyone.',
    );
  });
});

describe('RouteFormDialog — a stored connection', () => {
  it('is preselected on an edit', async () => {
    renderDialog({ listConnections: connections(line('conn-9', '+15550000009')) }, storedRoute());

    await waitFor(async () => {
      expect(await connectionBox()).toHaveTextContent('+15550000009 · Connected');
    });
    expect(screen.queryByText('not available')).not.toBeInTheDocument();
  });

  it('stays as one flagged option where the list does not offer it, and is saved as it stands', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = written();
    renderDialog({ createOrReplaceConversationRoute }, storedRoute());

    expect(await screen.findByText('not available')).toBeInTheDocument();
    expect(await connectionBox()).toHaveTextContent('+15550000009 (not available)');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({ connection_id: 'conn-9' }),
      );
    });
  });

  it('is sent where the session cannot list channels, until another identity is typed', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockRejectedValue(new ApiError('no', 400));
    renderDialog({ listChannels: forbidden(), createOrReplaceConversationRoute }, storedRoute());

    expect(await screen.findByRole('textbox', { name: 'Channel' })).toHaveValue('chat');
    const identity = screen.getByRole('textbox', { name: 'Our identity' });
    expect(identity).toHaveValue('+15550000009');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenLastCalledWith(
        expect.objectContaining({ connection_id: 'conn-9' }),
      );
    });

    await user.type(identity, '8');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenLastCalledWith(
        expect.objectContaining({ our_identity: '+155500000098' }),
      );
    });
    expect(createOrReplaceConversationRoute.mock.lastCall?.[0]).not.toHaveProperty('connection_id');
  });
});
