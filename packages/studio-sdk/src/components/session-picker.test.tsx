/** `SessionPicker` over a stub caller's-sessions read: each read state and its own copy. */
import type { SessionListing, SessionSummary } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SessionPicker } from './session-picker';
import { renderWithNavigation } from './test-named-list-utils';
import { pendingRead, type StubQuery, stubQuery } from './test-picker-reads';

const LINE = 'Every event reaches this session.';

function session(overrides: Partial<SessionSummary>): SessionSummary {
  return {
    id: 'ses-1',
    agent: 'assistant',
    agent_version: 3,
    state: 'idle',
    owner: 'alice',
    opened_at: '2026-12-01T09:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
    ...overrides,
  } as SessionSummary;
}

function listing(items: readonly SessionSummary[]): SessionListing {
  return { items: [...items], total: items.length };
}

function renderPicker(query: StubQuery<SessionListing>, error?: string) {
  const onValueChange = vi.fn();
  renderWithNavigation(
    <SessionPicker
      query={query}
      value=""
      onValueChange={onValueChange}
      description={LINE}
      error={error}
    />,
  );
  return { onValueChange };
}

describe('SessionPicker', () => {
  it('pending: a disabled select reading "Loading sessions…"', () => {
    renderPicker(stubQuery(pendingRead));
    const combobox = screen.getByRole('combobox', { name: 'Session' });
    expect(combobox).toBeDisabled();
    expect(combobox).toHaveTextContent('Loading sessions…');
  });

  it('loaded: the sessions that have not ended, under the line; picking one reports its id', async () => {
    const { onValueChange } = renderPicker(
      stubQuery({
        data: listing([
          session({ id: 'ses-1' }),
          session({ id: 'ses-2', agent: 'planner', state: 'closed' }),
        ]),
      }),
    );
    const combobox = screen.getByRole('combobox', { name: 'Session' });
    expect(combobox).toHaveAccessibleDescription(LINE);
    const user = userEvent.setup();
    await user.click(combobox);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    const [option] = options;
    if (option === undefined) throw new Error('the open session is not offered');
    expect(option.textContent).toMatch(/^assistant v3 · idle · opened /);
    await user.click(option);
    expect(onValueChange).toHaveBeenCalledWith('ses-1');
  });

  it('empty: says the caller has no open session and links to Agents, the line kept', () => {
    renderPicker(stubQuery({ data: listing([session({ state: 'closed' })]) }));
    expect(
      screen.getByText('You have no open sessions. Open one from Agents first.', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Agents' })).toHaveAttribute('href', '/agents');
    expect(screen.getByText(LINE)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('error: the server message with Retry', async () => {
    const query = stubQuery<SessionListing>({ isError: true, error: new Error('sessions boom') });
    renderPicker(query);
    expect(screen.getByRole('alert')).toHaveTextContent('sessions boom');
    await userEvent.setup().click(screen.getByRole('button', { name: /Retry/ }));
    expect(query.refetch).toHaveBeenCalledOnce();
  });

  it('the form error under the control', () => {
    renderPicker(stubQuery({ data: listing([session({})]) }), 'A session is required.');
    expect(screen.getByRole('combobox', { name: 'Session' })).toHaveAccessibleDescription(
      expect.stringContaining('A session is required.') as string,
    );
  });
});
