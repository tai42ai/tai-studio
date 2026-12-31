/**
 * `TargetFields`: the kinds a form offers, the picker and line of the kind picked, a kind
 * change clearing the name, the retry choice of a form that offers it under the tool picker
 * alone, and the name error under the picker on screen.
 */
import type { AgentListing, SessionListing } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { type TargetChoice, TargetFields, type TargetKind } from './target-fields';
import { renderWithNavigation } from './test-named-list-utils';
import { stubQuery } from './test-picker-reads';

const AGENTS: AgentListing = {
  items: [
    {
      name: 'assistant',
      kind: 'claude-code',
      version: 4,
      owner: 'alice',
      visibility: 'private',
      shared_with: null,
      enabled: true,
    },
  ],
  total: 1,
};

const SESSIONS = { items: [], total: 0 } as unknown as SessionListing;

function renderFields(
  value: TargetChoice,
  kinds: readonly TargetKind[] = ['tool', 'agent', 'session'],
  nameError?: string,
  offersRetry?: boolean,
) {
  const onChange = vi.fn();
  renderWithNavigation(
    <TargetFields
      value={value}
      onChange={onChange}
      kinds={kinds}
      nameError={nameError}
      offersRetry={offersRetry}
      tool={{ query: stubQuery({ data: ['notify'] }), emptyNote: 'No tools.' }}
      agents={stubQuery({ data: AGENTS })}
      agentLine="The agent line."
      sessions={stubQuery({ data: SESSIONS })}
      sessionLine="The session line."
    />,
  );
  return { onChange };
}

describe('TargetFields', () => {
  it('offers the kinds the form gives, in their order', async () => {
    renderFields({ target_kind: 'tool' }, ['agent', 'tool']);
    await userEvent.setup().click(screen.getByRole('combobox', { name: 'Target kind' }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Agent',
      'Tool',
    ]);
  });

  it('draws the picker of the kind picked, with its line', () => {
    renderFields({ target_kind: 'agent' });
    expect(screen.getByRole('combobox', { name: 'Agent' })).toHaveAccessibleDescription(
      'The agent line.',
    );
    expect(screen.queryByRole('combobox', { name: 'Tool' })).toBeNull();
  });

  it('draws the session picker with its line', () => {
    renderFields({ target_kind: 'session' });
    expect(screen.getByText('The session line.')).toBeInTheDocument();
    expect(
      screen.getByText('You have no open sessions. Open one from Agents first.', { exact: false }),
    ).toBeInTheDocument();
  });

  it('clears the name when the kind changes, keeping the rest of the value', async () => {
    const { onChange } = renderFields({ target_kind: 'tool', target_name: 'notify' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Target kind' }));
    await user.click(screen.getByRole('option', { name: 'Session' }));
    expect(onChange).toHaveBeenCalledWith({ target_kind: 'session' });
  });

  it('reports the name the picker of the kind chose', async () => {
    const { onChange } = renderFields({ target_kind: 'agent' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Agent' }));
    await user.click(screen.getByRole('option', { name: 'assistant v4' }));
    expect(onChange).toHaveBeenCalledWith({ target_kind: 'agent', target_name: 'assistant' });
  });

  it('draws the retry choice for a tool target of a form that offers it, and reports the pick', async () => {
    const value: TargetChoice = { target_kind: 'tool', target_name: 'notify', retry: 'not_known' };
    const { onChange } = renderFields(value, undefined, undefined, true);
    const retry = within(screen.getByRole('group', { name: 'Try again if the tool fails' }));
    expect(retry.getByRole('radio', { checked: true })).toHaveAccessibleName(
      'Also when it is not known whether the tool ran',
    );
    await userEvent.setup().click(retry.getByRole('radio', { name: 'Never' }));
    expect(onChange).toHaveBeenCalledWith({ ...value, retry: 'never' });
  });

  it.each<TargetKind>(['agent', 'session'])(
    'draws no retry choice for a target of kind %s',
    (kind) => {
      renderFields({ target_kind: kind, retry: 'never' }, undefined, undefined, true);
      expect(screen.queryByRole('group', { name: 'Try again if the tool fails' })).toBeNull();
    },
  );

  it('draws no retry choice in a form that offers none', () => {
    renderFields({ target_kind: 'tool' });
    expect(screen.queryByRole('group', { name: 'Try again if the tool fails' })).toBeNull();
  });

  it('shows the name error under the picker on screen', () => {
    renderFields({ target_kind: 'tool' }, undefined, 'A tool is required.');
    expect(screen.getByText('A tool is required.')).toBeInTheDocument();
  });
});
