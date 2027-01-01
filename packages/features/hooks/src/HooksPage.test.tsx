/**
 * Behavioural tests for the hooks surface. Each test stubs only the client
 * methods the path under test calls and drives the real DS components through
 * TanStack Query, covering: the list (data / empty / error, incl. each row's
 * execution key, and the topic's door from the list map), the topic filter, register (valid submit +
 * invalidation), the loud invalid-JSON field error, the fire-path authorization
 * choices and the server's typed bind refusals, and delete behind a confirm dialog.
 */
import { ApiError, apiRoutes } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, heldWrite, refocusWindow } from '@tai42/test-support';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HooksPage } from './HooksPage';
import {
  accountSessionProjection,
  apiKey,
  clickWhenInteractable,
  fullProjection,
  hook,
  openSelect,
  pickTool,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
  triggerLink,
} from './test-utils';

/** Fill every field a registration requires: name, topic, tool, execution key. */
async function fillRegisterRequired(
  user: ReturnType<typeof userEvent.setup>,
  { name = 'greet', topic = 'events.created', tool = 'notify' } = {},
): Promise<void> {
  await user.type(screen.getByLabelText('Name'), name);
  await user.type(
    within(screen.getByRole('form', { name: 'Register hook' })).getByLabelText('Topic'),
    topic,
  );
  await pickTool(user, tool);
  await openSelect(user, 'Runs as');
  await user.click(await screen.findByRole('option', { name: /svc-events/ }));
}

describe('HooksPage — list', () => {
  it('renders a row per hook with name / topic / tool and gate badges', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({
        items: [
          hook({
            name: 'notify-event',
            topic: 'events.created',
            target_kind: 'tool',
            target_name: 'slack.post_message',
            condition: { content: 'amount > 100' },
            start_expr: { id: 'shape.summary' },
          }),
        ],
        total: 1,
        trigger_auth: { 'events.created': 'public' },
      }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    const row = (await screen.findByText('notify-event')).closest('tr');
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
    expect(row).not.toBeNull();
    const cells = within(row as HTMLElement);
    expect(cells.getByText('events.created')).toBeInTheDocument();
    expect(cells.getByText('slack.post_message')).toBeInTheDocument();
    expect(cells.getByText('condition')).toBeInTheDocument();
    expect(cells.getByText('start')).toBeInTheDocument();
    expect(cells.getByText('svc-events')).toBeInTheDocument();
    expect(cells.getByText('Public')).toBeInTheDocument();
  });

  it("renders each row's execution key and its topic's door, including the token combo", async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({
        items: [
          hook({
            name: 'keyed-hook',
            topic: 'events.created',
            runs_as: 'svc-least-privilege',
          }),
        ],
        total: 1,
        trigger_auth: { 'events.created': 'token+api_key' },
      }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    const row = (await screen.findByText('keyed-hook')).closest('tr');
    const cells = within(row as HTMLElement);
    expect(cells.getByText('svc-least-privilege')).toBeInTheDocument();
    expect(cells.getByText('QR token + api key')).toBeInTheDocument();

    // By index, not by text: a swapped key/door pair still satisfies a text lookup.
    const bodyCells = cells.getAllByRole('cell');
    expect(bodyCells[3]).toHaveTextContent('svc-least-privilege');
    expect(bodyCells[4]).toHaveTextContent('QR token + api key');

    // Headers, in order — a header/body mismatch would silently mislabel the table.
    const headers = within((row as HTMLElement).closest('table') as HTMLElement).getAllByRole(
      'columnheader',
    );
    expect(headers.map((h) => h.textContent)).toEqual([
      'Name',
      'Topic',
      'Target',
      'Runs as',
      'Trigger auth',
      'Gates',
      'Visibility',
      '',
    ]);
  });

  it('omits the gate badges when no condition or door jq is set', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi
        .fn()
        .mockResolvedValue({ items: [hook({ name: 'plain-hook' })], total: 1, trigger_auth: {} }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('plain-hook');
    expect(screen.queryByText('condition')).not.toBeInTheDocument();
    expect(screen.queryByText('start')).not.toBeInTheDocument();
  });

  it('shows the empty state when there are no hooks', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    expect(await screen.findByText('No hooks registered')).toBeInTheDocument();
  });

  it('shows a loud error state carrying the real message when the list fails', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockRejectedValue(new Error('boom: list failed')),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    // Scoped to the list card: a sibling form warns on the same failed query.
    const list = (await screen.findByRole('heading', { name: 'Registered hooks' })).closest(
      'div',
    ) as HTMLElement;
    expect(await within(list).findByRole('alert')).toHaveTextContent('boom: list failed');
  });
});

