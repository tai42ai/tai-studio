/**
 * The route dialog's Session target: the caller's open sessions to pick from, the
 * empty state that sends them to Agents, the save it sends, and the server's refusal
 * of a session that is not theirs shown under the picker.
 */
import { ApiError } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RouteFormDialog } from './RouteFormDialog';
import {
  agentListing,
  apiKey,
  channelListing,
  keySessionProjection,
  makeRoute,
  makeSession,
  openSelect,
  pickOption,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

const SESSION_LINE =
  'Every message on this route reaches this session; each reply goes back to whoever sent the message.';

function renderDialog(client: StubApiClient) {
  return renderWithProviders(<RouteFormDialog onClose={vi.fn()} />, {
    client: {
      listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
      listTools: vi.fn().mockResolvedValue([]),
      listToolTags: vi.fn().mockResolvedValue([]),
      listChannels: vi.fn().mockResolvedValue(channelListing([['whatsapp', null]])),
      listTokensPayload: vi.fn().mockResolvedValue([apiKey({ user_id: 'svc-events' })]),
      ...client,
    },
    projection: keySessionProjection(),
  });
}

const sessions = (items = [makeSession()]) =>
  vi.fn().mockResolvedValue({ items, total: items.length });

describe('RouteFormDialog — Session target', () => {
  it("offers the caller's sessions that have not ended, with the route's line", async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({
      listSessions: sessions([
        makeSession(),
        makeSession({ id: 'ses-2', agent: 'researcher', state: 'closed' }),
      ]),
    });

    await pickOption(user, 'Target kind', 'Session');
    expect(screen.getByText(SESSION_LINE)).toBeInTheDocument();
    await openSelect(user, 'Session');

    expect(
      await screen.findByRole('option', { name: /^assistant v3 · idle · opened / }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /researcher/ })).not.toBeInTheDocument();
  });

  it('says there is no open session and links to Agents', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ listSessions: sessions([]) });

    await pickOption(user, 'Target kind', 'Session');

    expect(
      await screen.findByText(/You have no open sessions\. Open one from Agents first\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Agents' })).toBeInTheDocument();
  });

  it("sends the picked session and shows the server's refusal of it under the picker", async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'session ses-1 is not yours';
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'target_name' }),
      );
    renderDialog({ listSessions: sessions(), createOrReplaceConversationRoute });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickOption(user, 'Target kind', 'Session');
    await pickOption(user, 'Session', /^assistant v3/);
    await pickOption(user, 'Door', 'Channel');
    await pickOption(user, 'Channel', 'whatsapp');
    await user.type(screen.getByRole('textbox', { name: 'Our identity' }), '+15550000000');
    await pickOption(user, 'Runs as', 'svc-events');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({ target_kind: 'session', target_name: 'ses-1' }),
      );
    });
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Session' })).toHaveAccessibleDescription(
      expect.stringContaining(refusal),
    );
    expect(screen.getAllByText(refusal)).toHaveLength(1);
  });

  it('shows the refusal under the form while another target kind is picked, and under the Session picker again on Session', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'session ses-1 is not yours';
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'target_name' }),
      );
    renderDialog({ listSessions: sessions(), createOrReplaceConversationRoute });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickOption(user, 'Target kind', 'Session');
    await pickOption(user, 'Session', /^assistant v3/);
    await pickOption(user, 'Door', 'Channel');
    await pickOption(user, 'Channel', 'whatsapp');
    await user.type(screen.getByRole('textbox', { name: 'Our identity' }), '+15550000000');
    await pickOption(user, 'Runs as', 'svc-events');
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await pickOption(user, 'Target kind', 'Agent');
    expect(screen.getByRole('alert')).toHaveTextContent(refusal);
    const agent = screen.getByRole('combobox', { name: 'Agent' });
    expect(agent).not.toHaveAttribute('aria-invalid');
    expect(agent).not.toHaveAccessibleDescription(expect.stringContaining(refusal));
    expect(screen.getAllByText(refusal)).toHaveLength(1);

    await pickOption(user, 'Target kind', 'Session');
    expect(screen.getByRole('combobox', { name: 'Session' })).toHaveAccessibleDescription(
      expect.stringContaining(refusal),
    );
    expect(screen.getAllByText(refusal)).toHaveLength(1);
  });

  it('shows a refusal naming no member under the form, whatever its text', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'session ses-1 is not yours';
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValue(new ApiError(refusal, 400, undefined, undefined, { error: refusal }));
    renderDialog({ listSessions: sessions(), createOrReplaceConversationRoute });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickOption(user, 'Target kind', 'Session');
    await pickOption(user, 'Session', /^assistant v3/);
    await pickOption(user, 'Door', 'Channel');
    await pickOption(user, 'Channel', 'whatsapp');
    await user.type(screen.getByRole('textbox', { name: 'Our identity' }), '+15550000000');
    await pickOption(user, 'Runs as', 'svc-events');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    expect(screen.getByRole('combobox', { name: 'Session' })).not.toHaveAccessibleDescription(
      expect.stringContaining(refusal),
    );
  });

  it('prefills a stored session target', async () => {
    renderWithProviders(
      <RouteFormDialog
        initial={makeRoute({ target_kind: 'session', target_name: 'ses-1' })}
        onClose={vi.fn()}
      />,
      {
        client: {
          listAgents: vi.fn().mockResolvedValue(agentListing([])),
          listTools: vi.fn().mockResolvedValue([]),
          listToolTags: vi.fn().mockResolvedValue([]),
          listChannels: vi.fn().mockResolvedValue(channelListing([['whatsapp', null]])),
          listTokensPayload: vi.fn().mockResolvedValue([apiKey({ user_id: 'svc-chat' })]),
          listSessions: sessions(),
        },
        projection: keySessionProjection(),
      },
    );

    expect(await screen.findByRole('combobox', { name: 'Session' })).toHaveTextContent(
      /^assistant v3/,
    );
  });
});
