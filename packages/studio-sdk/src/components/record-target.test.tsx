/** `RecordTarget` names each kind of target the same on every list; `SessionTargetsFailure` its read's line. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { NavigationProvider } from '../navigation/context';
import type { NavigationContextValue } from '../navigation/types';
import { RecordTarget, SessionTargetsFailure } from './record-target';

const navigation: NavigationContextValue = {
  navigate: vi.fn(),
  resolvePath: (to, search) =>
    `/${to}?${new URLSearchParams(search as Record<string, string>).toString()}`,
  navigatePlugin: vi.fn(),
  resolvePluginPath: () => '/x',
};

describe('RecordTarget', () => {
  it('a tool by its name', () => {
    render(<RecordTarget record={{ target_kind: 'tool', target_name: 'notify' }} session={null} />);
    expect(screen.getByText('notify')).toHaveClass('tai-mono');
  });

  it('an agent as "Agent · <agent>"', () => {
    render(
      <RecordTarget record={{ target_kind: 'agent', target_name: 'assistant' }} session={null} />,
    );
    expect(screen.getByText('Agent · assistant')).toBeInTheDocument();
  });

  it('a session on a record the caller does not own, by its kind alone', () => {
    const { container } = render(
      <RecordTarget record={{ target_kind: 'session', target_name: 'ses-1' }} session={null} />,
    );
    expect(container.textContent).toBe('Session');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it.each([
    { state: 'open', closed: false },
    { state: 'ended', closed: true },
  ])('an $state session the caller holds, linked to it, Closed once ended', ({ closed }) => {
    render(
      <NavigationProvider value={navigation}>
        <RecordTarget
          record={{ target_kind: 'session', target_name: 'ses-1' }}
          session={{ kind: 'own', id: 'ses-1', label: 'assistant v3', closed }}
        />
      </NavigationProvider>,
    );
    expect(screen.getByRole('link', { name: 'Session · assistant v3' })).toHaveAttribute(
      'href',
      '/agents?tab=sessions&session=ses-1',
    );
    expect(screen.queryAllByText('Closed')).toHaveLength(closed ? 1 : 0);
  });

  it('a session the caller does not hold, "not yours" with Needs your session', () => {
    render(
      <RecordTarget
        record={{ target_kind: 'session', target_name: 'ses-9' }}
        session={{ kind: 'not-yours' }}
      />,
    );
    expect(screen.getByText('Session · not yours')).toBeInTheDocument();
    expect(screen.getByText('Needs your session')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('SessionTargetsFailure', () => {
  it('draws nothing while the read has not failed', () => {
    const { container } = render(<SessionTargetsFailure failure={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says the failed read with the server's text, its Retry reading again", async () => {
    const retry = vi.fn();
    render(<SessionTargetsFailure failure={{ error: new Error('sessions down'), retry }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Your sessions could not be read, so a session target's state is not shown: sessions down",
    );
    await userEvent.setup().click(screen.getByRole('button', { name: /Retry/ }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