describe('HooksPage — a failed re-read', () => {
  it("keeps the hooks and says it on the page's one line, under its header", async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi
        .fn()
        .mockResolvedValueOnce({ items: [hook({ name: 'greet' })], total: 1, trigger_auth: {} })
        .mockRejectedValue(new ApiError('hooks down', 502)),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });
    expect(await screen.findByText('greet')).toBeInTheDocument();
    refocusWindow();
    const line = await screen.findByText('Could not refresh hooks: hooks down');
    const heading = screen.getByRole('heading', { level: 1, name: 'Hooks' });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/^Could not refresh/)).toHaveLength(1);
    expect(screen.getByText('greet')).toBeInTheDocument();
    expect(screen.queryByText(/Overwrite detection is/)).toBeNull();
  });
});

describe('HooksPage — topic filter', () => {
  it('refetches with the entered topic as the listHooks argument', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0 });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    // Initial load lists all hooks with no topic argument.
    await waitFor(() => {
      expect(listHooks).toHaveBeenCalledWith(undefined, expect.anything());
    });

    await user.type(screen.getByLabelText('Filter by topic'), 'events');

    await waitFor(() => {
      expect(listHooks).toHaveBeenCalledWith('events', expect.anything());
    });
  });
});

describe('HooksPage — register', () => {
  it('registers a hook with the built params and invalidates the list', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0 });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      registerHook,
      listHookVerifiers: vi.fn().mockResolvedValue([]),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.type(screen.getByLabelText('Tool arguments'), '{{"channel": "ops"}');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledWith({
        name: 'greet',
        topic: 'events.created',
        target_kind: 'tool',
        target_name: 'notify',
        runs_as: 'svc-events',
        tool_kwargs: { channel: 'ops' },
        subject: null,
        run_max_attempts: null,
        condition: null,
        start_expr: null,
        cancel_expr: null,
        resume_expr: null,
        extras_expr: null,
        state_binding: null,
      });
    });
    // Invalidation refetches the list: the first call was the initial load.
    await waitFor(() => {
      expect(listHooks.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('holds Register while the POST is IN FLIGHT, so a double click cannot register twice', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockReturnValue(new Promise(() => undefined));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    // Held by node, not by name: the pending button renders a spinner label.
    const submit = screen.getByRole('button', { name: 'Register' });
    await user.click(submit);

    await waitFor(() => expect(submit).toHaveAttribute('aria-disabled', 'true'));
    await user.click(submit);
    expect(registerHook).toHaveBeenCalledTimes(1);
  });

  it('shows a loud field error on invalid tool_kwargs JSON and never calls registerHook', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.type(screen.getByLabelText('Tool arguments'), 'not json');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText(/Invalid JSON/)).toBeInTheDocument();
    expect(registerHook).toHaveBeenCalledTimes(0);
  });

  it('shows a loud inline field error for a valid-JSON but non-object tool_kwargs and never calls registerHook', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    // Valid JSON, but a string literal — not the required JSON object.
    await user.type(screen.getByLabelText('Tool arguments'), '"x"');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText(/tool_kwargs must be a JSON object\./)).toBeInTheDocument();
    expect(registerHook).toHaveBeenCalledTimes(0);
  });

  it('renders a loud ErrorState when registerHook fails', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockRejectedValue(new Error('register boom'));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(await screen.findByText('register boom')).toBeInTheDocument();
  });

  it('blocks submit with every required-field error when the form is blank', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await clickWhenInteractable(user, screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText('A name is required.')).toBeInTheDocument();
    expect(screen.getByText('A topic is required.')).toBeInTheDocument();
    expect(screen.getByText('A tool is required.')).toBeInTheDocument();
    expect(registerHook).toHaveBeenCalledTimes(0);
  });
});

