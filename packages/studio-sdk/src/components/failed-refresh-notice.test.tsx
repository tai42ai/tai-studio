import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler, type ReactNode, StrictMode, useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  FailedRefreshBoundary,
  type RefreshableRead,
  refreshNounOfTitle,
  useRegisterRefreshableRead,
  useRegisterRefreshableReads,
} from './failed-refresh-notice';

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

function RegisteredSet({ reads }: { readonly reads: readonly RefreshableRead[] }): ReactNode {
  useRegisterRefreshableReads(reads);
  return <p>content</p>;
}

describe('FailedRefreshBoundary', () => {
  it('shows its content alone while no read has a failed re-read', () => {
    render(
      <FailedRefreshBoundary noun="widgets" reads={[read()]}>
        <Registered read={read()} />
      </FailedRefreshBoundary>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('says its own and a registered failed re-read in one line, each distinct text once', () => {
    render(
      <FailedRefreshBoundary
        noun="widgets"
        reads={[
          read({ isRefetchError: true, error: new Error('bad gateway') }),
          read({ isRefetchError: true, error: new Error('timed out') }),
        ]}
      >
        <Registered read={read({ isRefetchError: true, error: new Error('bad gateway') })} />
      </FailedRefreshBoundary>,
    );
    const line = screen.getByRole('alert');
    expect(line.querySelector('.tai-status-err')?.textContent).toBe(
      'Could not refresh widgets: bad gateway; timed out',
    );
    expect(line.querySelector('.tai-error-state')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(1);
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('retries every failed read of the screen, its own and the registered, and no other', async () => {
    const own = read({ isRefetchError: true, error: new Error('bad gateway') });
    const registered = read({ isRefetchError: true, error: new Error('timed out') });
    const held = read();
    render(
      <FailedRefreshBoundary noun="widgets" reads={[own, held]}>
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
      <FailedRefreshBoundary noun="widgets">
        <Registered read={read()} />
      </FailedRefreshBoundary>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(
      <FailedRefreshBoundary noun="widgets">
        <Registered read={failed} />
      </FailedRefreshBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh widgets: bad gateway');
    rerender(<FailedRefreshBoundary noun="widgets">{null}</FailedRefreshBoundary>);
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
          <FailedRefreshBoundary noun="widgets" reads={[own]}>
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

  it("says a read registered already failed through StrictMode's replay of its effects", () => {
    render(
      <StrictMode>
        <FailedRefreshBoundary noun="widgets">
          <Registered read={read({ isRefetchError: true, error: new Error('bad gateway') })} />
        </FailedRefreshBoundary>
      </StrictMode>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh widgets: bad gateway');
  });

  it('follows two registered reads under StrictMode and unmounts with the line showing, quietly', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const refetch = vi.fn(() => Promise.resolve());
    function Registrant({ failed }: { readonly failed: boolean }): ReactNode {
      useRegisterRefreshableRead({
        isRefetchError: failed,
        error: failed ? new Error('bad gateway') : null,
        refetch,
      });
      return <p>content</p>;
    }
    let setFailed: (failed: boolean) => void = () => undefined;
    function Host(): ReactNode {
      const [failed, set] = useState(false);
      useEffect(() => {
        setFailed = set;
      }, []);
      return (
        <FailedRefreshBoundary noun="widgets">
          <Registrant failed={failed} />
          <Registrant failed={failed} />
        </FailedRefreshBoundary>
      );
    }
    const { unmount } = render(
      <StrictMode>
        <Host />
      </StrictMode>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => {
      setFailed(true);
    });
    expect(screen.getByRole('alert').querySelector('.tai-status-err')?.textContent).toBe(
      'Could not refresh widgets: bad gateway',
    );
    act(() => {
      setFailed(false);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => {
      setFailed(true);
    });
    unmount();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('says a read registered after the boundary mounted under StrictMode, and drops it on unmount', () => {
    let show: (shown: boolean) => void = () => undefined;
    function Host(): ReactNode {
      const [shown, set] = useState(false);
      useEffect(() => {
        show = set;
      }, []);
      return (
        <FailedRefreshBoundary noun="widgets">
          {shown ? (
            <Registered read={read({ isRefetchError: true, error: new Error('bad gateway') })} />
          ) : null}
        </FailedRefreshBoundary>
      );
    }
    render(
      <StrictMode>
        <Host />
      </StrictMode>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => {
      show(true);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh widgets: bad gateway');
    act(() => {
      show(false);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the order of the line when a read fails again with a new error', () => {
    const refetch = vi.fn(() => Promise.resolve());
    const b = new Error('b');
    const { rerender } = render(
      <FailedRefreshBoundary noun="widgets">
        <Registered read={{ isRefetchError: true, error: new Error('a'), refetch }} />
        <Registered read={{ isRefetchError: true, error: b, refetch }} />
      </FailedRefreshBoundary>,
    );
    const line = () => screen.getByRole('alert').querySelector('.tai-status-err')?.textContent;
    expect(line()).toBe('Could not refresh widgets: a; b');
    rerender(
      <FailedRefreshBoundary noun="widgets">
        <Registered read={{ isRefetchError: true, error: new Error('a'), refetch }} />
        <Registered read={{ isRefetchError: true, error: b, refetch }} />
      </FailedRefreshBoundary>,
    );
    expect(line()).toBe('Could not refresh widgets: a; b');
  });

  it('says each read of a registered set as its own, following the set as it changes', () => {
    const { rerender } = render(
      <FailedRefreshBoundary noun="widgets">
        <RegisteredSet
          reads={[
            read({ isRefetchError: true, error: new Error('bad gateway') }),
            read({ isRefetchError: true, error: new Error('timed out') }),
          ]}
        />
      </FailedRefreshBoundary>,
    );
    expect(screen.getByRole('alert').querySelector('.tai-status-err')?.textContent).toBe(
      'Could not refresh widgets: bad gateway; timed out',
    );
    rerender(
      <FailedRefreshBoundary noun="widgets">
        <RegisteredSet reads={[read({ isRefetchError: true, error: new Error('timed out') })]} />
      </FailedRefreshBoundary>,
    );
    expect(screen.getByRole('alert').querySelector('.tai-status-err')?.textContent).toBe(
      'Could not refresh widgets: timed out',
    );
    rerender(<FailedRefreshBoundary noun="widgets">{null}</FailedRefreshBoundary>);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says a read whose refetch and error are made anew on every render', () => {
    function Inline(): ReactNode {
      useRegisterRefreshableRead({
        isRefetchError: true,
        error: new Error('bad gateway'),
        refetch: () => Promise.resolve(),
      });
      return <p>content</p>;
    }
    const ui = (): ReactNode => (
      <FailedRefreshBoundary noun="widgets">
        <Inline />
      </FailedRefreshBoundary>
    );
    const { rerender } = render(ui());
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh widgets: bad gateway');
    rerender(ui());
    rerender(ui());
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh widgets: bad gateway');
  });

  it('commits nothing in the boundary when a registered read re-renders unchanged', () => {
    const onRender = vi.fn();
    const registered = read({ isRefetchError: true, error: new Error('bad gateway') });
    function Host({ text }: { readonly text: string }): ReactNode {
      return (
        <Profiler id="boundary" onRender={onRender}>
          <FailedRefreshBoundary noun="widgets">
            <p>{text}</p>
            <Registered read={registered} />
          </FailedRefreshBoundary>
        </Profiler>
      );
    }
    const { rerender } = render(<Host text="first" />);
    const settled = onRender.mock.calls.length;
    rerender(<Host text="second" />);
    expect(onRender).toHaveBeenCalledTimes(settled + 1);
  });

  it('says a registered read on the nearest boundary alone', () => {
    render(
      <FailedRefreshBoundary noun="widgets">
        <p>screen</p>
        <FailedRefreshBoundary noun="this form">
          <Registered read={read({ isRefetchError: true, error: new Error('bad gateway') })} />
        </FailedRefreshBoundary>
      </FailedRefreshBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Could not refresh this form: bad gateway');
  });

  it('refuses a read registered outside a boundary', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Registered read={read()} />)).toThrow(/FailedRefreshBoundary/);
  });
});

describe('refreshNounOfTitle', () => {
  it('lower-cases the first letter of a title', () => {
    expect(refreshNounOfTitle('Tool presets')).toBe('tool presets');
  });

  it('keeps a title that opens on a quoted value as it is', () => {
    expect(refreshNounOfTitle('"main" versions')).toBe('"main" versions');
    expect(refreshNounOfTitle('“main” versions')).toBe('“main” versions');
  });

  it('keeps a title that opens on a word written in capitals as it is', () => {
    expect(refreshNounOfTitle('API key created')).toBe('API key created');
    expect(refreshNounOfTitle('MCP servers')).toBe('MCP servers');
    expect(refreshNounOfTitle('A2A tasks')).toBe('A2A tasks');
    expect(refreshNounOfTitle('S3 buckets')).toBe('S3 buckets');
    expect(refreshNounOfTitle('Q1 reports')).toBe('Q1 reports');
    expect(refreshNounOfTitle('X11 sessions')).toBe('X11 sessions');
    expect(refreshNounOfTitle('V2 endpoints')).toBe('V2 endpoints');
  });

  it('keeps a title whose opening capitals word is joined to more text', () => {
    expect(refreshNounOfTitle('APIs')).toBe('APIs');
    expect(refreshNounOfTitle('MCP-hosted servers')).toBe('MCP-hosted servers');
    expect(refreshNounOfTitle('URLs to check')).toBe('URLs to check');
    expect(refreshNounOfTitle('I/O stats')).toBe('I/O stats');
    expect(refreshNounOfTitle('A/B tests')).toBe('A/B tests');
    expect(refreshNounOfTitle('Q&A threads')).toBe('Q&A threads');
    expect(refreshNounOfTitle('U.S. regions')).toBe('U.S. regions');
  });

  it('lower-cases a title that opens on a lone capital or a mixed-case word', () => {
    expect(refreshNounOfTitle('A new key')).toBe('a new key');
    expect(refreshNounOfTitle('A 2nd key')).toBe('a 2nd key');
    expect(refreshNounOfTitle('Agents')).toBe('agents');
    expect(refreshNounOfTitle('X-ray images')).toBe('x-ray images');
  });
});
