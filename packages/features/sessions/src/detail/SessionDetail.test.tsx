/**
 * A session's screen whole: what it opens on, each state through all its parts, the acts and what
 * follows them, the keyboard's order and the focus.
 */
import {
  ApiConflictError,
  ApiError,
  type MeProjection,
  type ParsedSessionEvent,
  type schemas,
} from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { SessionsPage } from '../SessionsPage';
import { agentVersion, makeSession, renderWithProviders, sessionsProjection } from '../test-utils';
import { type Inbox, question, scriptedInbox, settle } from './cards/test-utils';
import { sessionFrame } from './fold/test-utils';
import { connectionListing, kindListing, makeDetail, sandboxInfo } from './reads/test-utils';
import { droppedConnection, openConnection, withId } from './stream/test-utils';

const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('@tai42/studio-sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tai42/studio-sdk')>()),
  downloadBlob,
}));

type Reads =
  | 'getSession'
  | 'streamSessionEvents'
  | 'listAgentKinds'
  | 'listConnections'
  | 'getSandbox'
  | 'listAgentVersions'
  | 'listSessionDir'
  | 'getSessionFile'
  | 'putSessionFile'
  | 'listSessions'
  | 'getMyLimits'
  | 'closeSession'
  | 'rewindSession';

let api: Record<Reads, Mock>;
let inbox: Inbox;