describe('HooksPage — register: execution key + trigger auth', () => {
  it('lists the api-keys surface in the picker, description and mint fingerprint included', async () => {
    const user = userEvent.setup({ delay: null });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await openSelect(user, 'Runs as');
    expect(
      await screen.findByRole('option', { name: 'svc-events — Event service key · kf-9f2c1d' }),
    ).toBeInTheDocument();
  });

  it("surfaces the server's pass-role refusal VERBATIM", async () => {
    const user = userEvent.setup({ delay: null });
    const message = 'runs_as svc-events is not yours to delegate';
    const registerHook = vi.fn().mockRejectedValue(new ApiError(message, 403, 'pass_role'));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("surfaces the server's token-free-evaluable refusal VERBATIM", async () => {
    const user = userEvent.setup({ delay: null });
    const message =
      'runs_as svc-events has a request-context-conditional policy and cannot be bound';
    const registerHook = vi
      .fn()
      .mockRejectedValue(new ApiError(message, 400, 'runs_as_not_token_free'));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('RESETS the bound key after a successful register', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    // A privileged key must NOT carry into the next registration.
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Runs as' })).toHaveTextContent('Select a key');
    });
  });

  it('nags about nothing before the operator has submitted', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByRole('combobox', { name: 'Runs as' });
    expect(screen.queryByText('A name is required.')).not.toBeInTheDocument();
  });

  it('clears the required-field errors after a successful register', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn().mockResolvedValue({ registered: true, name: 'greet' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    // The form blanks itself; it must not then paint the blank fields red.
    await waitFor(() => {
      expect(screen.queryByText('A name is required.')).not.toBeInTheDocument();
    });
  });

  it('clears a stale kwargs error on the next submit, while still mounted', async () => {
    const user = userEvent.setup({ delay: null });
    const registerHook = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    await user.type(screen.getByLabelText('Tool arguments'), 'not json');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(await screen.findByText(/Invalid JSON/)).toBeInTheDocument();

    // Blanking the name makes the guard return early — only the per-submit reset clears it.
    await user.clear(screen.getByLabelText('Tool arguments'));
    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Register' }));

    expect(await screen.findByText('A name is required.')).toBeInTheDocument();
    expect(screen.queryByText(/Invalid JSON/)).not.toBeInTheDocument();
    expect(registerHook).not.toHaveBeenCalled();
  });

  it("sends a register with every field but the execution key, and shows the server's refusal under the picker", async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'a hook needs a key to run as: set runs_as';
    const registerHook = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'runs_as' }),
      );
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await user.type(screen.getByLabelText('Name'), 'greet');
    await user.type(
      within(screen.getByRole('form', { name: 'Register hook' })).getByLabelText('Topic'),
      'events.created',
    );
    await pickTool(user, 'notify');
    await user.click(screen.getByRole('button', { name: 'Register' }));

    await waitFor(() => {
      expect(registerHook).toHaveBeenCalledOnce();
    });
    expect(registerHook.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Runs as' })).toHaveAccessibleDescription(
      expect.stringContaining(refusal) as string,
    );
    expect(screen.getAllByText(refusal)).toHaveLength(1);
  });

  it('keeps Register out of reach while the key list loads', async () => {
    const registerHook = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockReturnValue(new Promise(() => undefined)),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Register' })).toBeDisabled();
    });
    expect(registerHook).not.toHaveBeenCalled();
  });

  it('keeps Register out of reach when the key list FAILED', async () => {
    const registerHook = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockRejectedValue(new Error('keys boom')),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      registerHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    expect(await screen.findByText('keys boom')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Register' })).toBeDisabled();
    });
    expect(registerHook).not.toHaveBeenCalled();
  });

  it('the list and the bind form share ONE hooks-list cache entry — no parallel fetch', async () => {
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks,
    };
    const { queryClient } = renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('No hooks registered');
    // One cache entry, observed by both surfaces — never a duplicate/parallel key.
    const entries = queryClient.getQueryCache().findAll({ queryKey: ['hooks', ''] });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.observers.length).toBeGreaterThanOrEqual(2);
  });

  it('disables Register and says why when the deployment has no pickable key', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    expect(
      await screen.findByText(
        /No api keys of yours are listed\. You are signed in as an account, not an api key/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register' })).toBeDisabled();
  });
});

