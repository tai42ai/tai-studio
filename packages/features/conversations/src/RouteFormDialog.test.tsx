/**
 * The route create/edit dialog: the binding fields (route name, the picked target, the
 * door with its channel and identity hint, the execution key), the schema-driven settings
 * (the five door-contract jq fields of a tool target, the overlap policy, the reply
 * texts), the flat wire body a submit sends, the inline required-field guard, edit
 * prefill with a read-only name, the pickers' refused and failed reads, and the shown-once
 * `callback_secret` reveal for an api-door write. The execution-key readings are in
 * `RouteFormDialog.execution-key.test.tsx`.
 */
import { ApiError, type MeProjection } from '@tai42/api-client';
import {
  agentsListKey,
  channelsListKey,
  ExpressionFieldContext,
  type ExpressionFieldProps,
} from '@tai42/studio-sdk';
import { StaticToolDisplayNamesProvider } from '@tai42/studio-sdk/testing';
import type { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { RouteFormDialog } from './RouteFormDialog';
import {
  agentListing,
  apiKey,
  channelListing,
  fullProjection,
  gateOffProjection,
  keySessionProjection,
  makeRoute,
  openSelect,
  pickOption,
  renderWithProviders,
  type StubApiClient,
  toolTag,
} from './test-utils';

/**
 * A stable stub expression door: it satisfies `ExpressionFieldProps` and renders a
 * plain labelled textarea, so a test can prove the form routed an
 * `x-tai42-expression` field through the injected door WITHOUT pulling in the real
 * jq subgraph.
 */
function StubExpressionField({ label, value, onChange }: ExpressionFieldProps): ReactNode {
  return (
    <label>
      {label}
      <textarea
        data-testid="jq-stub"
        aria-label={label}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </label>
  );
}

// Every case drives a full Radix dialog flow — portal mount, combobox pickers, and a
// schema-driven form that re-renders on each keystroke — so userEvent runs without its
// inter-key delay; correctness stays gated by the real assertions and awaited signals below.

type User = ReturnType<typeof userEvent.setup>;

const WHATSAPP_HINT = 'The phone number in E.164 form, for example +15550000000.';
const IDENTITY_FALLBACK = 'The address on this channel that clients message.';
const DOOR_HELP =
  'Where messages arrive and how the answer goes back: a channel answers on its own medium; the API door answers to a callback URL, or the caller polls.';

const never = <T,>(): Promise<T> => new Promise<T>(() => undefined);

/** The pickers' reads: two agents, two tools, a channel with a hint and one without, one key. */
function pickerClient(overrides: StubApiClient = {}): StubApiClient {
  return {
    listAgents: vi.fn().mockResolvedValue(agentListing(['assistant', 'researcher'])),
    listTools: vi.fn().mockResolvedValue(['lookup_record', 'lookup_account']),
    listToolTags: vi
      .fn()
      .mockResolvedValue([
        toolTag('lookup_record', null),
        toolTag('lookup_account', 'Reads one account by its identifier'),
      ]),
    listChannels: vi.fn().mockResolvedValue(
      channelListing([
        ['whatsapp', WHATSAPP_HINT],
        ['telegram', null],
      ]),
    ),
    listTokensPayload: vi.fn().mockResolvedValue([apiKey({ user_id: 'svc-events' })]),
    ...overrides,
  };
}

function renderDialog({
  initial,
  client = {},
  projection = keySessionProjection(),
  seed,
  onClose = vi.fn(),
  expressionField,
  toolDisplayNames = {},
}: {
  readonly initial?: ReturnType<typeof makeRoute>;
  readonly client?: StubApiClient;
  readonly projection?: MeProjection;
  readonly seed?: (queryClient: QueryClient) => void;
  readonly onClose?: () => void;
  readonly expressionField?: (props: ExpressionFieldProps) => ReactNode;
  readonly toolDisplayNames?: Readonly<Record<string, string>>;
} = {}) {
  const dialog = (
    <StaticToolDisplayNamesProvider names={toolDisplayNames}>
      <RouteFormDialog initial={initial} onClose={onClose} />
    </StaticToolDisplayNamesProvider>
  );
  return renderWithProviders(
    expressionField === undefined ? (
      dialog
    ) : (
      <ExpressionFieldContext.Provider value={expressionField}>
        {dialog}
      </ExpressionFieldContext.Provider>
    ),
    { client: pickerClient(client), projection, ...(seed === undefined ? {} : { seed }) },
  );
}

async function pickTarget(user: User, kind: 'Agent' | 'Tool', name: string): Promise<void> {
  await pickOption(user, 'Target kind', kind);
  await pickOption(user, kind, name);
}

async function pickChannelDoor(user: User, channel: string, identity: string): Promise<void> {
  await pickOption(user, 'Door', 'Channel');
  await pickOption(user, 'Channel', channel);
  await user.type(screen.getByRole('textbox', { name: 'Our identity' }), identity);
}

async function pickKey(user: User, key = 'svc-events'): Promise<void> {
  await pickOption(user, 'Runs as', key);
}

/** The five programs as a route without any sends them. */
const NO_PROGRAMS = {
  start_expr: null,
  reply_expr: null,
  cancel_expr: null,
  resume_expr: null,
  extras_expr: null,
} as const;

const identityBox = (): HTMLElement => screen.getByRole('textbox', { name: 'Our identity' });

/** Fill the fields an agent route behind the API door needs. */
async function fillApiRoute(user: User): Promise<void> {
  await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
  await pickTarget(user, 'Agent', 'assistant v1');
  await pickOption(user, 'Door', 'API');
  await pickKey(user);
}

/** The rows of one fixed reply. */
function replyGroup(reply: string): HTMLElement {
  return within(screen.getByRole('group', { name: 'Reply texts' })).getByRole('group', {
    name: reply,
  });
}

/** Add a fixed reply's text in one language, as a new last row. */
async function addReplyText(user: User, reply: string, tag: string, text: string): Promise<void> {
  const group = within(replyGroup(reply));
  await user.click(group.getByRole('button', { name: 'Add entry' }));
  const key = group.getAllByRole('textbox', { name: /^Key / }).at(-1);
  const value = group.getAllByRole('textbox', { name: 'Text' }).at(-1);
  if (key === undefined || value === undefined) throw new Error(`${reply} drew no new row`);
  await user.type(key, tag);
  await user.type(value, text);
}

describe('RouteFormDialog — create', () => {
  it('renders the blank create form with the identity, target, door, and key fields', async () => {
    renderDialog();

    expect(screen.getByRole('textbox', { name: 'Route name' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Target' })).toHaveAccessibleDescription(
      'What an inbound turn on this route runs.',
    );
    expect(screen.getByRole('combobox', { name: 'Target kind' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Door' })).toHaveAccessibleDescription(DOOR_HELP);
    expect(screen.getByRole('combobox', { name: 'Door' })).toBeInTheDocument();
    expect(await screen.findByRole('combobox', { name: 'Runs as' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create route' })).toBeInTheDocument();
  });

  it("describes each target kind and shows each kind's jq fields", async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();
    const jqFieldNames = [
      'Start expression',
      'Reply expression',
      'Cancel expression',
      'Resume expression',
      'Extras expression',
    ];
    const target = screen.getByRole('group', { name: 'Target' });
    expect(screen.queryByRole('group', { name: 'Expressions' })).not.toBeInTheDocument();

    await pickOption(user, 'Target kind', 'Agent');
    expect(target).toHaveAccessibleDescription(
      'Each turn runs this agent as a threaded conversation.',
    );
    expect(await screen.findByRole('combobox', { name: 'Agent' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Expressions' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Start expression' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "jq over the message payload building the session's input {text, attachments, unseen}; null starts no turn",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Reply expression' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'jq over each final message {text, structured} building the reply parts; null sends nothing',
      ),
    ).toBeInTheDocument();
    for (const name of jqFieldNames.slice(2)) {
      expect(screen.queryByRole('textbox', { name })).not.toBeInTheDocument();
    }

    await pickOption(user, 'Target kind', 'Tool');
    expect(target).toHaveAccessibleDescription(
      'Each message dispatches this tool on its own, with no thread memory.',
    );
    expect(await screen.findByRole('combobox', { name: 'Tool' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Agent' })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Expressions' })).toBeInTheDocument();
    for (const name of jqFieldNames) {
      expect(screen.getByRole('textbox', { name })).toBeInTheDocument();
    }
  });

  it('clears the picked name when the target kind changes', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await pickTarget(user, 'Tool', 'lookup_record');
    await pickOption(user, 'Target kind', 'Agent');
    expect(screen.getByRole('combobox', { name: 'Agent' })).not.toHaveTextContent('lookup_record');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByText('An agent is required.')).toBeInTheDocument();
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('drops the blank-name error once the target kind changes after the submit', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ client: { createOrReplaceConversationRoute: vi.fn() } });

    await pickOption(user, 'Target kind', 'Agent');
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    expect(await screen.findByText('An agent is required.')).toBeInTheDocument();

    await pickOption(user, 'Target kind', 'Tool');
    const tool = await screen.findByRole('combobox', { name: 'Tool' });
    expect(screen.queryByText('An agent is required.')).not.toBeInTheDocument();
    expect(tool).not.toHaveAttribute('aria-invalid');
  });

  it('sends the start and reply typed under a tool, and none of the parked-run three, once switched to an agent', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'events',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickTarget(user, 'Tool', 'lookup_record');
    await user.type(screen.getByRole('textbox', { name: 'Start expression' }), '.message');
    await user.type(screen.getByRole('textbox', { name: 'Reply expression' }), '.result');
    await user.type(screen.getByRole('textbox', { name: 'Cancel expression' }), 'null');
    await pickTarget(user, 'Agent', 'assistant v1');
    expect(screen.getByRole('textbox', { name: 'Start expression' })).toHaveValue('.message');
    expect(screen.getByRole('textbox', { name: 'Reply expression' })).toHaveValue('.result');
    await pickChannelDoor(user, 'whatsapp', '+15550000000');
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          target_kind: 'agent',
          target_name: 'assistant',
          ...NO_PROGRAMS,
          start_expr: { content: '.message' },
          reply_expr: { content: '.result' },
        }),
      );
    });
  });

  it('sends the retry choice picked for a tool target', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'events',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickTarget(user, 'Tool', 'lookup_record');
    expect(screen.getByRole('radio', { name: 'Only if the tool was never reached' })).toBeChecked();
    await user.click(
      screen.getByRole('radio', { name: 'Also when it is not known whether the tool ran' }),
    );
    // A change in the form's other fields keeps the choice.
    await user.type(screen.getByRole('textbox', { name: 'Start expression' }), '.message');
    await pickChannelDoor(user, 'whatsapp', '+15550000000');
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({ target_kind: 'tool', retry: 'not_known' }),
      );
    });
  });

  it('shows the typed programs again when the target is switched back to a tool', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();

    await pickOption(user, 'Target kind', 'Tool');
    await user.type(screen.getByRole('textbox', { name: 'Start expression' }), '.message');
    await pickOption(user, 'Target kind', 'Agent');
    await pickOption(user, 'Target kind', 'Tool');

    expect(screen.getByRole('textbox', { name: 'Start expression' })).toHaveValue('.message');
  });

  it('labels the tool options with their display names and searches either name', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ toolDisplayNames: { lookup_record: 'Find Record' } });

    await pickOption(user, 'Target kind', 'Tool');
    await user.click(await screen.findByRole('combobox', { name: 'Tool' }));
    const search = screen.getByRole('combobox', { name: 'Search tools' });
    await user.type(search, 'find');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveAccessibleName('Find Record (lookup_record)');
    await user.clear(search);
    await user.type(search, 'lookup_acc');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveAccessibleName('lookup_account');
  });

  it('finds a tool by a word of its declared description', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();

    await pickOption(user, 'Target kind', 'Tool');
    await user.click(await screen.findByRole('combobox', { name: 'Tool' }));
    await user.type(screen.getByRole('combobox', { name: 'Search tools' }), 'identifier');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveAccessibleName('lookup_account');
    expect(options[0]).toHaveAccessibleDescription('Reads one account by its identifier');
  });

  it('states a failed tool-description read on the tool field and still lists the tools', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({
      client: { listToolTags: vi.fn().mockRejectedValue(new ApiError('boom', 500)) },
    });

    await pickOption(user, 'Target kind', 'Tool');
    const tool = await screen.findByRole('combobox', { name: 'Tool' });
    await waitFor(() => {
      expect(tool).toHaveAccessibleDescription(
        'Could not load tool descriptions: boom. The tool search matches tool names only.',
      );
    });
    await user.click(tool);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'lookup_record',
      'lookup_account',
    ]);
  });

  it('states a failed tool-description read without the tool search while the tools read is pending', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({
      client: {
        listTools: vi.fn().mockReturnValue(new Promise<never>(() => undefined)),
        listToolTags: vi.fn().mockRejectedValue(new ApiError('boom', 500)),
      },
    });

    await pickOption(user, 'Target kind', 'Tool');
    const tool = await screen.findByRole('combobox', { name: 'Tool' });
    await waitFor(() => {
      expect(tool).toHaveAccessibleDescription('Could not load tool descriptions: boom.');
    });
    expect(tool).toBeDisabled();
  });

  it('states a failed tool-description read without the tool search when no tool is registered', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({
      client: {
        listTools: vi.fn().mockResolvedValue([]),
        listToolTags: vi.fn().mockRejectedValue(new ApiError('boom', 500)),
      },
    });

    await pickOption(user, 'Target kind', 'Tool');
    expect(await screen.findByText('No tools are registered on this deployment.')).toBeVisible();
    expect(await screen.findByText('Could not load tool descriptions: boom.')).toBeVisible();
    expect(document.body).not.toHaveTextContent('The tool search matches tool names only.');
  });

  it('shows only the api door field for the api door and the channel fields for channel', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();

    await pickOption(user, 'Door', 'API');
    expect(screen.getByRole('textbox', { name: 'Callback URL' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Channel' })).not.toBeInTheDocument();

    await pickOption(user, 'Door', 'Channel');
    expect(await screen.findByRole('combobox', { name: 'Channel' })).toBeInTheDocument();
    expect(identityBox()).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Callback URL' })).not.toBeInTheDocument();
  });

  it('renders the jq expression door through an injected ExpressionFieldContext', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ expressionField: StubExpressionField });

    // No expression fields exist until the tool kind is chosen; then all five
    // door-contract jqs render through the injected door.
    expect(screen.queryAllByTestId('jq-stub')).toHaveLength(0);
    await pickOption(user, 'Target kind', 'Tool');

    const doors = screen.getAllByTestId('jq-stub');
    expect(doors).toHaveLength(5);
    expect(screen.getByRole('textbox', { name: 'Start expression' })).toBe(doors[0]);
    expect(screen.getByRole('textbox', { name: 'Reply expression' })).toBe(doors[1]);
  });

  it('sends the flat wire body a tool + channel route composes on submit', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'events',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickTarget(user, 'Tool', 'lookup_record');
    await pickChannelDoor(user, 'whatsapp', '+15550000000');
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith({
        route_name: 'events',
        door: 'channel:whatsapp',
        target_kind: 'tool',
        target_name: 'lookup_record',
        ...NO_PROGRAMS,
        initial_mode: 'agent',
        runs_as: 'svc-events',
        our_identity: '+15550000000',
        callback_url: null,
        turns_per_hour_override: null,
        answer_retention_ttl_seconds: null,
        sync_wait_max_seconds: null,
        working_signal_max_seconds: null,
        max_outbound_chunks: null,
        pair_code_ttl_seconds: null,
        owed_greeting_ttl_seconds: null,
        reply_texts: null,
        locale: null,
      });
    });
  });

  it('sends the texts typed per language, leaving every other reply built-in', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'events',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await fillApiRoute(user);
    await addReplyText(user, 'Failed turn', 'en', 'Please try again.');
    await addReplyText(user, 'Failed turn', 'de', 'Bitte noch einmal.');
    await addReplyText(user, 'Pairing code', 'en', 'Your code is {{pairing_code}.');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          reply_texts: {
            error: { en: 'Please try again.', de: 'Bitte noch einmal.' },
            pairing_code: { en: 'Your code is {pairing_code}.' },
          },
        }),
      );
    });
  });

  it('draws a reply with no text as no entries under the words on who reads which text', () => {
    renderDialog();

    expect(screen.getByRole('group', { name: 'Reply texts' })).toHaveAccessibleDescription(
      "Texts per language, keyed by BCP 47 tag. A participant reads the text of their language, else the route's language, else the built-in English.",
    );
    const failedTurn = replyGroup('Failed turn');
    expect(within(failedTurn).getByText('No entries')).toBeInTheDocument();
    expect(within(failedTurn).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('refuses a blank reply text under its input and sends nothing', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await fillApiRoute(user);
    await addReplyText(user, 'Failed turn', 'en', 'Please try again.');
    await addReplyText(user, 'Failed turn', 'de', ' ');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    const [english, german] = within(replyGroup('Failed turn')).getAllByRole('textbox', {
      name: 'Text',
    });
    expect(german).toHaveAccessibleDescription(
      expect.stringContaining('Enter the reply text (up to 2,000 characters).') as string,
    );
    expect(english).not.toHaveAccessibleDescription(
      expect.stringContaining('Enter the reply text') as string,
    );
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it("shows the server's refusal of a language tag and keeps the typed text", async () => {
    const user = userEvent.setup({ delay: null });
    const refusal =
      "invalid conversation route: reply_texts.error: Value error, 'german!' is not a well-formed BCP 47 language tag";
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValue(new ApiError(refusal, 400, undefined, undefined, { error: refusal }));
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await fillApiRoute(user);
    await addReplyText(user, 'Failed turn', 'german!', 'Bitte noch einmal.');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    const failedTurn = replyGroup('Failed turn');
    expect(within(failedTurn).getByRole('textbox', { name: 'Key 1' })).toHaveValue('german!');
    expect(within(failedTurn).getByRole('textbox', { name: 'Text' })).toHaveValue(
      'Bitte noch einmal.',
    );
  });

  it("surfaces a server attach-check refusal through the dialog's error state", async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'cannot bind agent to route: an asking agent needs a reply or resume path';
    const createOrReplaceConversationRoute = vi.fn().mockRejectedValue(new Error(refusal));
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickChannelDoor(user, 'whatsapp', '+15550000000');
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
  });

  it('blocks submit with inline errors and never calls the API when required fields are blank', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ client: { createOrReplaceConversationRoute } });
    await openSelect(user, 'Runs as');
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByText('A route name is required.')).toBeInTheDocument();
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('shows a refusal naming a member with no picker of its own under the form', async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'callback_url must not name a private host';
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValue(
        new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'callback_url' }),
      );
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickChannelDoor(user, 'whatsapp', '+15550000000');
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    expect(screen.getByRole('combobox', { name: 'Runs as' })).not.toHaveAccessibleDescription(
      expect.stringContaining(refusal) as string,
    );
  });

  it("shows a refused program under its field on an agent target, and an off-screen one's under the form", async () => {
    const user = userEvent.setup({ delay: null });
    const refusal = 'start_expr does not compile: unexpected token';
    const offScreen = 'cancel_expr names no parked interaction';
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'start_expr' }),
      )
      .mockRejectedValueOnce(
        new ApiError(offScreen, 400, undefined, undefined, {
          error: offScreen,
          field: 'cancel_expr',
        }),
      );
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickTarget(user, 'Agent', 'assistant v1');
    await user.type(screen.getByRole('textbox', { name: 'Start expression' }), '.message +');
    await pickChannelDoor(user, 'whatsapp', '+15550000000');
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    const placed = await screen.findByText(refusal);
    expect(placed).toHaveClass('tai-field-error');
    expect(placed.closest('.tai-field')).toContainElement(
      screen.getByRole('textbox', { name: 'Start expression' }),
    );

    await user.click(screen.getByRole('button', { name: 'Create route' }));
    expect(await screen.findByText(offScreen)).not.toHaveClass('tai-field-error');
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
  });

  it('names the blank picked fields of a channel route', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await pickOption(user, 'Target kind', 'Tool');
    await pickOption(user, 'Door', 'Channel');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(await screen.findByText('A tool is required.')).toBeInTheDocument();
    expect(screen.getByText('A channel is required.')).toBeInTheDocument();
    expect(screen.getByText('An identity is required.')).toBeInTheDocument();
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('rejects a non-slug route name locally before any request', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'Not A Slug');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(
      await screen.findByText('Use lowercase letters, digits and hyphens.'),
    ).toBeInTheDocument();
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('rejects a callback URL carrying a user name locally before any request', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'account');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickOption(user, 'Door', 'API');
    await user.type(
      screen.getByRole('textbox', { name: 'Callback URL' }),
      'https://user@sink.example/cb',
    );
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(
      await screen.findByText('Must be an absolute https URL with no user name or password.'),
    ).toBeInTheDocument();
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('creates a poll-only api route with no callback URL', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'account',
      route: makeRoute({
        route_name: 'account',
        door: 'api:conversations-messages',
        our_identity: null,
      }),
      callback_secret: null,
    });
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'account');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickOption(user, 'Door', 'API');
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledTimes(1);
    });
    expect(createOrReplaceConversationRoute.mock.calls[0]?.[0]).toMatchObject({
      route_name: 'account',
      door: 'api:conversations-messages',
      callback_url: null,
    });
  });

  async function reachSecretReveal(user: User, onClose: () => void): Promise<void> {
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'account',
      route: makeRoute({ route_name: 'account', door: 'api:conversations-messages' }),
      callback_secret: 'super-secret-token',
    });
    renderDialog({ client: { createOrReplaceConversationRoute }, onClose });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'account');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickOption(user, 'Door', 'API');
    await user.type(
      screen.getByRole('textbox', { name: 'Callback URL' }),
      'https://sink.example/cb',
    );
    await pickKey(user);
    await user.click(screen.getByRole('button', { name: 'Create route' }));
    expect(await screen.findByText('super-secret-token')).toBeInTheDocument();
  }

  it('reveals the api-door callback secret once, then closes on Done', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    await reachSecretReveal(user, onClose);

    expect(screen.getByText(/Shown once/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the revealed secret on Escape, then closes only on the explicit Done', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    await reachSecretReveal(user, onClose);

    // Escape must NOT dismiss the reveal — the secret cannot be re-read.
    await user.keyboard('{Escape}');
    expect(screen.getByText('super-secret-token')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('RouteFormDialog — a name in use', () => {
  const REPLACES = 'A route named chat already exists. Saving will replace its settings.';
  const routes = (...items: ReturnType<typeof makeRoute>[]): StubApiClient => ({
    listConversationRoutes: vi
      .fn()
      .mockResolvedValue({ items, total: items.length, unreadable: 0 }),
  });

  it("says saving replaces the caller's route of the typed name, and only of that name", async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog({ client: routes(makeRoute()), projection: fullProjection() });

    const name = screen.getByRole('textbox', { name: 'Route name' });
    await user.type(name, 'cha');
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();
    await user.type(name, 't');
    expect(await screen.findByText(REPLACES)).toHaveRole('status');
    await user.type(name, '-2');
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();
  });

  it("says nothing of another person's route, which the caller may not edit", async () => {
    const user = userEvent.setup({ delay: null });
    const client = routes(makeRoute({ owner: 'u-other' }), makeRoute({ route_name: 'mine' }));
    renderDialog({ client, projection: fullProjection() });

    const name = screen.getByRole('textbox', { name: 'Route name' });
    await user.type(name, 'mine');
    expect(await screen.findByText(/A route named mine already exists/)).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'chat');
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();
  });

  it('says nothing on an edit, whose save is that replacement', async () => {
    const client = routes(makeRoute());
    renderDialog({ initial: makeRoute(), client, projection: fullProjection() });

    expect(await screen.findByRole('combobox', { name: 'Agent' })).toHaveTextContent('assistant');
    expect(screen.queryByText(REPLACES)).not.toBeInTheDocument();
    expect(client.listConversationRoutes).not.toHaveBeenCalled();
  });
});

describe('RouteFormDialog — "Our identity" description', () => {
  it('asks for a channel first, then shows the picked channel hint or the fallback', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();

    await pickOption(user, 'Door', 'Channel');
    expect(identityBox()).toHaveAccessibleDescription('Pick a channel to see what to enter here.');
    await pickOption(user, 'Channel', 'whatsapp');
    expect(identityBox()).toHaveAccessibleDescription(WHATSAPP_HINT);
    await user.type(identityBox(), '+15550000000');
    await pickOption(user, 'Channel', 'telegram');
    expect(identityBox()).toHaveAccessibleDescription(IDENTITY_FALLBACK);
    // Changing the channel keeps the identity the operator typed.
    expect(identityBox()).toHaveValue('+15550000000');
  });

  it('reads the loading line while the channel list is pending', () => {
    const initial = makeRoute({ door: 'channel:whatsapp' });
    renderDialog({ initial, client: { listChannels: vi.fn().mockReturnValue(never()) } });

    expect(identityBox()).toHaveAccessibleDescription("Loading this channel's hint…");
  });

  it('reads the could-not-load line and the error when the channel list fails', async () => {
    const initial = makeRoute({ door: 'channel:whatsapp' });
    renderDialog({
      initial,
      client: { listChannels: vi.fn().mockRejectedValue(new ApiError('boom', 500)) },
    });

    await waitFor(() => {
      expect(identityBox()).toHaveAccessibleDescription(
        `${IDENTITY_FALLBACK} The channel's hint could not be loaded.`,
      );
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('reads the not-installed line for a stored channel the list does not hold', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi
      .fn()
      .mockRejectedValue(new ApiError("route channel 'sms' is not a registered channel", 400));
    renderDialog({
      initial: makeRoute({ door: 'channel:sms' }),
      client: { createOrReplaceConversationRoute },
    });

    const channel = await screen.findByRole('combobox', { name: 'Channel' });
    await waitFor(() => {
      expect(channel).toHaveTextContent('sms (not installed)');
    });
    expect(screen.getByText('not installed')).toBeInTheDocument();
    expect(
      screen.getByText('sms is not installed. Pick another, or saving is refused.'),
    ).toBeInTheDocument();
    expect(identityBox()).toHaveAccessibleDescription(
      `${IDENTITY_FALLBACK} This channel is not installed, so it offers no hint.`,
    );

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "route channel 'sms' is not a registered channel",
    );
  });
});

describe('RouteFormDialog — refused and failed picker reads', () => {
  const forbidden = (): Promise<never> => Promise.reject(new ApiError('forbidden', 403));

  it('takes a typed agent name under a 403 and saves it', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: false,
      route_name: 'chat',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({
      initial: makeRoute({ runs_as: 'svc-events' }),
      client: { listAgents: vi.fn(forbidden), createOrReplaceConversationRoute },
    });

    const input = await screen.findByRole('textbox', { name: 'Agent' });
    expect(input).toHaveValue('assistant');
    expect(input).toHaveAccessibleDescription(/cannot list agents, so type the agent's exact name/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'helper');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({ target_kind: 'agent', target_name: 'helper' }),
      );
    });
  });

  it('takes a typed tool name under a 403 and saves it', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: false,
      route_name: 'chat',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({
      initial: makeRoute({ target_kind: 'tool', target_name: 'lookup_record' }),
      client: { listTools: vi.fn(forbidden), createOrReplaceConversationRoute },
    });

    const input = await screen.findByRole('textbox', { name: 'Tool' });
    expect(input).toHaveValue('lookup_record');
    expect(input).toHaveAccessibleDescription(/cannot list tools, so type the tool's exact name/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'fetch_record');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({ target_kind: 'tool', target_name: 'fetch_record' }),
      );
    });
  });

  it('states both failures, without the tool search, when the tool and tool-description reads both fail', async () => {
    renderDialog({
      initial: makeRoute({ target_kind: 'tool', target_name: 'lookup_record' }),
      client: {
        listTools: vi.fn().mockRejectedValue(new ApiError('tools down', 500)),
        listToolTags: vi.fn().mockRejectedValue(new ApiError('tags down', 500)),
      },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('tools down');
    expect(await screen.findByText('Could not load tool descriptions: tags down.')).toBeVisible();
    expect(document.body).not.toHaveTextContent('The tool search matches tool names only.');
  });

  it('shows the error state when the tool list fails', async () => {
    renderDialog({
      initial: makeRoute({ target_kind: 'tool', target_name: 'lookup_record' }),
      client: { listTools: vi.fn().mockRejectedValue(new ApiError('boom', 500)) },
    });

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('takes a typed channel name and shows the no-hint identity line under a 403', async () => {
    renderDialog({ initial: makeRoute(), client: { listChannels: vi.fn(forbidden) } });

    const input = await screen.findByRole('textbox', { name: 'Channel' });
    expect(input).toHaveAccessibleDescription(
      /cannot list channels, so type the channel's exact name/,
    );
    expect(identityBox()).toHaveAccessibleDescription(
      `${IDENTITY_FALLBACK} This session cannot read the channel list, so no hint is shown.`,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the api-keys note under a 403', async () => {
    renderDialog({ initial: makeRoute(), client: { listTokensPayload: vi.fn(forbidden) } });

    expect(
      await screen.findByText(
        'This session cannot list api keys. Picking one needs read access to GET /api/auth/tokens-payload; ask an administrator to grant it.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('RouteFormDialog — shared list reads', () => {
  it('draws the channel and agent options from data another screen already read', async () => {
    const user = userEvent.setup({ delay: null });
    const listChannels = vi.fn().mockReturnValue(never());
    const listAgents = vi.fn().mockReturnValue(never());
    renderDialog({
      client: { listChannels, listAgents },
      seed: (queryClient) => {
        queryClient.setQueryData(channelsListKey, channelListing([['signal', null]]));
        queryClient.setQueryData(agentsListKey, agentListing(['planner']));
      },
    });

    await pickOption(user, 'Door', 'Channel');
    await openSelect(user, 'Channel');
    expect(await screen.findByRole('option', { name: 'signal' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await pickOption(user, 'Target kind', 'Agent');
    await openSelect(user, 'Agent');
    expect(await screen.findByRole('option', { name: 'planner v1' })).toBeInTheDocument();
  });
});

describe('RouteFormDialog — access control off', () => {
  it('shows no execution key field, reads no key list, and posts no runs_as', async () => {
    const user = userEvent.setup({ delay: null });
    const listTokensPayload = vi.fn();
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'events',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({
      projection: gateOffProjection(),
      client: { listTokensPayload, createOrReplaceConversationRoute },
    });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickChannelDoor(user, 'whatsapp', '+15550000000');
    expect(screen.queryByRole('combobox', { name: 'Runs as' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledTimes(1);
    });
    expect(createOrReplaceConversationRoute.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
    expect(listTokensPayload).not.toHaveBeenCalled();
  });

  it('posts no runs_as on an edit of a record that stored one', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: false,
      route_name: 'chat',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({
      initial: makeRoute({ runs_as: 'svc-chat' }),
      projection: gateOffProjection(),
      client: { createOrReplaceConversationRoute },
    });

    // The projection has loaded once the pending key field is gone.
    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: 'Runs as' })).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledTimes(1);
    });
    expect(createOrReplaceConversationRoute.mock.calls[0]?.[0]).not.toHaveProperty('runs_as');
  });
});

describe('RouteFormDialog — overlap', () => {
  it('renders the blank Overlap group with the two policy radios and the settle field', () => {
    renderDialog();

    const overlap = screen.getByRole('group', { name: 'Overlap' });
    expect(overlap).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Running turn' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Deliver' })).toBeInTheDocument();
    const settle = screen.getByRole('spinbutton', { name: /^Settle window/ });
    expect(settle).toHaveValue(null);
    // Nothing is preselected: the hint carries the defaults.
    for (const radio of within(overlap).getAllByRole('radio')) {
      expect(radio).not.toBeChecked();
    }
  });

  it('shows the settle-window cross-field error inline and blocks submit', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'account');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickChannelDoor(user, 'telegram', '+15550000000');
    await pickKey(user);
    // A settle window with the default continue + one policy is refused.
    await user.type(screen.getByRole('spinbutton', { name: /^Settle window/ }), '5');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    expect(
      await screen.findByText(
        'A settle window needs Deliver set to all or Running turn set to cancel.',
      ),
    ).toBeInTheDocument();
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('sends the set overlap policy in the submit body', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: true,
      route_name: 'account',
      route: makeRoute(),
      callback_secret: null,
    });
    renderDialog({ client: { createOrReplaceConversationRoute } });

    await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'account');
    await pickTarget(user, 'Agent', 'assistant v1');
    await pickChannelDoor(user, 'telegram', '+15550000000');
    await pickKey(user);
    await user.click(
      within(screen.getByRole('group', { name: 'Running turn' })).getByRole('radio', {
        name: 'cancel',
      }),
    );
    await user.click(
      within(screen.getByRole('group', { name: 'Deliver' })).getByRole('radio', { name: 'all' }),
    );
    await user.type(screen.getByRole('spinbutton', { name: /^Settle window/ }), '5');
    await user.click(screen.getByRole('button', { name: 'Create route' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 },
        }),
      );
    });
  });
});

