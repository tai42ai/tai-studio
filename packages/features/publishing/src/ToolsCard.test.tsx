import type { ApiClient } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from './test-utils';
import { type RunsAsFieldProps, ToolsCard, type ToolsCardProps } from './ToolsCard';

const KEY = {
  user_id: 'k-reports',
  scopes: [],
  description: 'Reports',
  policy_data: { owner_user_id: 'u-alice' },
} as unknown as Awaited<ReturnType<ApiClient['listTokensPayload']>>[number];

const RUNS_AS: RunsAsFieldProps = {
  value: '',
  onChange: vi.fn(),
  error: undefined,
  paused: false,
};

function show(overrides: Partial<ToolsCardProps> = {}) {
  const listTokensPayload = vi.fn(() => Promise.resolve([KEY]));
  const props: ToolsCardProps = {
    tools: ['echo'],
    onToolsChange: vi.fn(),
    error: undefined,
    disabled: false,
    runsAs: RUNS_AS,
    ...overrides,
  };
  renderWithProviders(
    <FailedRefreshBoundary noun="publication">
      <ToolsCard {...props} />
    </FailedRefreshBoundary>,
    {
      client: { listTools: () => Promise.resolve(['echo', 'search']), listTokensPayload },
    },
  );
  return { ...props, listTokensPayload };
}

const PAUSED = 'Tools are paused since the transfer. Save to run them as you.';

describe('ToolsCard', () => {
  it('names the tools a page may call and what that gives a visitor', async () => {
    const { onToolsChange } = show();
    const group = screen.getByRole('group', { name: 'Tools a page may call' });
    expect(group).toHaveAccessibleDescription(
      'Anyone who reaches the address can call these as you, with the arguments they choose.',
    );
    await userEvent.click(within(group).getByRole('button', { name: 'Remove tool echo' }));
    expect(onToolsChange).toHaveBeenCalledWith([]);
  });

  it('runs them as the account first, or as a key of the owner', async () => {
    const onChange = vi.fn();
    show({ runsAs: { ...RUNS_AS, onChange } });
    const runsAs = await screen.findByRole('combobox', { name: 'Runs as' });
    await vi.waitFor(() => {
      expect(runsAs).toHaveTextContent('You (your account)');
    });
    expect(runsAs).toHaveAccessibleDescription(
      "Visitors' calls run as you. Pick a key of yours to run them under its grants instead.",
    );
    await userEvent.click(runsAs);
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('You (your account)');
    await userEvent.click(screen.getByRole('option', { name: /k-reports/ }));
    expect(onChange).toHaveBeenCalledWith('k-reports');
    expect(screen.queryByText(PAUSED)).not.toBeInTheDocument();
  });

  it('says the tools are paused while nothing is stored that they run as', async () => {
    show({ runsAs: { ...RUNS_AS, paused: true } });
    expect(await screen.findByText(PAUSED)).toHaveAttribute('role', 'status');
  });

  it('shows nothing of a key where the page hands none, and reads no key', async () => {
    const { listTokensPayload } = show({ runsAs: undefined, disabled: true });
    expect(await screen.findByRole('button', { name: 'Remove tool echo' })).toBeDisabled();
    expect(screen.queryByText('Runs as')).not.toBeInTheDocument();
    expect(listTokensPayload).not.toHaveBeenCalled();
  });

  it('shows a refused tool under the picker', () => {
    show({ error: 'no such tool: echo' });
    expect(screen.getByRole('alert')).toHaveTextContent('no such tool: echo');
  });
});