describe('HooksPage — the dialog opened over the register form', () => {
  it('makes the register form inert, so the pickers cannot collide', async () => {
    const user = userEvent.setup({ delay: null });
    const listTokensPayload = vi.fn().mockResolvedValue([apiKey()]);
    const client: StubApiClient = {
      baseUrl: '',
      listTokensPayload,
      listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
      listTriggerLinks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    const { queryClient } = renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: fullProjection(),
    });

    // Both forms mount an "Runs as" picker; the modal hides the background one.
    expect(await screen.findByRole('combobox', { name: 'Runs as' })).toBeInTheDocument();
    // The button rides the capability projection (a separate async from the picker's
    // key list), so await it — the combobox resolving does not mean it is present yet.
    await user.click(await screen.findByRole('button', { name: 'Create trigger link' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('combobox', { name: 'Runs as' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Register hook' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: 'Runs as' })).toHaveLength(1);

    // Both pickers observe ONE api-key cache entry — the entry, not the call count.
    expect(queryClient.getQueryCache().findAll({ queryKey: ['auth-tokens-payload'] })).toHaveLength(
      1,
    );
  });
});

describe('HooksPage — topic verifiers', () => {
  it('renders each topic → verifier binding from topic_verifiers, keys not secret values', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi.fn().mockResolvedValue({
        items: [hook({ name: 'notify-event', topic: 'events.created' })],
        total: 1,
        trigger_auth: {},
        topic_verifiers: {
          'events.created': { verifier: 'hmac-sha256', config: { secret_env: 'EVENTS_SECRET' } },
        },
      }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    const binding = await screen.findByTestId('topic-verifier-events.created');
    expect(within(binding).getByText('events.created')).toBeInTheDocument();
    expect(within(binding).getByText('hmac-sha256')).toBeInTheDocument();
    // The config KEY is shown; the secret_env value it names is never rendered.
    expect(binding).toHaveTextContent('secret_env');
    expect(screen.queryByText(/EVENTS_SECRET/)).not.toBeInTheDocument();
  });

  it('renders no verifier block when topic_verifiers is absent', async () => {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi
        .fn()
        .mockResolvedValue({ items: [hook({ name: 'plain-hook' })], total: 1, trigger_auth: {} }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('plain-hook');
    expect(screen.queryByTestId('topic-verifiers')).not.toBeInTheDocument();
  });
});

/** A session that binds and unbinds topic verifiers, and nothing else. */
const TOPIC_BINDER = scopedProjection({
  routes: [
    {
      path: apiRoutes.put_api_hooks_topics_topic_verifier.path,
      methods: ['PUT', 'DELETE'],
    },
  ],
});

describe('HooksPage — bind topic verifier', () => {
  it('feeds the verifier picker from listHookVerifiers and binds with the parsed body', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret', 'hmac_sha256']);
    const setTopicVerifier = vi
      .fn()
      .mockResolvedValue({ topic: 'events.created', verifier: 'shared_secret' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      setTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await user.type(
      within(await screen.findByRole('form', { name: 'Bind topic verifier' })).getByLabelText(
        'Topic',
      ),
      'events.created',
    );
    await openSelect(user, 'Verifier');
    await user.click(await screen.findByRole('option', { name: 'shared_secret' }));
    await user.type(
      screen.getByLabelText('Config (JSON)'),
      '{{"header": "X-Sig", "secret_env": "EVENTS_SECRET"}',
    );
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));

    await waitFor(() => {
      expect(setTopicVerifier).toHaveBeenCalledWith('events.created', {
        verifier: 'shared_secret',
        config: { header: 'X-Sig', secret_env: 'EVENTS_SECRET' },
      });
    });
    // The bind invalidates the hooks list so the display re-renders the binding.
    await waitFor(() => {
      expect(listHooks.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('omits config from the body when the config textarea is blank', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
    const setTopicVerifier = vi
      .fn()
      .mockResolvedValue({ topic: 'events.created', verifier: 'shared_secret' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      setTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await user.type(
      within(await screen.findByRole('form', { name: 'Bind topic verifier' })).getByLabelText(
        'Topic',
      ),
      'events.created',
    );
    await openSelect(user, 'Verifier');
    await user.click(await screen.findByRole('option', { name: 'shared_secret' }));
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));

    await waitFor(() => {
      expect(setTopicVerifier).toHaveBeenCalledWith('events.created', {
        verifier: 'shared_secret',
      });
    });
  });

  it('renders an honest note and disables the bind when the verifier catalog is empty', async () => {
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const listHookVerifiers = vi.fn().mockResolvedValue([]);
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    expect(await screen.findByText('No webhook verifiers registered.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bind verifier' })).toBeDisabled();
  });

  it('renders a loud error with retry when the verifier catalog fails to load', async () => {
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const listHookVerifiers = vi.fn().mockRejectedValue(new Error('verifiers boom'));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    expect(await screen.findByText('verifiers boom')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('blocks the bind (no request) on a missing topic or verifier', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
    const setTopicVerifier = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      setTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await screen.findByRole('button', { name: 'Bind verifier' });
    // No topic, no verifier picked.
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));
    expect(await screen.findByText('A topic is required.')).toBeInTheDocument();
    expect(screen.getByText('A verifier is required.')).toBeInTheDocument();
    expect(setTopicVerifier).not.toHaveBeenCalled();
  });

  it('blocks the bind with a loud field error on malformed config JSON', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
    const setTopicVerifier = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      setTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await user.type(
      within(await screen.findByRole('form', { name: 'Bind topic verifier' })).getByLabelText(
        'Topic',
      ),
      'events.created',
    );
    await openSelect(user, 'Verifier');
    await user.click(await screen.findByRole('option', { name: 'shared_secret' }));
    await user.type(screen.getByLabelText('Config (JSON)'), 'not json');
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));

    expect(await screen.findByText(/Invalid JSON/)).toBeInTheDocument();
    expect(setTopicVerifier).not.toHaveBeenCalled();
  });

  it('surfaces an unknown-verifier 400 verbatim', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
    const setTopicVerifier = vi
      .fn()
      .mockRejectedValue(new ApiError('unknown webhook verifier: shared_secret', 400));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      setTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await user.type(
      within(await screen.findByRole('form', { name: 'Bind topic verifier' })).getByLabelText(
        'Topic',
      ),
      'events.created',
    );
    await openSelect(user, 'Verifier');
    await user.click(await screen.findByRole('option', { name: 'shared_secret' }));
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));

    expect(await screen.findByText('unknown webhook verifier: shared_secret')).toBeInTheDocument();
  });

  it('after a refused bind, a bind blocked by malformed config shows the config error and no refusal', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'unknown webhook verifier: shared_secret';
    const setTopicVerifier = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
      listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
      setTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    const form = await screen.findByRole('form', { name: 'Bind topic verifier' });
    await user.type(within(form).getByLabelText('Topic'), 'events.created');
    await openSelect(user, 'Verifier');
    await user.click(await screen.findByRole('option', { name: 'shared_secret' }));
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Config (JSON)'), 'not json');
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));

    expect(screen.getByLabelText('Config (JSON)')).toHaveAccessibleDescription(
      expect.stringContaining('Invalid JSON') as string,
    );
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(setTopicVerifier).toHaveBeenCalledOnce();
  });

  it('shows the binding a re-bind will replace on an already-bound topic', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      topic_verifiers: { 'events.created': { verifier: 'shared_secret', config: {} } },
    });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret', 'hmac_sha256']);
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await screen.findByRole('button', { name: 'Bind verifier' });
    await user.type(
      within(await screen.findByRole('form', { name: 'Bind topic verifier' })).getByLabelText(
        'Topic',
      ),
      'events.created',
    );
    expect(await screen.findByText(/Replaces the current/)).toBeInTheDocument();
  });

  it('treats a topic named after an Object.prototype member as UNBOUND', async () => {
    const user = userEvent.setup({ delay: null });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
      listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    const topic = within(
      await screen.findByRole('form', { name: 'Bind topic verifier' }),
    ).getByLabelText('Topic');
    await user.type(topic, 'constructor');

    expect(topic).toHaveValue('constructor');
    expect(screen.queryByText(/Replaces the current/)).not.toBeInTheDocument();
  });
});

