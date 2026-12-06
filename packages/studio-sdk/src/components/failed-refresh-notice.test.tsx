import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  FailedRefreshBoundary,
  type RefreshableRead,
  useRegisterRefreshableRead,
} from './failed-refresh-notice';

const NOTICE = /^Could not refresh; this screen shows its last read\./;

function read(over: Partial<RefreshableRead> = {}): RefreshableRead {
  return {
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
    ...over,
  };
}

function Registered({ read: registered }: { readonly read: RefreshableRead }): ReactNode {
  useRegisterRefreshableRead(registered);
  return <p>content</p>;
}

describe('FailedRefreshBoundary', () => {
  it('shows its content alone while no read has a failed re-read', () => {
    render(
      <FailedRefreshBoundary reads={[read()]}>
        <Registered read={read()} />
      </FailedRefreshBoundary>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('says its own and a registered failed re-read in one block, each distinct text once', () => {
    render(
      <FailedRefreshBoundary
        reads={[
          read({ isRefetchError: true, error: new Error('bad gateway') }),
          read({ isRefetchError: true, error: new Error('timed out') }),
        ]}
      >
        <Registered read={read({ isRefetchError: true, error: new Error('bad gateway') })} />
      </FailedRefreshBoundary>,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText(NOTICE).textContent).toBe(
      'Could not refresh; this screen shows its last read.\nbad gateway\ntimed out',
    );
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
  });

  it('retries every failed read of the screen, its own and the registered, and no other', async () => {
    const own = read({ isRefetchError: true, error: new Error('bad gateway') });
    const registered = read({ isRefetchError: true, error: new Error('timed out') });
    const held = read();
    render(
      <FailedRefreshBoundary reads={[own, held]}>
        <Registered read={registered} />
      </FailedRefreshBoundary>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(own.refetch).toHaveBeenCalledTimes(1);
    expect(registered.refetch).toHaveBeenCalledTimes(1);
    expect(held.refetch).not.toHaveBeenCalled();
  });

  it('follows a registered read as it changes, and drops it on unmount', () => {
    const failed = read({ isRefetchError: true, error: new Error('bad gateway') });
    const { rerender } = render(
      <FailedRefreshBoundary>
        <Registered read={read()} />
      </FailedRefreshBoundary>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(
      <FailedRefreshBoundary>
        <Registered read={failed} />
      </FailedRefreshBoundary>,
    );
    expect(screen.getByText(NOTICE)).toHaveTextContent('bad gateway');
    rerender(<FailedRefreshBoundary>{null}</FailedRefreshBoundary>);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a Retry that lands puts the reader back at the content the block stood above', async () => {
    function Screen(): ReactNode {
      const [failed, setFailed] = useState(true);
      const own = read({
        isRefetchError: failed,
        error: failed ? new Error('bad gateway') : null,
        refetch: () => {
          setFailed(false);
          return Promise.resolve();
        },
      });
      return (
        <section aria-label="screen">
          <FailedRefreshBoundary reads={[own]}>
            <p>content</p>
          </FailedRefreshBoundary>
        </section>
      );
    }
    render(<Screen />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('region', { name: 'screen' })).toHaveFocus();
  });

  it('a read registered outside a boundary says nothing', () => {
    render(<Registered read={read({ isRefetchError: true, error: new Error('bad gateway') })} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('content')).toBeInTheDocument();
  });
});
