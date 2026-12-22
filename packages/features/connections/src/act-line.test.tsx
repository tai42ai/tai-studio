/**
 * How the line a finished act leaves is shown: a sign-in that ended without a connection as
 * its notice, an act the server refused as that write's failure naming what failed, a
 * connector refusal as the connectors' note, and an install the marketplace refused as the
 * marketplace's note; a finished connect and a change that needs consent in their
 * connector's words.
 */
import { ApiError, type FailedReplyRoll } from '@tai42/api-client';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type ActLine, ActLineNotice } from './act-line';
import { connectionNamesOf } from './connection-names';
import { connection, makeClient, renderWithProviders } from './test-utils';

/** One listed connection, of the connector the kind `acme-agent` signs in through. */
const names = connectionNamesOf({
  connectors: { status: 'loading' },
  connections: { status: 'ready', data: [connection()], rereading: false },
  signInKinds: {
    status: 'ready',
    data: new Map([['acme_files', ['acme-agent']]]),
    rereading: false,
  },
});

const failedOnList: ActLine = {
  kind: 'not-connected',
  notice: { kind: 'failed', message: 'denied' },
  connector: null,
};
const REFUSED = new Error('share refused');
const writeFailedOnList: ActLine = {
  kind: 'write-failed',
  scope: 'share',
  about: 'share Acme Files',
  error: REFUSED,
};
/** A refused write's reply carrying a recycle roll, whose heading names the write. */
const stoppedRoll: FailedReplyRoll = {
  summary: null,
  recycle: {
    recycle: [],
    skipped: [],
    fresh: [],
    recycle_stopped: { kind: 'serve', name: 'serve-a', detail: 'timed out' },
  },
};

describe('the line of a sign-in that ended without a connection', () => {
  it('shows its notice with a Dismiss that ends it', () => {
    const onDismiss = vi.fn();
    render(<ActLineNotice names={names} line={failedOnList} onDismiss={onDismiss} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent('Sign-in failed');
    expect(notice).toHaveTextContent('denied');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notice' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('the line of a share act the server refused', () => {
  it.each(['share', 'unshare'] as const)(
    "shows the %s's failure named by that write, with no Dismiss",
    (scope) => {
      renderWithProviders(
        <ActLineNotice
          names={names}
          line={{ ...writeFailedOnList, scope, about: `${scope} Acme Files` }}
          onDismiss={vi.fn()}
        />,
        {
          client: makeClient({
            failedReplyRoll: (error: unknown) => (error === REFUSED ? stoppedRoll : null),
          }),
        },
      );
      expect(screen.getByText(/share refused/)).toBeInTheDocument();
      expect(screen.getByRole('region', { name: `Worker recycle — ${scope}` })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Dismiss notice' })).not.toBeInTheDocument();
    },
  );
});

describe('the line of an act refused on a view other than its own', () => {
  it('names the act and its subject before the server text', () => {
    renderWithProviders(
      <ActLineNotice
        names={names}
        line={{ ...writeFailedOnList, scope: 'disconnect', about: 'disconnect Acme Mail' }}
        onDismiss={vi.fn()}
      />,
      { client: makeClient({}) },
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not disconnect Acme Mail: share refused',
    );
  });
});

describe('the line of a connections act refused because the deployment lacks what it needs', () => {
  it.each([
    [
      'the connectors store is off',
      new ApiError('the connectors store is not configured', 501, 'connectors-not-configured'),
      'Connections is not configured',
    ],
    [
      'the connector has no client',
      new ApiError('set the client id', 501, 'connector-client-credentials-required'),
      'This connector has no client to sign in with',
    ],
  ])("shows the connectors' note where %s", (_case, error, title) => {
    renderWithProviders(
      <ActLineNotice names={names} line={{ ...writeFailedOnList, error }} onDismiss={vi.fn()} />,
      { client: makeClient({}) },
    );
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('the line of an install the marketplace refused as not configured', () => {
  it("shows the marketplace's note, not the connectors'", () => {
    const error = new ApiError(
      'the marketplace install store is not configured',
      501,
      'marketplace-not-configured',
    );
    renderWithProviders(
      <ActLineNotice
        names={names}
        line={{ kind: 'write-failed', scope: 'install', about: 'install Acme Mail', error }}
        onDismiss={vi.fn()}
      />,
      { client: makeClient({}) },
    );
    expect(screen.getByText('Marketplace installs is not configured')).toBeInTheDocument();
    expect(screen.queryByText('Connections is not configured')).not.toBeInTheDocument();
  });
});

describe('the line of a finished connect', () => {
  const answer = { connectionId: 'conn-1', askHeld: null, askClosed: null, ask: null };

  it('is headed and opened by the sign-in words of a sign-in connector', () => {
    render(
      <ActLineNotice
        names={names}
        line={{ kind: 'connected', answer: { ...answer, ask: 'ask-9' }, connectorId: null }}
        onDismiss={vi.fn()}
      />,
    );
    const notice = screen.getByRole('status');
    expect(within(notice).getByText('Signed in')).toBeInTheDocument();
    expect(within(notice).getByText('Signed in. Your session continues.')).toBeInTheDocument();
  });

  it('is headed and opened by the generic words of any other', () => {
    render(
      <ActLineNotice
        names={names}
        line={{
          kind: 'connected',
          answer: { ...answer, connectionId: 'mail-1' },
          connectorId: 'acme_mail',
        }}
        onDismiss={vi.fn()}
      />,
    );
    const notice = screen.getByRole('status');
    expect(within(notice).getByText('Connected')).toBeInTheDocument();
    expect(within(notice).getByText('Connected.')).toBeInTheDocument();
  });
});

describe('the line of a change that needs consent and got no sign-in link', () => {
  it.each([
    ['conn-1', 'Sign in again to grant it.'],
    ['mail-1', 'Reconnect this connection to grant it.'],
  ])('names the act that grants it for %s', (connectionId, act) => {
    render(
      <ActLineNotice
        names={names}
        line={{ kind: 'consent-required', connectionId }}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      `This change needs the vendor’s consent, but no sign-in link was returned. ${act}`,
    );
  });
});
