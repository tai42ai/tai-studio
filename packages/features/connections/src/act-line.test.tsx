/**
 * How the line a finished act leaves is shown: a sign-in that ended without a connection as
 * its notice, an act the server refused as that write's failure naming what failed, a
 * connector refusal as the connectors' note, and an install the marketplace refused as the
 * marketplace's note.
 */
import { ApiError, type FailedReplyRoll } from '@tai42/api-client';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type ActLine, ActLineNotice } from './act-line';
import { makeClient, renderWithProviders } from './test-utils';

const failedOnList: ActLine = {
  kind: 'not-connected',
  notice: { kind: 'failed', message: 'denied' },
};
const REFUSED = new Error('share refused');
const writeFailedOnList: ActLine = {
  kind: 'write-failed',
  scope: 'share',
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
    render(<ActLineNotice line={failedOnList} onDismiss={onDismiss} />);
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
        <ActLineNotice line={{ ...writeFailedOnList, scope }} onDismiss={vi.fn()} />,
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
      <ActLineNotice line={{ ...writeFailedOnList, error }} onDismiss={vi.fn()} />,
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
        line={{ kind: 'write-failed', scope: 'install', error }}
        onDismiss={vi.fn()}
      />,
      { client: makeClient({}) },
    );
    expect(screen.getByText('Marketplace installs is not configured')).toBeInTheDocument();
    expect(screen.queryByText('Connections is not configured')).not.toBeInTheDocument();
  });
});
