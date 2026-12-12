/**
 * The route dialog's Session target: the caller's open sessions to pick from, the
 * empty state that sends them to Agents, the save it sends, and the server's refusal
 * of a session that is not theirs shown under the picker.
 */
import { ApiError } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { focusManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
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
  return renderWithProviders(<RouteFormDialog onClose={vi.fn()} onFailed={vi.fn()} />, {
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

const TARGET_REFUSAL = 'session ses-1 is not yours';

/** The server's refusal of the session target, naming the `target_name` member. */
const targetRefused = () =>
  vi.fn().mockRejectedValue(
    new ApiError(TARGET_REFUSAL, 400, undefined, undefined, {
      error: TARGET_REFUSAL,
      field: 'target_name',
    }),
  );

/** Fills a complete route whose target is the session `ses-1`. */
async function fillSessionRoute(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
  await pickOption(user, 'Target kind', 'Session');
  await pickOption(user, 'Session', /^assistant v3/);
  await pickOption(user, 'Door', 'Channel');
  await pickOption(user, 'Channel', 'whatsapp');
  await user.type(screen.getByRole('textbox', { name: 'Our identity' }), '+15550000000');
  await pickOption(user, 'Runs as', 'svc-events');
}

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

  it("keeps the sessions and the tool descriptions over a failed re-read, said on the form's line", async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({
      listSessions: vi
        .fn()
        .mockResolvedValueOnce({ items: [makeSession()], total: 1 })
        .mockRejectedValue(new ApiError('sessions down', 502)),
      listToolTags: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockRejectedValue(new ApiError('tags down', 502)),
    });
    await pickOption(user, 'Target kind', 'Session');
    await pickOption(user, 'Session', /^assistant v3/);
    refocusWindow();
    const dialog = screen.getByRole('dialog');
    const line = await within(dialog).findByText(/^Could not refresh this form: /);
    await waitFor(() => {
      expect(line).toHaveTextContent('sessions down');
    });
    expect(line).toHaveTextContent('tags down');
    expect(within(dialog).getByRole('combobox', { name: 'Session' })).toHaveTextContent(
      /^assistant v3/,
    );
    expect(within(dialog).queryByText(/Could not load tool descriptions/)).toBeNull();
    focusManager.setFocused(undefined);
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
    const createOrReplaceConversationRoute = targetRefused();
    renderDialog({ listSessions: sessions(), createOrReplaceConversationRoute });

    await fillSessionRoute(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({ target_kind: 'session', target_name: 'ses-1' }),
      );
    });
    expect(await screen.findByText(TARGET_REFUSAL)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Session' })).toHaveAccessibleDescription(
      expect.stringContaining(TARGET_REFUSAL),
    );
    expect(screen.getAllByText(TARGET_REFUSAL)).toHaveLength(1);
  });

  it('shows the refusal under the form while another target kind is picked, and under the Session picker again on Session', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = targetRefused();
    renderDialog({ listSessions: sessions(), createOrReplaceConversationRoute });

    await fillSessionRoute(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    expect(await screen.findByText(TARGET_REFUSAL)).toBeInTheDocument();

    await pickOption(user, 'Target kind', 'Agent');
    expect(screen.getByRole('alert')).toHaveTextContent(TARGET_REFUSAL);
    const agent = screen.getByRole('combobox', { name: 'Agent' });
    expect(agent).not.toHaveAttribute('aria-invalid');
    expect(agent).not.toHaveAccessibleDescription(expect.stringContaining(TARGET_REFUSAL));
    expect(screen.getAllByText(TARGET_REFUSAL)).toHaveLength(1);

    await pickOption(user, 'Target kind', 'Session');
    expect(screen.getByRole('combobox', { name: 'Session' })).toHaveAccessibleDescription(
      expect.stringContaining(TARGET_REFUSAL),
    );
    expect(screen.getAllByText(TARGET_REFUSAL)).toHaveLength(1);
  });

  /** Renders the dialog, sends a Session route the server refuses, and waits for the refusal. */
  async function submitRefusedSessionRoute(
    user: ReturnType<typeof userEvent.setup>,
  ): Promise<ReturnType<typeof targetRefused>> {
    const createOrReplaceConversationRoute = targetRefused();
    renderDialog({ listSessions: sessions(), createOrReplaceConversationRoute });
    await fillSessionRoute(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    expect(await screen.findByText(TARGET_REFUSAL)).toBeInTheDocument();
    return createOrReplaceConversationRoute;
  }

  /** The texts of every alert on screen: the field errors, and the form's own when one shows. */
  const alertTexts = (): (string | null)[] =>
    screen.queryAllByRole('alert').map((alert) => alert.textContent);

  it('after the refusal, a submit with no agent name shows the agent error under the Agent picker, and the refusal nowhere', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = await submitRefusedSessionRoute(user);

    await pickOption(user, 'Target kind', 'Agent');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    const agent = screen.getByRole('combobox', { name: 'Agent' });
    expect(agent).toHaveAttribute('aria-invalid', 'true');
    expect(agent).toHaveAccessibleDescription(
      expect.stringContaining('An agent name is required.'),
    );
    expect(screen.queryByText(TARGET_REFUSAL)).not.toBeInTheDocument();
    expect(alertTexts()).toEqual(['An agent name is required.']);
    expect(createOrReplaceConversationRoute).toHaveBeenCalledOnce();
  });

  it('after the refusal, a submit with an agent picked and no route name shows the route name error, and the refusal nowhere', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = await submitRefusedSessionRoute(user);

    await pickOption(user, 'Target kind', 'Agent');
    await pickOption(user, 'Agent', 'assistant');
    await user.clear(screen.getByRole('textbox', { name: 'Route name' }));
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(screen.getByRole('textbox', { name: 'Route name' })).toHaveAccessibleDescription(
      expect.stringContaining('A route name is required.'),
    );
    expect(screen.getByRole('combobox', { name: 'Agent' })).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(TARGET_REFUSAL)).not.toBeInTheDocument();
    expect(alertTexts()).toEqual(['A route name is required.']);
    expect(createOrReplaceConversationRoute).toHaveBeenCalledOnce();
  });

  it('after the refusal and a blocked Agent submit, the Session picker shows no refusal on Session', async () => {
    const user = userEvent.setup({ delay: null });
    await submitRefusedSessionRoute(user);

    await pickOption(user, 'Target kind', 'Agent');
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    await pickOption(user, 'Target kind', 'Session');

    const session = screen.getByRole('combobox', { name: 'Session' });
    expect(session).not.toHaveAttribute('aria-invalid');
    expect(session).not.toHaveAccessibleDescription(expect.stringContaining(TARGET_REFUSAL));
    expect(screen.queryByText(TARGET_REFUSAL)).not.toBeInTheDocument();
  });

  it('shows a refusal naming no member under the form, whatever its text', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'session ses-1 is not yours';
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValue(new ApiError(refusal, 400, undefined, undefined, { error: refusal }));
    renderDialog({ listSessions: sessions(), createOrReplaceConversationRoute });

    await fillSessionRoute(user);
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
        onFailed={vi.fn()}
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
