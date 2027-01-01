import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback, useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { NavigationProvider } from './context';
import type { NavigationContextValue, RouteSearch } from './types';
import { useSearchCommit, useSearchDraft } from './use-search-commit';

const LABEL = 'Filter tools';

function makeNav(navigate: NavigationContextValue['navigate']): NavigationContextValue {
  return {
    navigate,
    resolvePath: () => '/x',
    navigatePlugin: vi.fn(),
    resolvePluginPath: () => '/x',
  };
}

/** A minimal filter box wired to the hook: a container the delegation binds to and a
 *  controlled input carrying the live draft. */
function Box({ committedValue }: { readonly committedValue: string }) {
  const [draft, setDraft] = useState(committedValue);
  const containerRef = useRef<HTMLDivElement>(null);
  const buildSearch = useCallback((q: string | undefined): RouteSearch<'tools'> => ({ q }), []);
  useSearchCommit({
    token: 'tools',
    containerRef,
    searchLabel: LABEL,
    committedValue,
    draft,
    buildSearch,
    containerMissingError: 'container ref did not attach',
  });
  return (
    <div ref={containerRef}>
      <input
        aria-label={LABEL}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
    </div>
  );
}

function renderBox(committedValue: string, navigate: NavigationContextValue['navigate']) {
  return render(
    <NavigationProvider value={makeNav(navigate)}>
      <Box committedValue={committedValue} />
    </NavigationProvider>,
  );
}

describe('useSearchCommit', () => {
  it('commits the trimmed draft on Enter, replacing the history entry', async () => {
    const navigate = vi.fn();
    renderBox('', navigate);
    await userEvent.type(screen.getByRole('textbox'), 'abc{Enter}');
    expect(navigate).toHaveBeenCalledWith('tools', { q: 'abc' }, { replace: true });
  });

  it('commits the draft on an edited blur, replacing the history entry', async () => {
    const navigate = vi.fn();
    renderBox('', navigate);
    await userEvent.type(screen.getByRole('textbox'), 'abc');
    await userEvent.tab();
    expect(navigate).toHaveBeenCalledWith('tools', { q: 'abc' }, { replace: true });
  });

  it('commits the draft when the focus goes to nothing', async () => {
    const navigate = vi.fn();
    renderBox('', navigate);
    await userEvent.type(screen.getByRole('textbox'), 'abc');
    await userEvent.click(document.body);
    expect(navigate).toHaveBeenCalledWith('tools', { q: 'abc' }, { replace: true });
  });

  it('commits before the navigation of the control whose press takes the focus', async () => {
    const navigate = vi.fn();
    render(
      <NavigationProvider value={makeNav(navigate)}>
        <Box committedValue="" />
        <button
          type="button"
          onMouseDown={(event) => {
            event.currentTarget.focus();
            navigate('agents');
          }}
        >
          Agents
        </button>
      </NavigationProvider>,
    );
    await userEvent.type(screen.getByRole('textbox'), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Agents' }));
    expect(navigate.mock.calls).toEqual([['tools', { q: 'abc' }, { replace: true }], ['agents']]);
  });

  it('commits nothing when the box leaves the page with its text unfinished', async () => {
    const navigate = vi.fn();
    const view = renderBox('', navigate);
    const box = screen.getByRole('textbox');
    await userEvent.type(box, 'abc');
    // A browser blurs a focused element as it removes it, before it is detached.
    const { container } = view;
    const detach = container.removeChild.bind(container);
    const removed = vi
      .spyOn(container, 'removeChild')
      .mockImplementation(<T extends Node>(child: T): T => {
        box.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        return detach(child);
      });
    view.rerender(<NavigationProvider value={makeNav(navigate)}>gone</NavigationProvider>);
    await Promise.resolve();
    expect(removed).toHaveBeenCalled();
    expect(box.isConnected).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('suppresses a redundant commit when the draft already equals the committed value', async () => {
    const navigate = vi.fn();
    renderBox('abc', navigate);
    await userEvent.click(screen.getByRole('textbox'));
    await userEvent.keyboard('{Enter}');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('maps an emptied box to an undefined query on commit', async () => {
    const navigate = vi.fn();
    renderBox('abc', navigate);
    const box = screen.getByRole('textbox');
    await userEvent.clear(box);
    await userEvent.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledWith('tools', { q: undefined }, { replace: true });
  });
});

/** A box holding its draft through `useSearchDraft`. */
function DraftBox({ committedValue }: { readonly committedValue: string }) {
  const [draft, setDraft] = useSearchDraft(committedValue);
  return (
    <input
      aria-label={LABEL}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
    />
  );
}

describe('useSearchDraft', () => {
  it('seeds the draft from the committed value and lets the box edit it', async () => {
    render(<DraftBox committedValue="alp" />);
    const box = screen.getByRole('textbox', { name: LABEL });
    expect(box).toHaveValue('alp');
    await userEvent.type(box, 'ha');
    expect(box).toHaveValue('alpha');
  });

  it('re-seeds the draft when a new committed value arrives', async () => {
    const view = render(<DraftBox committedValue="alp" />);
    await userEvent.type(screen.getByRole('textbox', { name: LABEL }), 'ha');
    view.rerender(<DraftBox committedValue="beta" />);
    expect(screen.getByRole('textbox', { name: LABEL })).toHaveValue('beta');
  });
});
