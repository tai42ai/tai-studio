/**
 * The line a finished act leaves: shown on the view it landed on alone, dropped when
 * the person leaves that view, replaced by the next act's, and ended by a dismiss; a
 * sign-in that ended without a connection shown as its notice, and an owed share that
 * was refused as the share's failure.
 */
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
const shareFailedOnList: ActLine = {
  at: null,
  kind: 'share-failed',
  error: new Error('share refused'),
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

  it("of a connection whose owed share was refused is replaced by the next act's line", () => {
    const { result } = renderLine(null);
    act(() => {
      result.current.leave(shareFailedOnList);
    });
    expect(result.current.line).toEqual(shareFailedOnList);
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

describe('the line of a connection whose owed share was refused', () => {
  it("shows the share's failure, with no Dismiss", () => {
    renderWithProviders(<ActLineNotice line={shareFailedOnList} onDismiss={vi.fn()} />, {
      client: makeClient({}),
    });
    expect(screen.getByText(/share refused/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dismiss notice' })).not.toBeInTheDocument();
  });
});