describe('RouteFormDialog — edit', () => {
  const existing = makeRoute({
    route_name: 'chat',
    door: 'api:conversations-messages',
    our_identity: null,
    callback_url: 'https://sink.example/answers',
    target_kind: 'tool',
    target_name: 'lookup_account',
    start_expr: { content: '.message' },
    reply_expr: null,
    initial_mode: 'manual',
    runs_as: 'svc-events',
  });

  it('prefills from the route and shows the name read-only', async () => {
    renderDialog({ initial: existing });

    expect(screen.getByDisplayValue('chat')).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Tool' })).toHaveTextContent('lookup_account');
    });
    expect(screen.getByRole('combobox', { name: 'Target kind' })).toHaveTextContent('Tool');
    expect(screen.getByRole('combobox', { name: 'Door' })).toHaveTextContent('API');
    expect(screen.getByRole('textbox', { name: 'Start expression' })).toHaveValue('.message');
    expect(screen.getByRole('textbox', { name: 'Callback URL' })).toHaveValue(
      'https://sink.example/answers',
    );
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });

  it('saves back over the same route on submit', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: false,
      route_name: 'chat',
      route: existing,
      callback_secret: 'rotated-secret',
    });
    renderDialog({ initial: existing, client: { createOrReplaceConversationRoute } });

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          route_name: 'chat',
          door: 'api:conversations-messages',
          target_kind: 'tool',
          target_name: 'lookup_account',
          start_expr: { content: '.message' },
          initial_mode: 'manual',
          runs_as: 'svc-events',
          callback_url: 'https://sink.example/answers',
        }),
      );
    });
    // An api-door save rotates the secret — the reveal shows the new one.
    expect(await screen.findByText('rotated-secret')).toBeInTheDocument();
  });

  it('sends nothing while a number is unfinished, and says so at its field', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn();
    renderDialog({ initial: existing, client: { createOrReplaceConversationRoute } });

    const settle = screen.getByRole('spinbutton', { name: /^Settle window/ });
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).not.toHaveAttribute('aria-disabled', 'true');
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(settle, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(settle, { target: { value: '' } });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(settle);
    await user.keyboard('{Enter}');
    expect(settle).toHaveAccessibleDescription(/Enter a number$/);
    await user.click(save);
    expect(createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('edits a stored agent route with its start and reply programs drawn and kept on save', async () => {
    const user = userEvent.setup({ delay: null });
    const stored = makeRoute({
      runs_as: 'svc-events',
      start_expr: { content: '{ text: .message.text }' },
      reply_expr: { id: 'route-reply' },
    });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: false,
      route_name: 'chat',
      route: stored,
      callback_secret: null,
    });
    renderDialog({ initial: stored, client: { createOrReplaceConversationRoute } });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Agent' })).toHaveTextContent('assistant');
    });
    expect(screen.getByRole('textbox', { name: 'Start expression' })).toHaveValue(
      '{ text: .message.text }',
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          target_kind: 'agent',
          target_name: 'assistant',
          ...NO_PROGRAMS,
          start_expr: { content: '{ text: .message.text }' },
          reply_expr: { id: 'route-reply' },
        }),
      );
    });
  });

  it('saves a stored tool route moved to an agent with its start program alone', async () => {
    const user = userEvent.setup({ delay: null });
    const createOrReplaceConversationRoute = vi.fn().mockResolvedValue({
      created: false,
      route_name: 'chat',
      route: existing,
      callback_secret: 'rotated-secret',
    });
    renderDialog({ initial: existing, client: { createOrReplaceConversationRoute } });

    await pickTarget(user, 'Agent', 'assistant v1');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalledWith(
        expect.objectContaining({
          target_kind: 'agent',
          target_name: 'assistant',
          ...NO_PROGRAMS,
          start_expr: { content: '.message' },
        }),
      );
    });
  });
});