beforeEach(() => {
  // No wait before a connection is made again.
  vi.spyOn(Math, 'random').mockReturnValue(0);
  downloadBlob.mockReset();
  inbox = scriptedInbox();
  api = {
    getSession: vi.fn(() => Promise.resolve(makeDetail())),
    streamSessionEvents: vi.fn(() => Promise.resolve(openConnection())),
    listAgentKinds: vi.fn(() => Promise.resolve(kindListing())),
    listConnections: vi.fn(() => Promise.resolve(connectionListing())),
    getSandbox: vi.fn(() => Promise.resolve(sandboxInfo())),
    listAgentVersions: vi.fn(() =>
      Promise.resolve([agentVersion(3), agentVersion(4, { active: true })]),
    ),
    listSessionDir: vi.fn(() => Promise.resolve({ entries: [] })),
    getSessionFile: vi.fn(() => Promise.resolve(new Blob(['a']))),
    putSessionFile: vi.fn(() => new Promise(() => undefined)),
    listSessions: vi.fn(() => Promise.resolve({ items: [makeSession()], total: 1 })),
    getMyLimits: vi.fn(() => new Promise(() => undefined)),
    closeSession: vi.fn(() => Promise.resolve(makeSession({ state: 'closing' }))),
    rewindSession: vi.fn(() => Promise.resolve(makeSession())),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Opened {
  readonly session?: Partial<schemas.Session>;
  readonly events?: readonly ParsedSessionEvent[];
  readonly projection?: MeProjection;
}

async function open({
  session,
  events = [],
  projection = { ...sessionsProjection(), admin: true },
}: Opened = {}) {
  if (session !== undefined) api.getSession.mockResolvedValue(makeDetail(session));
  api.streamSessionEvents.mockImplementation(() => Promise.resolve(openConnection(...events)));
  const view = renderWithProviders(<SessionsPage search={{ session: 'ses-1' }} />, {
    client: { ...api, listAgents: () => new Promise(() => undefined), ...inbox.client },
    projection,
  });
  // The reads land here; the frames show at a later paint, which a test of them waits for.
  await settle();
  await settle(() => undefined);
  await waitFor(() => {
    expect(view.container.querySelector('.tai-page-title')).toBeInTheDocument();
  });
  return { ...view, user: userEvent.setup() };
}

const asked = (id: string): ParsedSessionEvent =>
  sessionFrame(
    'ask',
    {
      ask_id: id,
      question: `Question ${id}`,
      answer_format: 'text',
      expiry_at: '2026-12-01T10:00:00Z',
    },
    { turn: 1 },
  );
const TURN = sessionFrame('turn.started', { input_id: 'in-1' }, { turn: 1 });
const CLOSE_REFUSED = sessionFrame('error', {
  code: 'close_refused',
  message: 'a turn is running',
});

const title = () => screen.getByRole('heading', { level: 1 });
const message = () => screen.queryByRole('textbox', { name: 'Message' });
const region = (element: HTMLElement | null): HTMLElement => {
  if (element === null) throw new Error('not on screen');
  return element;
};
const headerActs = (container: HTMLElement): (string | null)[] =>
  within(region(container.querySelector('.tai-page-header')))
    .queryAllByRole('button')
    .map((button) => button.textContent);
/** The session's own line, the one status outside the cards and the panels. */
const stateLine = (container: HTMLElement) =>
  region(container.querySelector('p[role="status"]')).textContent;

describe('the opening', () => {
  it('names the agent and its version under the section, the way back above', async () => {
    await open();
    expect(title()).toHaveTextContent('writer v3');
    expect(screen.getByText('Capabilities')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to sessions' })).toHaveAttribute(
      'href',
      '/sessions',
    );
  });

  it('keeps the filters of the address on the way back', () => {
    renderWithProviders(
      <SessionsPage search={{ session: 'ses-1', state: 'idle', agent: 'writer' }} />,
      { client: { ...api, ...inbox.client } },
    );
    expect(screen.getByRole('link', { name: 'Back to sessions' })).toHaveAttribute(
      'href',
      '/sessions?state=idle&agent=writer',
    );
  });

  it('opens the record and the stream at once, and holds skeletons until the record lands', async () => {
    api.getSession.mockReturnValue(new Promise(() => undefined));
    const { container } = await open();
    expect(title()).toHaveTextContent('Session');
    expect(container.querySelectorAll('.tai-skeleton')).toHaveLength(3);
    expect(api.streamSessionEvents).toHaveBeenCalledTimes(1);
    expect(headerActs(container)).toEqual([]);
    expect(message()).toBeNull();
  });

  it("shows the server's text of a 404 with no Retry, and the way back", async () => {
    const gone = new ApiError('no session ses-1', 404);
    api.getSession.mockRejectedValue(gone);
    await open();
    expect(await screen.findByText('no session ses-1')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to sessions' })).toBeVisible();
    expect(screen.queryByText('Session timeline')).toBeNull();
    expect(inbox.list).not.toHaveBeenCalled();
  });

  it('shows the refusal of the stream in the place of the record it held', async () => {
    api.streamSessionEvents.mockRejectedValue(new ApiError('no session ses-1', 404));
    renderWithProviders(<SessionsPage search={{ session: 'ses-1' }} />, {
      client: { ...api, ...inbox.client },
    });
    expect(await screen.findByText('no session ses-1')).toBeVisible();
    expect(message()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('leaves the record it showed once the server has the session no more', async () => {
    await open();
    expect(message()).toBeVisible();
    api.getSession.mockRejectedValue(new ApiError('no session ses-1', 404));
    refocusWindow();
    expect(await screen.findByText('no session ses-1')).toBeVisible();
    expect(message()).toBeNull();
    expect(title()).toHaveTextContent('Session');
  });

  it.each([
    ['the composer', () => screen.getByRole('textbox', { name: 'Message' })],
    ['a panel', () => screen.getByRole('button', { name: 'Refresh' })],
  ])(
    "keeps the focus on the page when the session's record turns into a 404, from %s",
    async (_, held) => {
      const { container } = await open();
      held().focus();
      expect(held()).toHaveFocus();
      api.getSession.mockRejectedValue(new ApiError('no session ses-1', 404));
      refocusWindow();
      expect(await screen.findByText('no session ses-1')).toBeVisible();
      await waitFor(() => {
        expect(document.body).not.toHaveFocus();
      });
      expect(container).toContainElement(document.activeElement as HTMLElement);
    },
  );

  it('offers Retry for any other failure, the focus kept near', async () => {
    api.getSession.mockRejectedValueOnce(new ApiError('sessions are away', 503));
    const { user } = await open();
    expect(await screen.findByText('sessions are away')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(title()).toHaveTextContent('writer v3');
    });
    await settle();
    expect(document.body).not.toHaveFocus();
  });

  it.each([
    ['getSession', 'the record'],
    ['listAgentKinds', 'the kinds'],
    ['listConnections', 'the connections'],
    ['getSandbox', 'the sandbox'],
    ['listAgentVersions', 'the versions'],
  ] as const)('says a failed re-read of %s on one line, the screen kept', async (read, what) => {
    await open();
    api[read].mockRejectedValue(new ApiError(`${what} are away`, 503));
    refocusWindow();
    expect(await screen.findByText(`Could not refresh session: ${what} are away`)).toBeVisible();
    expect(message()).toBeVisible();
  });

  it('says a refused Refresh of the files on the same line, the screen kept', async () => {
    const { user } = await open();
    api.listSessionDir.mockRejectedValue(new ApiError('the files are away', 503));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('Could not refresh session: the files are away')).toBeVisible();
    expect(message()).toBeVisible();
  });

  it("leaves the versions' failed re-read to the open Move dialog", async () => {
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: 'Move to version…' }));
    api.listAgentVersions.mockRejectedValue(new ApiError('versions are away', 503));
    refocusWindow();
    expect(
      await within(screen.getByRole('dialog')).findByText(
        'Could not refresh versions: versions are away',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Could not refresh session/)).toBeNull();
    await user.keyboard('{Escape}');
    expect(await screen.findByText('Could not refresh session: versions are away')).toBeVisible();
  });
});

describe('each state', () => {
  const REST = ['Fork…', 'Move to version…', 'Close…'];
  const WAITS =
    'The agent asked a question. Answer it on its card; a message you send now runs as the next turn.';
  it.each([
    [
      'opening',
      'running',
      'The session is being prepared.',
      ['Fork…', 'Close…'],
      'The workspace is being prepared.',
    ],
    ['idle', 'running', '', REST, 'This folder is empty.'],
    ['idle', 'creating', 'The sandbox is starting.', REST, 'The sandbox is starting…'],
    [
      'idle',
      'asleep',
      'The sandbox is asleep. Your next message wakes it.',
      REST,
      'The workspace is asleep. Listing it wakes the sandbox.',
    ],
    [
      'idle',
      'none',
      'The sandbox is off. Your next message starts it.',
      REST,
      'The sandbox is off. Listing the workspace starts it.',
    ],
    [
      'running',
      'running',
      'The agent is working. A message you send now runs as the next turn.',
      ['Stop', ...REST],
      'This folder is empty.',
    ],
    ['waiting', 'running', WAITS, ['Stop', ...REST], 'This folder is empty.'],
    [
      'failed',
      'none',
      'The session failed: no engine. Your next message retries.',
      REST,
      'The sandbox is off. Listing the workspace starts it.',
    ],
    [
      'expired',
      'asleep',
      /^Expired .* It still counts toward your open sessions\.$/,
      ['Fork…', 'Close…'],
      'The workspace is asleep. Listing it wakes the sandbox.',
    ],
    ['closing', 'running', 'Closing…', [], 'The workspace was removed with the close.'],
    [
      'closed',
      'none',
      /^Closed by alice on .* with force$/,
      [],
      'The workspace was removed with the close.',
    ],
  ] as const)('%s (%s) through the whole screen', async (state, compute, line, acts, files) => {
    const events = {
      failed: [sessionFrame('session.failed', { code: 'start_failed', message: 'no engine' })],
      closed: [sessionFrame('session.closed', { by: 'alice', forced: true })],
    };
    const { container } = await open({
      session: { state, compute, closed_at: state === 'closed' ? '2026-12-03T09:00:00Z' : null },
      events: state === 'failed' || state === 'closed' ? events[state] : [],
    });
    await waitFor(() => {
      expect(stateLine(container)).toMatch(
        typeof line === 'string' ? new RegExp(`^${line.replace(/[.?]/g, '\\$&')}$`) : line,
      );
    });
    expect(headerActs(container)).toEqual(acts);
    expect(await screen.findByText(files)).toBeVisible();
    const gone = state === 'expired' || state === 'closing' || state === 'closed';
    expect(message() === null).toBe(gone);
    if (gone) return;
    expect(message()).toHaveAttribute(
      'placeholder',
      state === 'failed' ? 'Send a message to retry' : 'Message the agent',
    );
    expect(region(message())).toHaveProperty('disabled', state === 'opening');
  });

  it("says an expired session's words in its record too", async () => {
    const { container } = await open({ session: { state: 'expired', compute: 'asleep' } });
    const line = region(container.querySelector('p[role="status"]')).textContent;
    expect(
      within(region(container.querySelector('dl'))).getByText(line, { exact: false }),
    ).toBeVisible();
  });

  it('says why it expired in the timeline, by the length the record gives', async () => {
    await open({
      session: { opened_at: '2026-12-01T09:00:00Z' },
      events: [
        sessionFrame('session.expired', { expires_at: '2026-12-03T09:00:00Z', cause: 'lifetime' }),
      ],
    });
    expect(
      await screen.findByText(/the session reached its longest session of 2 days/),
    ).toBeVisible();
  });

  it.each([
    ['asleep', 'Waking the sandbox for the upload…'],
    ['none', 'Starting the sandbox for the upload…'],
  ] as const)('says what an upload does to a sandbox that is down (%s)', async (compute, line) => {
    const { container, user } = await open({ session: { compute } });
    const inputs = [...container.querySelectorAll<HTMLInputElement>('input[type="file"]')];
    const files = inputs.find((input) =>
      input.closest('.tai-card')?.textContent.includes('Workspace'),
    );
    await user.upload(region(files ?? null), new File(['a'], 'a.md'));
    await waitFor(() => {
      expect(stateLine(container)).toBe(line);
    });
  });
});

describe("the writes the caller's grant reaches", () => {
  const INPUT = { path: '/api/sessions/{session_id}/input', methods: ['POST'] };
  const MEDIA = { path: '/api/media', methods: ['POST'] };
  const FILES = '/api/sessions/{session_id}/files/{path:path}';
  const reaching = (...routes: MeProjection['routes']): MeProjection => ({
    ...sessionsProjection('GET'),
    routes: [
      { path: '/api/sessions', methods: ['GET'] },
      { path: FILES, methods: ['GET'] },
      ...routes,
    ],
  });
  const UPLOADS = ['Upload files…', 'Upload folder…', 'Upload skills…'];
  const offered = () =>
    ['Attach', 'Send', ...UPLOADS].filter(
      (name) => screen.queryByRole('button', { name }) !== null,
    );

  it.each([
    ['none', reaching(), false, []],
    ['the message', reaching(INPUT), true, ['Send']],
    ['the message and its attachments', reaching(INPUT, MEDIA), true, ['Attach', 'Send']],
    ['an attachment alone', reaching(MEDIA), false, []],
    ['the files', reaching({ path: FILES, methods: ['GET', 'PUT'] }), false, UPLOADS],
  ])('are offered alone: %s', async (_, projection, composes, names) => {
    await open({ projection });
    await screen.findByText('This folder is empty.');
    expect(message() !== null).toBe(composes);
    expect(offered()).toEqual(names);
    expect(screen.queryByText(/^Upload skills takes/) !== null).toBe(names === UPLOADS);
  });

  it('leave the files to read to a person who may write nothing', async () => {
    api.listSessionDir.mockResolvedValue({
      entries: [{ name: 'a.md', kind: 'file', bytes: 1, modified_at: '2026-12-02T10:00:00Z' }],
    });
    const { user } = await open({ projection: reaching() });
    await user.click(await screen.findByRole('button', { name: 'Download' }));
    await waitFor(() => {
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'a.md');
    });
    expect(screen.getByRole('button', { name: 'Refresh' })).not.toHaveAttribute('aria-disabled');
  });
});

describe('the layout', () => {
  const columns = (container: HTMLElement): (string | undefined)[] =>
    [...container.querySelectorAll<HTMLElement>('div')]
      .map((element) => element.style.gridTemplateColumns)
      .filter((template) => template !== '');

  it('stands the rail beside the conversation', async () => {
    const { container } = await open();
    expect(columns(container)).toContain('minmax(0, 1fr) 360px');
  });

  it('follows the conversation with the rail on a narrow screen', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('1023') || query.includes('1279'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { container } = await open();
    expect(columns(container)).not.toContain('minmax(0, 1fr) 360px');
    expect(columns(container)).toContain('minmax(0, 1fr)');
    const composer = region(message());
    const record = screen.getByRole('heading', { name: 'Session' });
    expect(composer.compareDocumentPosition(record)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('is walked by the keyboard from the way back to the files', async () => {
    inbox.hold(question('a'));
    const { user } = await open({
      events: [TURN, asked('a'), CLOSE_REFUSED],
    });
    await screen.findByTestId('interaction-card');
    const walked: string[] = [];
    screen.getByRole('link', { name: 'Back to sessions' }).focus();
    while (document.activeElement !== document.body) {
      const { activeElement } = document;
      const name = activeElement?.getAttribute('aria-label') ?? activeElement?.textContent ?? '';
      walked.push(name === '' ? (activeElement?.tagName ?? '') : name);
      await user.tab();
    }
    expect(walked).toEqual([
      'Back to sessions',
      'Fork…',
      'Move to version…',
      'Close…',
      'Fork from here',
      'Rewind to here',
      'Close with force',
      'TEXTAREA',
      'Message',
      'Attach',
      expect.stringMatching(/^Copy/),
      'writer',
      'Sign in',
      '/workspace',
      'Upload files…',
      'Upload folder…',
      'Upload skills…',
      'Refresh',
    ]);
  });
});

describe('the acts', () => {
  it('a close accepted has the record read at once, and the composer leaves', async () => {
    const { user, container } = await open();
    await user.click(screen.getByRole('button', { name: 'Close…' }));
    api.getSession.mockResolvedValue(makeDetail({ state: 'closing' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Close session' }),
    );
    await waitFor(() => {
      expect(message()).toBeNull();
    });
    expect(stateLine(container)).toBe('Closing…');
  });

  it('a rewind from a divider is pending until its row', async () => {
    const { user, container } = await open({ events: [TURN] });
    await user.click(await screen.findByRole('button', { name: 'Rewind to here' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rewind' }));
    await waitFor(() => {
      expect(stateLine(container)).toBe('Rewinding to before turn 1…');
    });
    expect(screen.getByRole('button', { name: 'Rewind to here' })).toBeDisabled();
  });

  it("a row's refusal leaves with the rows when the history is read again", async () => {
    const drop = deferred<never>();
    async function* first() {
      yield withId('1', TURN);
      yield withId('2', CLOSE_REFUSED);
      await drop.promise;
    }
    api.closeSession.mockRejectedValue(new ApiConflictError('the session is held', {}, undefined));
    api.streamSessionEvents
      .mockResolvedValueOnce(first())
      .mockRejectedValueOnce(new ApiError('the cursor is gone', 409))
      // The row that tells of the reading puts this one where the refused one stood.
      .mockResolvedValue(openConnection(CLOSE_REFUSED));
    const user = userEvent.setup();
    renderWithProviders(<SessionsPage search={{ session: 'ses-1' }} />, {
      client: { ...api, ...inbox.client },
      projection: { ...sessionsProjection(), admin: true },
    });
    await user.click(await screen.findByRole('button', { name: 'Close with force' }));
    expect(await screen.findByText('the session is held')).toBeVisible();
    drop.reject(new Error('the network went'));
    expect(await screen.findByText('The history was replayed from the start.')).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Close with force' })).not.toHaveAttribute(
      'aria-disabled',
    );
    expect(screen.queryByText('the session is held')).toBeNull();
  });
});

describe("a work's result", () => {
  const FINISHED = [
    sessionFrame('background.started', { work_id: 'w-1', label: 'index' }, { turn: 1 }),
    sessionFrame(
      'background.finished',
      { work_id: 'w-1', ok: true, result: 'done', result_path: '.results/w-1.txt' },
      { turn: 1, work: 'w-1' },
    ),
  ];

  it('is saved from its row, a refusal under it', async () => {
    const { user } = await open({ events: FINISHED });
    const link = await screen.findByRole('button', { name: '.results/w-1.txt' });
    api.getSessionFile.mockRejectedValueOnce(new ApiError('the file is gone', 404));
    await user.click(link);
    expect(await screen.findByText('the file is gone')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '.results/w-1.txt' }));
    await waitFor(() => {
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'w-1.txt');
    });
    expect(screen.queryByText('the file is gone')).toBeNull();
  });

  it('is plain text once the workspace went with the close', async () => {
    await open({ session: { state: 'closing' }, events: FINISHED });
    expect(await screen.findByText('.results/w-1.txt')).toBeVisible();
    expect(screen.queryByRole('button', { name: '.results/w-1.txt' })).toBeNull();
  });
});

describe('the questions', () => {
  it("a channel's link opens on the pending card, which takes the focus", async () => {
    inbox.hold(question('a'));
    await open({ session: { state: 'waiting' }, events: [TURN, asked('a')] });
    const card = await screen.findByTestId('interaction-card');
    await waitFor(() => {
      expect(within(card).getByRole('textbox')).toHaveFocus();
    });
    expect(screen.getByText('Pending — answer it on the card below')).toBeVisible();
  });

  it('a question whose frame is not here yet waits for its card', async () => {
    await open({ events: [asked('a')] });
    expect(await screen.findByText('Pending — loading its card…')).toBeVisible();
  });

  it('a half-typed answer stands through a history read again', async () => {
    inbox.hold(question('a'));
    const drop = deferred<never>();
    async function* first() {
      yield withId('1', asked('a'));
      await drop.promise;
    }
    api.streamSessionEvents
      .mockResolvedValueOnce(first())
      .mockResolvedValueOnce(droppedConnection(new ApiError('the cursor is gone', 409)))
      .mockResolvedValue(openConnection(asked('a')));
    renderWithProviders(<SessionsPage search={{ session: 'ses-1' }} />, {
      client: { ...api, ...inbox.client },
      projection: { ...sessionsProjection(), admin: true },
    });
    const answer = await within(await screen.findByTestId('interaction-card')).findByRole(
      'textbox',
    );
    await userEvent.setup().type(answer, 'half');
    drop.reject(new Error('the network went'));
    await waitFor(() => {
      expect(api.streamSessionEvents.mock.calls.length).toBeGreaterThan(1);
    });
    await settle();
    expect(answer).toBeInTheDocument();
    expect(answer).toHaveValue('half');
    expect(answer).toHaveFocus();
  });
});

describe('the reads', () => {
  /** The session's reads beside its record, each made so many times. */
  const othersMade = () => [
    api.listAgentKinds.mock.calls.length,
    api.listConnections.mock.calls.length,
    api.getSandbox.mock.calls.length,
    api.listAgentVersions.mock.calls.length,
  ];
  const EVENTS = [
    TURN,
    asked('a'),
    asked('b'),
    sessionFrame('session.asleep', {}),
    sessionFrame('session.woke', {}),
    sessionFrame('message.final', { text: 'done' }, { turn: 1 }),
  ];

  it('beside the record are one of each per open and per focus regained, none by an event', async () => {
    await open({ events: EVENTS });
    await waitFor(() => {
      expect(api.getSession.mock.calls.length).toBeGreaterThan(1);
    });
    expect(othersMade()).toEqual([1, 1, 1, 1]);
    refocusWindow();
    await settle();
    expect(othersMade()).toEqual([2, 2, 2, 2]);
    expect(api.streamSessionEvents).toHaveBeenCalledTimes(1);
  });

  it('of the questions are one connection and its two reads per open, however many cards', async () => {
    inbox.hold(question('a'), question('b'));
    await open({ events: EVENTS });
    await waitFor(() => {
      expect(screen.getAllByRole('textbox')).toHaveLength(3);
    });
    expect(inbox.stream).toHaveBeenCalledTimes(1);
    expect(inbox.list).toHaveBeenCalledTimes(2);
    refocusWindow();
    await settle();
    expect(inbox.stream).toHaveBeenCalledTimes(1);
    expect(inbox.list).toHaveBeenCalledTimes(3);
    await inbox.drop();
    await settle();
    expect(inbox.stream).toHaveBeenCalledTimes(2);
    expect(inbox.list).toHaveBeenCalledTimes(4);
  });
});

describe('the focus between the list and a session', () => {
  it("lands on the session's title, and on the list's on the way back; an address moves none", async () => {
    const { rerender } = await open();
    expect(document.body).toHaveFocus();
    rerender(<SessionsPage search={{}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sessions' })).toHaveFocus();
    rerender(<SessionsPage search={{ session: 'ses-1' }} />);
    expect(title()).toHaveFocus();
    await waitFor(() => {
      expect(title()).toHaveTextContent('writer v3');
    });
    expect(title()).toHaveFocus();
    rerender(<SessionsPage search={{ session: 'ses-9' }} />);
    expect(title()).toHaveFocus();
    expect(api.getSession).toHaveBeenLastCalledWith('ses-9', expect.any(AbortSignal));
  });
});