describe('HooksPage — unbind topic verifier', () => {
  it('unbinds a topic behind a confirm dialog and invalidates the list', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      topic_verifiers: { 'events.created': { verifier: 'shared_secret', config: {} } },
    });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
    const deleteTopicVerifier = vi
      .fn()
      .mockResolvedValue({ removed: true, topic: 'events.created' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      deleteTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await user.click(
      await screen.findByRole('button', { name: 'Unbind verifier from events.created' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/ingress becomes OPEN/);
    await clickWhenInteractable(
      user,
      within(dialog).getByRole('button', { name: 'Unbind verifier' }),
    );

    await waitFor(() => {
      expect(deleteTopicVerifier).toHaveBeenCalledWith('events.created');
    });
  });

  it('does not unbind when the confirm dialog is cancelled', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      topic_verifiers: { 'events.created': { verifier: 'shared_secret', config: {} } },
    });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
    const deleteTopicVerifier = vi.fn();
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      deleteTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await user.click(
      await screen.findByRole('button', { name: 'Unbind verifier from events.created' }),
    );
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(deleteTopicVerifier).not.toHaveBeenCalled();
  });

  it('surfaces a 404 verbatim in the unbind dialog', async () => {
    const user = userEvent.setup({ delay: null });
    const listHooks = vi.fn().mockResolvedValue({
      items: [],
      total: 0,
      topic_verifiers: { 'events.created': { verifier: 'shared_secret', config: {} } },
    });
    const listHookVerifiers = vi.fn().mockResolvedValue(['shared_secret']);
    const deleteTopicVerifier = vi
      .fn()
      .mockRejectedValue(new ApiError('no verifier bound to topic', 404));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks,
      listHookVerifiers,
      deleteTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    await user.click(
      await screen.findByRole('button', { name: 'Unbind verifier from events.created' }),
    );
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(
      user,
      within(dialog).getByRole('button', { name: 'Unbind verifier' }),
    );

    expect(await screen.findByText('no verifier bound to topic')).toBeInTheDocument();
  });

  it("resets the mutation on open, so one topic's failed unbind does not leak its error into the next topic's dialog", async () => {
    const user = userEvent.setup({ delay: null });
    // The unbind fails for the first topic; the second topic's dialog never submits.
    const deleteTopicVerifier = vi
      .fn()
      .mockRejectedValue(new ApiError('unbind of events.created is forbidden', 403));
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHooks: vi.fn().mockResolvedValue({
        items: [],
        total: 0,
        topic_verifiers: {
          'events.created': { verifier: 'shared_secret', config: {} },
          'alerts.raised': { verifier: 'shared_secret', config: {} },
        },
      }),
      listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
      deleteTopicVerifier,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: TOPIC_BINDER,
    });

    // Topic A: open the confirm, unbind, and it fails loudly.
    await user.click(
      await screen.findByRole('button', { name: 'Unbind verifier from events.created' }),
    );
    const dialogA = await screen.findByRole('dialog');
    await clickWhenInteractable(
      user,
      within(dialogA).getByRole('button', { name: 'Unbind verifier' }),
    );
    expect(await screen.findByText('unbind of events.created is forbidden')).toBeInTheDocument();

    // Cancel A's dialog.
    await cancelDialog(dialogA);

    // Topic B: opening the confirm must reset the mutation — A's stale error must NOT
    // leak into the freshly-opened dialog before any action is taken.
    await user.click(screen.getByRole('button', { name: 'Unbind verifier from alerts.raised' }));
    const dialogB = await screen.findByRole('dialog');
    expect(
      within(dialogB).queryByText('unbind of events.created is forbidden'),
    ).not.toBeInTheDocument();
    expect(within(dialogB).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('HooksPage — delete', () => {
  it('unregisters a hook behind a confirm dialog', async () => {
    const user = userEvent.setup({ delay: null });
    const unregisterHook = vi.fn().mockResolvedValue({ removed: true, name: 'notify-event' });
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue([]),
      listHooks: vi
        .fn()
        .mockResolvedValue({ items: [hook({ name: 'notify-event' })], total: 1, trigger_auth: {} }),
      unregisterHook,
    };
    renderWithProviders(<HooksPage search={{}} />, {
      client,
      projection: accountSessionProjection(),
    });

    await screen.findByText('notify-event');
    expect(unregisterHook).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Delete hook notify-event' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Delete hook' }));

    await waitFor(() => {
      expect(unregisterHook).toHaveBeenCalledWith('notify-event');
    });
  });
});

