/**
 * The line a finished act leaves: shown on the view it landed on alone, dropped when
 * the person leaves that view, replaced by the next act's, and ended by a dismiss; a
 * sign-in that ended without a connection shown as its notice, a share act the
 * server refused as that write's failure, a connector refusal as the connectors' note,
 * and an install the marketplace refused as the marketplace's note.
 */
import { ApiError, type FailedReplyRoll } from '@tai42/api-client';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type ActLine, ActLineNotice, useActLine } from './act-line';
import { makeClient, renderWithProviders } from './test-utils';

const onList: ActLine = { at: null, kind: 'connected', text: 'Connected successfully.' };
const vendorOnList: ActLine = { at: null, kind: 'vendor-grant-live' };
const failedOnList: ActLine = {
  at: null,
  kind: 'not-connected',
  notice: { kind: 'failed', message: 'denied' },
};
const REFUSED = new Error('share refused');
const writeFailedOnList: ActLine = {
  at: null,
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

function renderLine(view: string | null) {
  return renderHook(({ at }: { at: string | null }) => useActLine(at), {
    initialProps: { at: view },
  });
}

describe('the line a finished act leaves', () => {
  it('is shown on its view and dropped once the view moves, never back', () => {
    const { result, rerender } = renderLine(null);
    act(() => {
      result.current.leave(onList);
    });
    expect(result.current.line).toEqual(onList);
    rerender({ at: 'conn-1' });
    expect(result.current.line).toBeNull();
    rerender({ at: null });
    expect(result.current.line).toBeNull();
  });

  it('left for the list from a detail is shown once the view is the list', () => {
    const { result, rerender } = renderLine('conn-1');
    act(() => {
      result.current.leave(vendorOnList);
    });
    expect(result.current.line).toBeNull();
    rerender({ at: null });
    expect(result.current.line).toEqual(vendorOnList);
  });

  it("is replaced by the next act's line, and ended by an act that leaves none", () => {
    const { result } = renderLine(null);
    act(() => {
      result.current.leave(vendorOnList);
    });
    act(() => {
      result.current.leave(onList);
    });
    expect(result.current.line).toEqual(onList);
    act(() => {
      result.current.leave(null);
    });
    expect(result.current.line).toBeNull();
  });

  it('ends on a dismiss', () => {
    const { result } = renderLine('conn-1');
    act(() => {
      result.current.leave({ at: 'conn-1', kind: 'connected', text: 'Connected successfully.' });
    });
    expect(result.current.line).not.toBeNull();
    act(() => {
      result.current.dismiss();
    });
    expect(result.current.line).toBeNull();
  });

  it("of a sign-in that ended without a connection is replaced by the next act's line", () => {
    const { result } = renderLine(null);
    act(() => {
      result.current.leave(failedOnList);
    });
    expect(result.current.line).toEqual(failedOnList);
    act(() => {
      result.current.leave(onList);
    });
    expect(result.current.line).toEqual(onList);
  });

  it("of a share act the server refused is replaced by the next act's line", () => {
    const { result } = renderLine(null);
    act(() => {
      result.current.leave(writeFailedOnList);
    });
    expect(result.current.line).toEqual(writeFailedOnList);
    act(() => {
      result.current.leave(onList);
    });
    expect(result.current.line).toEqual(onList);
  });
});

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
        line={{ at: null, kind: 'write-failed', scope: 'install', error }}
        onDismiss={vi.fn()}
      />,
      { client: makeClient({}) },
    );
    expect(screen.getByText('Marketplace installs is not configured')).toBeInTheDocument();
    expect(screen.queryByText('Connections is not configured')).not.toBeInTheDocument();
  });
});
