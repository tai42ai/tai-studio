import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FailedRefreshNotice, type RefreshableRead } from './failed-refresh-notice';

function read(over: Partial<RefreshableRead> = {}): RefreshableRead {
  return {
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
    ...over,
  };
}

describe('FailedRefreshNotice', () => {
  it('shows nothing while no read has a failed re-read', () => {
    const { container } = render(<FailedRefreshNotice reads={[read(), read()]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says the failed re-reads once, each distinct text once', () => {
    render(
      <FailedRefreshNotice
        reads={[
          read({ isRefetchError: true, error: new Error('bad gateway') }),
          read({ isRefetchError: true, error: new Error('bad gateway') }),
          read({ isRefetchError: true, error: new Error('timed out') }),
        ]}
      />,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(
      screen.getByText(/^Could not refresh; this screen shows its last read\./).textContent,
    ).toBe('Could not refresh; this screen shows its last read.\nbad gateway\ntimed out');
  });

  it('retries the failed reads alone', async () => {
    const failed = read({ isRefetchError: true, error: new Error('bad gateway') });
    const held = read();
    render(<FailedRefreshNotice reads={[failed, held]} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(failed.refetch).toHaveBeenCalledTimes(1);
    expect(held.refetch).not.toHaveBeenCalled();
  });
});