describe('HooksPage — a share refused after its dialog is gone', () => {
  it("a hook's share cancelled then refused shows the refusal under the page's header", async () => {
    const refused = deferred<never>();
    renderWithProviders(<HooksPage search={{}} />, {
      client: {
        listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
        listHookVerifiers: vi.fn().mockResolvedValue([]),
        listHooks: vi
          .fn()
          .mockResolvedValue({ items: [hook({ name: 'mine' })], total: 1, trigger_auth: {} }),
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
        shareHook: vi.fn(() => refused.promise),
      },
      projection: accountSessionProjection(),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share hook mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Share mine' })).toBeNull();

    refused.reject(new ApiError('sharing is off', 403));
    expect(
      await screen.findByText('Could not share hook mine: sharing is off'),
    ).toBeInTheDocument();
  });
});

describe('a write that ends after its dialog was cancelled', () => {
  function renderPage(overrides: StubApiClient) {
    const client: StubApiClient = {
      listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
      listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
      listHooks: vi.fn().mockResolvedValue({
        items: [
          hook({
            name: 'first',
            owner: 'u-test',
            target_kind: 'tool',
            target_name: 't',
            runs_as: 'svc-events',
          }),
          hook({
            name: 'second',
            owner: 'u-test',
            target_kind: 'tool',
            target_name: 't',
            runs_as: 'svc-events',
          }),
        ],
        total: 2,
        trigger_auth: {},
        topic_verifiers: {
          'events.created': { verifier: 'shared_secret', config: {} },
          'events.closed': { verifier: 'shared_secret', config: {} },
        },
      }),
      listTriggerLinks: vi.fn().mockResolvedValue({
        items: [triggerLink({ name: 'wall-poster' }), triggerLink({ name: 'door-card' })],
        total: 2,
      }),
      ...overrides,
    };
    renderWithProviders(<HooksPage search={{}} />, { client, projection: fullProjection() });
    return userEvent.setup({ delay: null, pointerEventsCheck: 0 });
  }

  /** Opens `opener`'s dialog, presses `confirm` in it, then cancels it. */
  async function confirmThenCancel(
    user: ReturnType<typeof userEvent.setup>,
    opener: string,
    confirm: string,
  ): Promise<void> {
    await user.click(await screen.findByRole('button', { name: opener }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: confirm })).toBeEnabled();
    });
    await user.click(within(dialog).getByRole('button', { name: confirm }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  }

  it('a delete leaves the confirm opened since', async () => {
    const remove = heldWrite();
    const user = renderPage({ unregisterHook: remove.write });
    await confirmThenCancel(user, 'Delete hook first', 'Delete hook');
    await user.click(screen.getByRole('button', { name: 'Delete hook second' }));

    await remove.land({ removed: true });
    expect(screen.getByRole('dialog', { name: 'Delete hook' })).toHaveTextContent('second');
  });

  it("the edited hook's name is fixed, while its topic can be changed", async () => {
    const user = renderPage({});
    await user.click(await screen.findByRole('button', { name: 'Edit hook first' }));
    const edit = within(screen.getByRole('dialog', { name: 'Edit hook' }));
    expect(edit.getByLabelText('Name')).toHaveAttribute('readonly');
    expect(edit.getByLabelText('Topic')).not.toHaveAttribute('readonly');
    await user.type(edit.getByLabelText('Name'), '-renamed');
    expect(edit.getByLabelText('Name')).toHaveValue('first');
  });

  it('a save leaves the edit dialog opened since, and what is typed there', async () => {
    const save = heldWrite();
    const user = renderPage({ registerHook: save.write });
    await confirmThenCancel(user, 'Edit hook first', 'Save changes');
    await user.click(screen.getByRole('button', { name: 'Edit hook second' }));
    const edit = within(screen.getByRole('dialog', { name: 'Edit hook' }));
    await user.type(edit.getByLabelText('Topic'), '.typed');

    await save.land({ registered: true, name: 'first' });
    expect(edit.getByLabelText<HTMLInputElement>('Topic').value).toMatch(/\.typed$/);
  });

  it('an unbind leaves the confirm opened since', async () => {
    const unbind = heldWrite();
    const user = renderPage({ deleteTopicVerifier: unbind.write });
    await confirmThenCancel(user, 'Unbind verifier from events.created', 'Unbind verifier');
    await user.click(screen.getByRole('button', { name: 'Unbind verifier from events.closed' }));

    await unbind.land({ removed: true, topic: 'events.created' });
    expect(screen.getByRole('dialog')).toHaveTextContent('events.closed');
  });

  it('a revoke leaves the confirm opened since', async () => {
    const revoke = heldWrite();
    const user = renderPage({ deleteTriggerLink: revoke.write });
    await confirmThenCancel(user, 'Revoke trigger link wall-poster', 'Revoke link');
    await user.click(screen.getByRole('button', { name: 'Revoke trigger link door-card' }));

    await revoke.land({ removed: true, name: 'wall-poster' });
    expect(screen.getByRole('dialog')).toHaveTextContent('door-card');
  });

  it.each([
    ['unregisterHook', 'Delete hook first', 'Delete hook', 'delete hook first'],
    ['registerHook', 'Edit hook first', 'Save changes', 'save hook first'],
    [
      'deleteTopicVerifier',
      'Unbind verifier from events.created',
      'Unbind verifier',
      'unbind the verifier from events.created',
    ],
    [
      'deleteTriggerLink',
      'Revoke trigger link wall-poster',
      'Revoke link',
      'revoke trigger link wall-poster',
    ],
  ])(
    'a refused %s is said under the header until the next dialog opens',
    async (route, opener, confirm, about) => {
      const act = heldWrite();
      const user = renderPage({ [route]: act.write });
      await confirmThenCancel(user, opener, confirm);

      await act.refuse(new ApiError('the store is read-only', 409));
      expect(screen.getByText(`Could not ${about}: the store is read-only`)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: opener }));
      expect(screen.queryByText(/the store is read-only/)).not.toBeInTheDocument();
    },
  );
});

