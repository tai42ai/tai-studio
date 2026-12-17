import { type ApiClient, ApiError, type PersonLimits } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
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
  defaults: {
    max_open_sessions: 5,
    max_agents: 20,
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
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
  it("keeps the form and its edits over a failed re-read, said on the dialog's line", async () => {
    renderDialog({
      getPersonLimits: vi
        .fn()
        .mockResolvedValueOnce(LIMITS)
        .mockRejectedValue(new Error('limits down')),
    });
    const dialog = await screen.findByRole('dialog', { name: 'Limits for alice@example.com' });
    const user = userEvent.setup();
    await user.type(await within(dialog).findByRole('spinbutton', { name: 'Idle shutdown' }), '15');
    refocusWindow();
    expect(
      await within(dialog).findByText(
        'Could not refresh limits for alice@example.com: limits down',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('spinbutton', { name: 'Idle shutdown' })).toHaveValue(15);
  });

  it('shows each default as its placeholder and the override as its value', async () => {
    renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Limits for alice@example.com' });
    expect(
      await within(dialog).findByRole('spinbutton', { name: 'Open sessions' }),
    ).toHaveAttribute('placeholder', 'Default: 5');
    const agents = within(dialog).getByRole('spinbutton', { name: 'Agents' });
    expect(agents).toHaveValue(30);
    expect(agents).toHaveAttribute('placeholder', 'Default: 20');
    expect(within(dialog).getByRole('combobox', { name: 'Network' })).toHaveTextContent(
      'Default: Internet',
    );
    expect(
      within(dialog).getByText(
        "Platform tools only: sessions this person opens from now on reach the platform's tools, the services of the installed agent engines and the model service each session signs in to, nothing else",
      ),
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

  it('drafts a stored limit of no whole minutes or hours into inputs whose step takes it', async () => {
    renderDialog({
      getPersonLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: { ...LIMITS.override, idle_shutdown_seconds: 90, max_lifetime_seconds: 5400 },
      }),
    });
    const dialog = await screen.findByRole('dialog');
    const idle = await within(dialog).findByRole('spinbutton', { name: 'Idle shutdown' });
    expect(idle).toHaveValue(1.5);
    expect(idle).toHaveAttribute('step', 'any');
    expect(idle).not.toBeInvalid();
    const hours = within(dialog).getByRole('spinbutton', { name: 'Longest session hours' });
    expect(hours).toHaveValue(1.5);
    expect(hours).toHaveAttribute('step', 'any');
  });

  it('shows a refusal that names no row once, under the rows', async () => {
    const refusal = 'person m-1 is not known';
    renderDialog({ setPersonLimits: vi.fn().mockRejectedValue(new ApiError(refusal, 404)) });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.type(await within(dialog).findByRole('spinbutton', { name: 'Agents' }), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(within(dialog).getAllByText(refusal)).toHaveLength(1);
    });
    expect(within(dialog).getByRole('group', { name: 'Agents' })).not.toHaveAccessibleDescription(
      refusal,
    );
  });

  it('shows the read failure with a retry, and Retry reads the limits again', async () => {
    const getPersonLimits = vi
      .fn()
      .mockRejectedValueOnce(new Error('store down'))
      .mockResolvedValue(LIMITS);
    renderDialog({ getPersonLimits });
    expect(await screen.findByText(/store down/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('spinbutton', { name: 'Agents' })).toHaveValue(30);
    expect(getPersonLimits).toHaveBeenCalledTimes(2);
  });

  it('saves typed days and hours of the longest session and a picked network reach', async () => {
    const { client } = renderDialog();
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.type(
      await within(dialog).findByRole('spinbutton', { name: 'Longest session days' }),
      '2',
    );
    await user.type(within(dialog).getByRole('spinbutton', { name: 'Longest session hours' }), '3');
    await user.click(within(dialog).getByRole('combobox', { name: 'Network' }));
    await user.click(await screen.findByRole('option', { name: 'Platform tools only' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setPersonLimits).toHaveBeenCalledWith('m-1', {
        max_lifetime_seconds: 2 * 86400 + 3 * 3600,
        network_reach: 'tools-only',
      });
    });
  });

  it('clears a stored longest session and network reach with their Use default', async () => {
    const { client } = renderDialog({
      getPersonLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: { ...LIMITS.override, max_lifetime_seconds: 7200, network_reach: 'tools-only' },
      }),
    });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.click(
      await within(dialog).findByRole('button', { name: 'Use default Longest session' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Use default Network' }));
    expect(within(dialog).getByRole('spinbutton', { name: 'Longest session hours' })).toHaveValue(
      null,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setPersonLimits).toHaveBeenCalledWith('m-1', {
        max_lifetime_seconds: null,
        network_reach: null,
      });
    });
  });

  it('closes on Escape without saving', async () => {
    const { client, onClose } = renderDialog();
    await screen.findByRole('spinbutton', { name: 'Agents' });
    await userEvent.setup().keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(client.setPersonLimits).not.toHaveBeenCalled();
  });
});
