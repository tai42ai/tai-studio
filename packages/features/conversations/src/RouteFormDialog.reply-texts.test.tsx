/**
 * The route dialog's "Reply texts": the replies the picked door admits, the platform's apart from
 * the channel's; the texts typed per language and per plural form; and every state of the group —
 * loading, refused, failed, a door changed under texts already typed, and a refusal at the save.
 */
import {
  ApiError,
  type ConversationReplyCodes,
  type ReplyTextDeclaration,
} from '@tai42/api-client';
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
  openSelect,
  pickOption,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

type User = ReturnType<typeof userEvent.setup>;

function reply(
  code: string,
  description: string,
  text: ReplyTextDeclaration['default'],
  more: Partial<ReplyTextDeclaration> = {},
): ReplyTextDeclaration {
  return {
    code,
    description,
    default: text,
    tokens: [],
    required_tokens: [],
    plural_token: null,
    ...more,
  };
}

const ERROR = 'A message the person sent could not be handled.';
const PAIRING = 'The person is given a pairing code.';
const MIN_LENGTH = 'A text is shorter than the field takes.';
const SESSION_ENDED = 'The chat session is over.';

const PLATFORM = [
  reply('error', ERROR, 'Sorry, something went wrong.'),
  reply('pairing_code', PAIRING, 'Your pairing code is {pairing_code}.', {
    tokens: ['pairing_code', 'expires_at'],
    required_tokens: ['pairing_code'],
  }),
  reply(
    'field_min_length',
    MIN_LENGTH,
    { one: 'Enter at least {min} character', other: 'Enter at least {min} characters' },
    { tokens: ['min'], plural_token: 'min' },
  ),
];

/** The door's answer: the web channel declares one reply, every other door the platform's alone. */
const codesOf = (door: string | undefined): Promise<ConversationReplyCodes> =>
  Promise.resolve({
    platform: PLATFORM,
    channel:
      door === 'channel:web' ? [reply('session_ended', SESSION_ENDED, 'Your session ended.')] : [],
  });

const written = () =>
  vi.fn().mockResolvedValue({
    created: true,
    route_name: 'events',
    route: makeRoute(),
    callback_secret: null,
  });

function renderDialog(overrides: StubApiClient = {}, initial?: ReturnType<typeof makeRoute>) {
  const client = {
    listAgents: vi.fn().mockResolvedValue(agentListing(['assistant'])),
    listTools: vi.fn().mockResolvedValue([]),
    listToolTags: vi.fn().mockResolvedValue([]),
    listTokensPayload: vi.fn().mockResolvedValue([apiKey({ user_id: 'svc-events' })]),
    listConversationRoutes: vi.fn().mockResolvedValue({ items: [], total: 0, unreadable: 0 }),
    listChannels: vi.fn().mockResolvedValue(
      channelListing([
        ['web', null],
        ['whatsapp', null],
      ]),
    ),
    listConversationReplyCodes: vi.fn(codesOf),
    createOrReplaceConversationRoute: written(),
    ...overrides,
  };
  renderWithProviders(<RouteFormDialog initial={initial} onClose={vi.fn()} />, {
    client,
    projection: keySessionProjection(),
  });
  return client;
}

const group = (name: string): HTMLElement => screen.getByRole('group', { name });

async function addReply(user: User, owner: string, description: string): Promise<HTMLElement> {
  await screen.findByRole('combobox', { name: `Add a ${owner} reply` });
  await pickOption(user, `Add a ${owner} reply`, description);
  return group(description);
}

/** Add an entry in `language`; returns its row's queries, the last of the reply. */
async function addLanguage(user: User, at: HTMLElement, language: string): Promise<void> {
  await user.click(within(at).getByRole('button', { name: 'Add a language' }));
  const key = within(at).getAllByRole('textbox', { name: 'Language' }).at(-1);
  if (key === undefined) throw new Error('no new row');
  await user.type(key, language);
}

async function addText(user: User, at: HTMLElement, language: string, text: string) {
  await addLanguage(user, at, language);
  const box = within(at).getAllByRole('textbox', { name: 'Text' }).at(-1);
  if (box === undefined) throw new Error('no text box');
  await user.type(box, text);
}

async function fillApiRoute(user: User): Promise<void> {
  await user.type(screen.getByRole('textbox', { name: 'Route name' }), 'events');
  await pickOption(user, 'Target kind', 'Agent');
  await pickOption(user, 'Agent', 'assistant v1');
  await pickOption(user, 'Door', 'API');
  await pickOption(user, 'Runs as', 'svc-events');
}

const save = (user: User): Promise<void> =>
  user.click(screen.getByRole('button', { name: /^(Create route|Save changes)$/ }));

const sentTexts = (client: ReturnType<typeof renderDialog>): unknown =>
  (
    vi.mocked(client.createOrReplaceConversationRoute).mock.lastCall?.[0] as
      { reply_texts: unknown } | undefined
  )?.reply_texts;