describe('HooksPage — a form after its write', () => {
  async function sendHook() {
    const user = userEvent.setup({ delay: null });
    const register = heldWrite();
    renderWithProviders(<HooksPage search={{}} />, {
      client: {
        listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
        listHookVerifiers: vi.fn().mockResolvedValue([]),
        listHooks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
        registerHook: register.write,
      },
      projection: accountSessionProjection(),
    });
    await screen.findByText('No hooks registered');
    await fillRegisterRequired(user);
    const name = screen.getByLabelText('Name');
    await user.type(name, '{Enter}');
    expect(register.write).toHaveBeenCalledOnce();
    return { user, write: register, field: name };
  }

  async function sendVerifier(typedTopic = 'events.created') {
    const user = userEvent.setup({ delay: null });
    const bind = heldWrite();
    renderWithProviders(<HooksPage search={{}} />, {
      client: {
        listTokensPayload: vi.fn().mockResolvedValue([apiKey()]),
        listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
        listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
        setTopicVerifier: bind.write,
      },
      projection: TOPIC_BINDER,
    });
    const form = await screen.findByRole('form', { name: 'Bind topic verifier' });
    const topic = within(form).getByLabelText('Topic');
    await openSelect(user, 'Verifier');
    await user.click(await screen.findByRole('option', { name: 'shared_secret' }));
    await user.type(topic, `${typedTopic}{Enter}`);
    expect(bind.write).toHaveBeenCalledOnce();
    return { user, write: bind, field: topic };
  }

  it('keeps the whole hook with an edit made since the press, and sends it again', async () => {
    const { user, write, field } = await sendHook();
    await user.type(field, 'x');
    await write.land({ registered: true, name: 'greet' });
    expect(field).toHaveValue('greetx');
    expect(field).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Runs as' })).toHaveTextContent('svc-events');
    await user.keyboard('{Enter}');
    expect(write.write).toHaveBeenCalledTimes(2);
    expect(write.write).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'greetx', topic: 'events.created', target_name: 'notify' }),
    );
  });

  it('empties the hook it sent', async () => {
    const { write, field } = await sendHook();
    await write.land({ registered: true, name: 'greet' });
    expect(field).toHaveValue('');
  });

  it('keeps the whole binding with an edit made since the press, and sends it again', async () => {
    const { user, write, field } = await sendVerifier();
    await user.type(field, 'x');
    await write.land({ topic: 'events.created', verifier: 'shared_secret' });
    expect(field).toHaveValue('events.createdx');
    expect(field).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Verifier' })).toHaveTextContent('shared_secret');
    await user.keyboard('{Enter}');
    expect(write.write).toHaveBeenLastCalledWith('events.createdx', { verifier: 'shared_secret' });
  });

  it('empties the binding it sent', async () => {
    const { write, field } = await sendVerifier();
    await write.land({ topic: 'events.created', verifier: 'shared_secret' });
    expect(field).toHaveValue('');
  });

  it('keeps the whole hook where the edit made since the press is its topic', async () => {
    const { user, write, field } = await sendHook();
    const topic = within(screen.getByRole('form', { name: 'Register hook' })).getByLabelText(
      'Topic',
    );
    await user.type(topic, 'x');
    await write.land({ registered: true, name: 'greet' });
    expect(field).toHaveValue('greet');
    expect(topic).toHaveValue('events.createdx');
  });

  it('keeps the whole binding where the edit made since the press is its config', async () => {
    const { user, write, field } = await sendVerifier();
    const config = screen.getByLabelText('Config (JSON)');
    await user.click(config);
    await user.paste('{"header":"X-Sig"}');
    await write.land({ topic: 'events.created', verifier: 'shared_secret' });
    expect(field).toHaveValue('events.created');
    expect(config).toHaveValue('{"header":"X-Sig"}');
  });

  it('sends a topic typed with spaces around it without them', async () => {
    const { write } = await sendVerifier(' events.created ');
    expect(write.write).toHaveBeenCalledWith('events.created', { verifier: 'shared_secret' });
  });
});
