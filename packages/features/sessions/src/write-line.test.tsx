/**
 * The page's line of a refused write, as the tab tells it: an open, an act on a session, a message or a publish refused once what sent
 * it is gone is said under the header of the screen the person is on, until the next act; a refusal
 * still shown where it was sent stays there.
 */
import { ApiError, type schemas } from '@tai42/api-client';
import { heldWrite } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { scriptedInbox } from './detail/cards/test-utils';
import { sessionFrame } from './detail/fold/test-utils';
import { connectionListing, kindListing, makeDetail } from './detail/reads/test-utils';
import { openConnection } from './detail/stream/test-utils';
import {
  agentListing,
  agentVersion,
  makeSession,
  publishReads,
  renderWithProviders,
  sessionsProjection,
  type SessionsSearch,
  SessionsTabHost,
} from './test-utils';

const TURN = sessionFrame('turn.started', { input_id: 'in-1' }, { turn: 1 });
const AWAY = new ApiError('the store is away', 503);
const user = userEvent.setup({ delay: null });

function renderPage(
  initial: SessionsSearch,
  write: Record<string, unknown>,
  state: schemas.Session['state'] = 'idle',
) {
  const { rerender } = renderWithProviders(<SessionsTabHost search={initial} />, {
    client: {
      getSession: vi.fn((id: string) => Promise.resolve(makeDetail({ id, state }))),
      streamSessionEvents: vi.fn(() => Promise.resolve(openConnection(TURN))),
      listAgentKinds: vi.fn(() => Promise.resolve(kindListing())),
      listConnections: vi.fn(() => Promise.resolve(connectionListing())),
      listAgentVersions: vi.fn(() =>
        Promise.resolve([agentVersion(3), agentVersion(4, { active: true })]),
      ),
      getAgentVersion: vi.fn(() => Promise.resolve(agentVersion(4, { active: true }))),
      listAgents: vi.fn(() => Promise.resolve(agentListing({ name: 'writer' }))),
      listSessionDir: vi.fn(() => Promise.resolve({ entries: [] })),
      listSessions: vi.fn(() => Promise.resolve({ items: [makeSession()], total: 1 })),
      ...publishReads,
      ...scriptedInbox().client,
      ...write,
    },
    projection: { ...sessionsProjection('GET', 'POST'), admin: true },
  });
  return {
    go: (search: SessionsSearch) => {
      rerender(<SessionsTabHost search={search} />);
    },
  };
}

async function press(name: string): Promise<void> {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  await user.click(button);
}

async function confirm(name: string): Promise<void> {
  const dialog = within(await screen.findByRole('dialog'));
  await user.click(dialog.getByRole('button', { name }));
}

interface Act {
  readonly act: string;
  readonly method: string;
  readonly state?: schemas.Session['state'];
  readonly start: () => Promise<void>;
  readonly said: string;
}

const ACTS: readonly Act[] = [
  {
    act: 'stop',
    method: 'stopSession',
    state: 'running',
    start: () => press('Stop'),
    said: 'Could not stop session ses-1: the store is away',
  },
  {
    act: 'close',
    method: 'closeSession',
    start: async () => {
      await press('Close…');
      await confirm('Close session');
    },
    said: 'Could not close session ses-1: the store is away',
  },
  {
    act: 'fork',
    method: 'forkSession',
    start: async () => {
      await press('Fork…');
      await confirm('Fork');
    },
    said: 'Could not fork session ses-1: the store is away',
  },
  {
    act: 'move',
    method: 'moveSessionAgentVersion',
    start: async () => {
      await press('Move to version…');
      await confirm('Move');
    },
    said: 'Could not move session ses-1 to version 4: the store is away',
  },
  {
    act: 'rewind',
    method: 'rewindSession',
    start: async () => {
      await press('Rewind to here');
      await confirm('Rewind');
    },
    said: 'Could not rewind session ses-1 to turn 1: the store is away',
  },
  {
    act: 'message',
    method: 'sendSessionInput',
    start: async () => {
      await user.type(await screen.findByRole('textbox', { name: 'Message' }), 'hi{Enter}');
    },
    said: 'Could not send the message to session ses-1: the store is away',
  },
  {
    act: 'publish',
    method: 'publishVersion',
    start: async () => {
      await press('Publish…');
      const dialog = within(await screen.findByRole('dialog'));
      await user.type(await dialog.findByRole('textbox', { name: 'Path' }), 'notes');
      await user.type(dialog.getByRole('textbox', { name: 'Name' }), 'status');
      await confirm('Publish');
    },
    said: 'Could not publish status: the store is away',
  },
];

/** Start `act` on session ses-1 and wait until its write is sent. */
async function startOn({ method, state, start }: Act) {
  const held = heldWrite();
  const page = renderPage({ session: 'ses-1' }, { [method]: held.write }, state);
  await start();
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledOnce();
  });
  return { ...held, ...page };
}

describe("the page's line and the tab's writes", () => {
  it('says a refused open on the page of the session opened since, under its header', async () => {
    const held = heldWrite();
    const { go } = renderPage({ open: 'writer' }, { openSession: held.write });
    const dialog = within(await screen.findByRole('dialog'));
    await dialog.findByRole('combobox', { name: 'Version' });
    await user.click(dialog.getByRole('button', { name: 'Open' }));
    await waitFor(() => {
      expect(held.write).toHaveBeenCalledOnce();
    });
    go({ session: 'ses-1' });
    await screen.findByRole('link', { name: 'Back to sessions' });
    await held.refuse(AWAY);
    const line = 'Could not open a session with writer: the store is away';
    expect(await screen.findAllByText(line)).toHaveLength(1);
  });

  it.each(ACTS)('says a refused $act on the list the person left to', async (act) => {
    const { refuse, go } = await startOn(act);
    go({});
    await refuse(AWAY);
    expect(await screen.findAllByText(act.said)).toHaveLength(1);
  });

  it.each(ACTS)(
    'says a refused $act on the page of another session, until its next act',
    async (act) => {
      const { refuse, write, go } = await startOn(act);
      go({ session: 'ses-2' });
      await refuse(AWAY);
      expect(await screen.findAllByText(act.said)).toHaveLength(1);
      await act.start();
      await waitFor(() => {
        expect(write).toHaveBeenCalledTimes(2);
      });
      expect(screen.queryByText(act.said)).toBeNull();
    },
  );

  it.each(ACTS)('leaves a refused $act where it was made while the session stands', async (act) => {
    const { refuse } = await startOn(act);
    await refuse(AWAY);
    expect(await screen.findAllByText(/the store is away/)).toHaveLength(1);
    expect(screen.queryByText(act.said)).toBeNull();
  });
});