describe('RouteFormDialog — reply texts', () => {
  it("offers the platform's replies on every door and a channel's on its own", async () => {
    const user = userEvent.setup({ delay: null });
    const { listConversationReplyCodes } = renderDialog();
    await openSelect(user, 'Add a platform reply');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      `${ERROR}error: Sorry, something went wrong.`,
      `${PAIRING}pairing_code: Your pairing code is {pairing_code}.`,
      `${MIN_LENGTH}field_min_length: Enter at least {min} characters`,
    ]);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('combobox', { name: /^Add a web/ })).not.toBeInTheDocument();

    await pickOption(user, 'Door', 'Channel');
    await pickOption(user, 'Channel', 'web');
    expect(await screen.findByRole('group', { name: 'Web replies' })).toBeInTheDocument();
    expect(vi.mocked(listConversationReplyCodes).mock.lastCall?.[0]).toBe('channel:web');
    await addReply(user, 'web', SESSION_ENDED);
    expect(within(group('Web replies')).getByRole('group', { name: SESSION_ENDED })).toBeVisible();
  });

  it('finds a reply by its code and by its built-in text, and offers a worded one no more', async () => {
    const user = userEvent.setup({ delay: null });
    renderDialog();
    await openSelect(user, 'Add a platform reply');
    const search = screen.getByRole('combobox', { name: 'Search platform replies' });
    await user.type(search, 'pairing_code');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await user.clear(search);
    await user.type(search, 'went wrong');
    await user.keyboard('{Enter}');
    expect(group(ERROR)).toHaveAccessibleDescription('Code: error.');

    await openSelect(user, 'Add a platform reply');
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('sends the texts typed per language, the built-in text as the placeholder', async () => {
    const user = userEvent.setup({ delay: null });
    const client = renderDialog();
    await fillApiRoute(user);
    const failed = await addReply(user, 'platform', ERROR);
    await addText(user, failed, 'en', 'Please try again.');
    expect(within(failed).getByRole('textbox', { name: 'Text' })).toHaveAttribute(
      'placeholder',
      'Sorry, something went wrong.',
    );
    await addText(user, failed, 'de', 'Bitte noch einmal.');
    const pairing = await addReply(user, 'platform', PAIRING);
    expect(pairing).toHaveAccessibleDescription(
      'Code: pairing_code. A text must carry {pairing_code}. A text may carry {expires_at}.',
    );
    await save(user);
    await waitFor(() => {
      expect(sentTexts(client)).toEqual({
        error: { en: 'Please try again.', de: 'Bitte noch einmal.' },
      });
    });
  });

  it("takes a counting reply's text per plural form of its language, other first", async () => {
    const user = userEvent.setup({ delay: null });
    const client = renderDialog();
    await fillApiRoute(user);
    const counting = await addReply(user, 'platform', MIN_LENGTH);
    await addLanguage(user, counting, 'pl');
    const names = within(counting)
      .getAllByRole('textbox')
      .map((box) => (box as HTMLInputElement).labels?.[0]?.textContent);
    expect(names).toEqual(['Language', 'Other', 'One', 'Few', 'Many']);
    const form = (name: string) => within(counting).getByRole('textbox', { name });
    expect(form('Other')).toHaveAttribute('placeholder', 'Enter at least {min} characters');
    expect(form('One')).toHaveAttribute('placeholder', 'Enter at least {min} character');

    await user.type(form('One'), 'Jeden');
    await save(user);
    expect(form('Other')).toHaveAccessibleDescription(/Enter the reply text/);
    expect(client.createOrReplaceConversationRoute).not.toHaveBeenCalled();

    await user.type(form('Other'), 'Inne');
    await user.type(form('Few'), 'x');
    await user.clear(form('Few'));
    await save(user);
    await waitFor(() => {
      expect(sentTexts(client)).toEqual({
        field_min_length: { pl: { one: 'Jeden', other: 'Inne' } },
      });
    });
  });

  it('opens a stored route on its own texts, a plain one of a counting reply among them', async () => {
    const user = userEvent.setup({ delay: null });
    const reply_texts = {
      error: { de: 'Bitte noch einmal.' },
      field_min_length: { de: 'Mindestens {min} Zeichen' },
    };
    const client = renderDialog({}, makeRoute({ reply_texts }));
    await screen.findByRole('group', { name: ERROR });
    expect(within(group(ERROR)).getByRole('textbox', { name: 'Text' })).toHaveValue(
      'Bitte noch einmal.',
    );
    expect(within(group(MIN_LENGTH)).getByRole('textbox', { name: 'Other' })).toHaveValue(
      'Mindestens {min} Zeichen',
    );
    expect(screen.queryByRole('group', { name: PAIRING })).not.toBeInTheDocument();
    await save(user);
    await waitFor(() => {
      expect(sentTexts(client)).toEqual(reply_texts);
    });
  });

  it('refuses a blank text under its input and sends nothing', async () => {
    const user = userEvent.setup({ delay: null });
    const client = renderDialog();
    await fillApiRoute(user);
    const failed = await addReply(user, 'platform', ERROR);
    await addText(user, failed, 'en', 'Please try again.');
    await addText(user, failed, 'de', ' ');
    await save(user);
    const [english, german] = within(failed).getAllByRole('textbox', { name: 'Text' });
    expect(german).toHaveAccessibleDescription('Enter the reply text (up to 2,000 characters).');
    expect(english).toHaveAccessibleDescription('');
    expect(client.createOrReplaceConversationRoute).not.toHaveBeenCalled();
  });

  it('keeps the texts of a reply the new door lacks, says so, and takes them out by hand', async () => {
    const user = userEvent.setup({ delay: null });
    const stored = makeRoute({
      door: 'channel:web',
      our_identity: 'relay',
      reply_texts: { error: { en: 'Again.' }, session_ended: { en: 'Over.' } },
    });
    let answer: (codes: ConversationReplyCodes) => void = () => undefined;
    const listConversationReplyCodes = vi.fn((door: string | undefined) =>
      door === 'channel:whatsapp'
        ? new Promise<ConversationReplyCodes>((resolve) => {
            answer = resolve;
          })
        : codesOf(door),
    );
    const client = renderDialog({ listConversationReplyCodes }, stored);
    await screen.findByRole('group', { name: SESSION_ENDED });

    await pickOption(user, 'Channel', 'whatsapp');
    expect(await screen.findByText('Loading the replies of the picked door…')).toBeVisible();
    expect(within(group(ERROR)).getByRole('textbox', { name: 'Text' })).toHaveValue('Again.');
    answer({ platform: PLATFORM, channel: [] });

    const foreign = await screen.findByRole('group', { name: 'Not on this door' });
    expect(foreign).toHaveAccessibleDescription(/The picked door has no such reply/);
    const text = within(foreign).getByRole('group', { name: 'session_ended' });
    expect(within(text).getByRole('textbox', { name: 'Text' })).toHaveValue('Over.');

    await pickOption(user, 'Channel', 'web');
    expect(await screen.findByRole('group', { name: SESSION_ENDED })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Not on this door' })).not.toBeInTheDocument();

    await pickOption(user, 'Channel', 'whatsapp');
    const again = await screen.findByRole('group', { name: 'Not on this door' });
    await user.click(within(again).getByRole('button', { name: 'Remove entry 1' }));
    expect(screen.queryByRole('group', { name: 'Not on this door' })).not.toBeInTheDocument();
    await save(user);
    await waitFor(() => {
      expect(sentTexts(client)).toEqual({ error: { en: 'Again.' } });
    });
  });

  it("shows a refused save under the reply the refusal's message names", async () => {
    const user = userEvent.setup({ delay: null });
    const refusal =
      'invalid conversation route: reply_texts.pairing_code.en: must carry {pairing_code}';
    renderDialog({
      createOrReplaceConversationRoute: vi
        .fn()
        .mockRejectedValue(new ApiError(refusal, 400, undefined, undefined, { error: refusal })),
    });
    await fillApiRoute(user);
    const pairing = await addReply(user, 'platform', PAIRING);
    await addText(user, pairing, 'en', 'Your code.');
    await save(user);
    await waitFor(() => {
      expect(pairing).toHaveAccessibleDescription(new RegExp('must carry {pairing_code}$'));
    });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(within(pairing).getByRole('textbox', { name: 'Text' })).toHaveValue('Your code.');
  });

  it('says it is loading, and a failed read keeps the texts and reads again', async () => {
    const user = userEvent.setup({ delay: null });
    const listConversationReplyCodes = vi
      .fn(codesOf)
      .mockRejectedValueOnce(new ApiError('no codes', 500));
    const reply_texts = { error: { en: 'Again.' } };
    renderDialog({ listConversationReplyCodes }, makeRoute({ reply_texts }));
    expect(screen.getByText('Loading the replies…')).toBeInTheDocument();

    const kept = await screen.findByRole('group', { name: "The route's texts" });
    expect(within(kept).getByRole('textbox', { name: 'Text' })).toHaveValue('Again.');
    expect(screen.getByRole('alert')).toHaveTextContent('no codes');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('group', { name: ERROR })).toBeInTheDocument();
  });

  it('tells a session that may not read the list so, and saves the texts as they are', async () => {
    const user = userEvent.setup({ delay: null });
    const reply_texts = { error: { en: 'Again.' } };
    const client = renderDialog(
      { listConversationReplyCodes: vi.fn().mockRejectedValue(new ApiError('forbidden', 403)) },
      makeRoute({ reply_texts }),
    );
    expect(await screen.findByText(/may not read the list of replies/)).toBeVisible();
    await save(user);
    await waitFor(() => {
      expect(sentTexts(client)).toEqual(reply_texts);
    });
  });
});
