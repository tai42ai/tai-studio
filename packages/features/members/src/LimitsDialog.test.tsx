import { type ApiClient, ApiError, type PersonLimits } from '@tai42/api-client';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LimitsDialog } from './LimitsDialog';
import { adminProjection, wrapper } from './test-utils';

const LIMITS: PersonLimits = {
  person: 'm-1',
  override: {
    max_open_sessions: null,
    max_agents: 30,
    max_lifetime_seconds: null,
    idle_shutdown_seconds: null,
    network_reach: null,
  },
  effective: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
  },
};

function renderDialog(overrides: Partial<ApiClient> = {}) {
  const client = {
    getPersonLimits: vi.fn().mockResolvedValue(LIMITS),
    setPersonLimits: vi.fn().mockResolvedValue(LIMITS),
    ...overrides,
  } as unknown as ApiClient;
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(
    <LimitsDialog person="m-1" name="alice@example.com" onSaved={onSaved} onClose={onClose} />,
    {
      wrapper: wrapper(client, adminProjection()),
    },
  );
  return { client, onSaved, onClose };
}

describe('LimitsDialog', () => {
  it('shows each default as its placeholder and the override as its value', async () => {
    renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Limits for alice@example.com' });
    expect(
      await within(dialog).findByRole('spinbutton', { name: 'Open sessions' }),
    ).toHaveAttribute('placeholder', 'Default: 5');
    expect(within(dialog).getByRole('spinbutton', { name: 'Agents' })).toHaveValue(30);
    expect(within(dialog).getByRole('combobox', { name: 'Network' })).toHaveTextContent(
      'Default: Internet',
    );
    expect(
      within(dialog).getByText(/Platform tools only: sessions this person opens from now on/),
    ).toBeInTheDocument();
  });

  it('saves the cleared and the typed members only, then reports saved', async () => {
    const { client, onSaved } = renderDialog();
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Use default Agents' }));
    await user.type(within(dialog).getByRole('spinbutton', { name: 'Idle shutdown' }), '15');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(client.setPersonLimits).toHaveBeenCalledWith('m-1', {
      max_agents: null,
      idle_shutdown_seconds: 900,
    });
  });

  it('shows a refused save under the two rows its text names', async () => {
    const refusal = 'idle_shutdown_seconds cannot exceed max_lifetime_seconds';
    const { onSaved } = renderDialog({
      setPersonLimits: vi.fn().mockRejectedValue(new ApiError(refusal, 400)),
    });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.type(
      await within(dialog).findByRole('spinbutton', { name: 'Idle shutdown' }),
      '9999',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(within(dialog).getAllByText(refusal)).toHaveLength(2);
    });
    expect(
      within(dialog).getByRole('group', { name: 'Idle shutdown' }),
    ).toHaveAccessibleDescription(refusal);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows the read failure with a retry', async () => {
    renderDialog({ getPersonLimits: vi.fn().mockRejectedValue(new Error('store down')) });
    expect(await screen.findByText(/store down/)).toBeInTheDocument();
  });
});
