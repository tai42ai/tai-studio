import { type ApiClient, ApiError, type PersonLimits } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { act, render, screen, waitFor, within } from '@testing-library/react';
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
    environment_reach: null,
    disk_class: null,
  },
  defaults: {
    max_open_sessions: 5,
    max_agents: 20,
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
    environment_reach: 'custom',
    disk_class: null,
  },
  effective: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
    environment_reach: 'custom',
    disk_class: null,
  },
};

function renderDialog(overrides: Partial<ApiClient> = {}) {
  const client = {
    getLimits: vi.fn().mockResolvedValue(LIMITS),
    setLimits: vi.fn().mockResolvedValue(LIMITS),
    ...overrides,
  } as unknown as ApiClient;
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(
    <LimitsDialog
      person="m-1"
      name="alice@example.com"
      onSaved={onSaved}
      onFailed={vi.fn()}
      onClose={onClose}
    />,
    {
      wrapper: wrapper(client, adminProjection()),
    },
  );
  return { client, onSaved, onClose };
}

describe('LimitsDialog', () => {
  it("keeps the form and its edits over a failed re-read, said on the dialog's line", async () => {
    renderDialog({
      getLimits: vi.fn().mockResolvedValueOnce(LIMITS).mockRejectedValue(new Error('limits down')),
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
    expect(client.setLimits).toHaveBeenCalledWith('m-1', {
      max_agents: null,
      idle_shutdown_seconds: 900,
    });
  });

  it('shows a refused save under the two rows its text names', async () => {
    const refusal = 'idle_shutdown_seconds cannot exceed max_lifetime_seconds';
    const { onSaved } = renderDialog({
      setLimits: vi.fn().mockRejectedValue(new ApiError(refusal, 400)),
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

  it.each([
    ['spinbutton', 'Agents', 30, 304],
    ['spinbutton', 'Longest session days', null, 4],
    ['spinbutton', 'Longest session hours', null, 4],
    ['textbox', 'Disk class', '', '4'],
  ])(
    'keeps the focus in the %s "%s" while Enter saves, takes no typing until a refusal',
    async (role, name, held, typed) => {
      const answer = deferred<PersonLimits>();
      const { client } = renderDialog({ setLimits: vi.fn(() => answer.promise) });
      const user = userEvent.setup();
      const field = await screen.findByRole(role, { name });
      await user.click(field);
      await user.keyboard('{Enter}');
      expect(await screen.findByRole('button', { name: 'Saving…' })).toBeInTheDocument();
      // jsdom leaves the focus on a natively disabled control, where a browser drops it.
      expect(field).toBeEnabled();
      expect(field).toHaveFocus();
      await user.keyboard('4{Enter}');
      expect(field).toHaveValue(held);
      expect(client.setLimits).toHaveBeenCalledTimes(1);
      answer.reject(new ApiError('person m-1 is not known', 404));
      expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(field).toHaveFocus();
      await user.keyboard('4');
      expect(field).toHaveValue(typed);
    },
  );

  it('holds each "Use default" while a save runs: it keeps the focus and clears nothing', async () => {
    const answer = deferred<PersonLimits>();
    renderDialog({ setLimits: vi.fn(() => answer.promise) });
    const user = userEvent.setup();
    const agents = await screen.findByRole('spinbutton', { name: 'Agents' });
    await user.click(agents);
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeInTheDocument();
    await user.tab();
    const useDefault = screen.getByRole('button', { name: 'Use default Agents' });
    expect(useDefault).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(agents).toHaveValue(30);
    answer.reject(new ApiError('person m-1 is not known', 404));
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(useDefault).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(agents).toHaveValue(null);
  });

  it('drafts a stored limit of no whole minutes or hours into inputs whose step takes it', async () => {
    renderDialog({
      getLimits: vi.fn().mockResolvedValue({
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
    renderDialog({ setLimits: vi.fn().mockRejectedValue(new ApiError(refusal, 404)) });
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
    const getLimits = vi
      .fn()
      .mockRejectedValueOnce(new Error('store down'))
      .mockResolvedValue(LIMITS);
    renderDialog({ getLimits });
    expect(await screen.findByText(/store down/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('spinbutton', { name: 'Agents' })).toHaveValue(30);
    expect(getLimits).toHaveBeenCalledTimes(2);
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
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        max_lifetime_seconds: 2 * 86400 + 3 * 3600,
        network_reach: 'tools-only',
      });
    });
  });

  it('clears a stored longest session and network reach with their Use default', async () => {
    const { client } = renderDialog({
      getLimits: vi.fn().mockResolvedValue({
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
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        max_lifetime_seconds: null,
        network_reach: null,
      });
    });
  });

  it('shows the environment reach and the disk class defaults as their placeholders', async () => {
    renderDialog();
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('combobox', { name: 'Environment' })).toHaveTextContent(
      'Default: Packages and images',
    );
    expect(
      within(dialog).getByText(
        "Base image only: agents this person saves or opens from now on run their kind's base image as it is, with no packages and no image of their own",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Disk class' })).toHaveAttribute(
      'placeholder',
      "Default: the provider's own",
    );
    expect(
      within(dialog).getByText(
        "The provider's class for the saved disks of sessions this person opens from now on; a class the installed provider does not offer refuses those sessions at their open",
      ),
    ).toBeInTheDocument();
  });

  it("shows the deployment's disk class as the row's placeholder where it names one", async () => {
    renderDialog({
      getLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        defaults: { ...LIMITS.defaults, disk_class: 'standard-disk' },
      }),
    });
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('textbox', { name: 'Disk class' })).toHaveAttribute(
      'placeholder',
      'Default: standard-disk',
    );
  });

  it('saves a picked environment reach and a typed disk class, trimmed, alone', async () => {
    const { client } = renderDialog();
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('combobox', { name: 'Environment' }));
    await user.click(await screen.findByRole('option', { name: 'Base image only' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Disk class' }), '  fast-disk ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        environment_reach: 'base',
        disk_class: 'fast-disk',
      });
    });
  });

  it('sends a blanked disk class as null', async () => {
    const { client } = renderDialog({
      getLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: { ...LIMITS.override, disk_class: 'fast-disk' },
      }),
    });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    const disk = await within(dialog).findByRole('textbox', { name: 'Disk class' });
    expect(disk).toHaveValue('fast-disk');
    await user.clear(disk);
    await user.type(disk, '   ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', { disk_class: null });
    });
  });

  it('clears a stored environment reach and disk class with their Use default', async () => {
    const { client } = renderDialog({
      getLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: { ...LIMITS.override, environment_reach: 'base', disk_class: 'fast-disk' },
      }),
    });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.click(
      await within(dialog).findByRole('button', { name: 'Use default Environment' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Use default Disk class' }));
    expect(within(dialog).getByRole('textbox', { name: 'Disk class' })).toHaveValue('');
    expect(within(dialog).getByRole('combobox', { name: 'Environment' })).toHaveTextContent(
      'Default: Packages and images',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        environment_reach: null,
        disk_class: null,
      });
    });
  });

  it.each([
    ['Environment', 'environment_reach must be base or custom'],
    ['Disk class', 'disk_class must be a non-empty string'],
  ])('shows a refusal naming its member under the %s row', async (row, refusal) => {
    renderDialog({ setLimits: vi.fn().mockRejectedValue(new ApiError(refusal, 400)) });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.type(await within(dialog).findByRole('spinbutton', { name: 'Agents' }), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(within(dialog).getAllByText(refusal)).toHaveLength(1);
    });
    expect(within(dialog).getByRole('group', { name: row })).toHaveAccessibleDescription(
      expect.stringContaining(refusal),
    );
  });

  it('closes on Escape without saving', async () => {
    const { client, onClose } = renderDialog();
    await screen.findByRole('spinbutton', { name: 'Agents' });
    await userEvent.setup().keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(client.setLimits).not.toHaveBeenCalled();
  });

  it.each([
    ['spinbutton', 'Agents'],
    ['spinbutton', 'Longest session days'],
    ['spinbutton', 'Longest session hours'],
    ['textbox', 'Disk class'],
  ])('keeps the focus in the %s "%s" while Enter saves, and saves once', async (role, name) => {
    const save = deferred<never>();
    const setLimits = vi.fn(() => save.promise);
    renderDialog({ setLimits });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    const field = await within(dialog).findByRole(role, { name });
    await user.clear(field);
    await user.type(field, '7{Enter}');
    expect(await within(dialog).findByRole('button', { name: 'Saving…' })).toBeVisible();

    expect(field).not.toHaveAttribute('disabled');
    expect(field).toHaveAttribute('readonly');
    expect(field).toHaveFocus();
    await user.keyboard('8{Enter}');
    expect(field).toHaveDisplayValue('7');
    expect(setLimits).toHaveBeenCalledTimes(1);

    await act(async () => {
      save.reject(new ApiError('limits refused', 400));
      await save.promise.catch(() => undefined);
    });
    expect(await within(dialog).findByText('limits refused')).toBeInTheDocument();
    expect(field).not.toHaveAttribute('readonly');
    expect(field).toHaveFocus();
  });
});
