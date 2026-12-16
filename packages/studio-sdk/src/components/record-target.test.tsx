/** `RecordTarget` names each kind of target the same on every list; `SessionTargetsFailure` its read's line. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RecordTarget, SessionTargetsFailure } from './record-target';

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
  });

  it('a session the caller holds, by its agent and version, Closed once ended', () => {
    const { rerender } = render(
      <RecordTarget
        record={{ target_kind: 'session', target_name: 'ses-1' }}
        session={{ kind: 'own', label: 'assistant v3', closed: false }}
      />,
    );
    expect(screen.getByText('Session · assistant v3')).toBeInTheDocument();
    expect(screen.queryByText('Closed')).toBeNull();
    rerender(
      <RecordTarget
        record={{ target_kind: 'session', target_name: 'ses-1' }}
        session={{ kind: 'own', label: 'assistant v3', closed: true }}
      />,
    );
    expect(screen.getByText('Closed')).toBeInTheDocument();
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
