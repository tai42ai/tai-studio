import { type ApiClient, ApiError, type PersonLimits } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { refocusWindow } from '@tai42/test-support';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    network_reach: null,
    environment_reach: null,
    share_with_everyone: null,
    max_publications: null,
    max_apps: null,
    max_publication_version_bytes: null,
    publish_not_live: null,
  },
  defaults: {
    max_open_sessions: 5,
    max_agents: 20,
    max_lifetime_seconds: 86400,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: 20,
    max_apps: 5,
    max_publication_version_bytes: 268435456,
    publish_not_live: false,
  },
  effective: {
    max_open_sessions: 5,
    max_agents: 30,
    max_lifetime_seconds: 86400,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: 20,
    max_apps: 5,
    max_publication_version_bytes: 268435456,
    publish_not_live: false,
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
    await user.type(await within(dialog).findByRole('spinbutton', { name: 'Open sessions' }), '8');
    refocusWindow();
    expect(
      await within(dialog).findByText(
        'Could not refresh limits for alice@example.com: limits down',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('spinbutton', { name: 'Open sessions' })).toHaveValue(8);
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
    await user.type(within(dialog).getByRole('spinbutton', { name: 'Open sessions' }), '8');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(client.setLimits).toHaveBeenCalledWith('m-1', {
      max_open_sessions: 8,
      max_agents: null,
    });
  });

  it.each([
    ['Agents', 'Agents', 'max_agents'],
    ['Open sessions', 'Open sessions', 'max_open_sessions'],
    ['Publications', 'Publications', 'max_publications'],
    ['Apps', 'Apps', 'max_apps'],
    ['Largest version', 'Largest version', 'max_publication_version_bytes'],
    ['Longest session days', 'Longest session', 'max_lifetime_seconds'],
    ['Longest session hours', 'Longest session', 'max_lifetime_seconds'],
  ])(
    'empties a text that is no number in "%s" with its Use default, and saves the default',
    async (name, row, member) => {
      const { client } = renderDialog();
      const user = userEvent.setup();
      const box = await screen.findByRole('spinbutton', { name });
      // A browser reads a text that is no number as empty, and tells it so.
      Object.defineProperty(box, 'validity', { configurable: true, value: { badInput: true } });
      fireEvent.input(box, { target: { value: '' } });
      fireEvent.blur(box);
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a number');
      const useDefault = screen.getByRole('button', { name: `Use default ${row}` });
      await user.click(useDefault);
      expect(useDefault).toHaveFocus();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      const emptied = screen.getByRole<HTMLInputElement>('spinbutton', { name });
      expect(emptied).toHaveValue(null);
      expect(emptied.validity.badInput).toBe(false);
      const save = screen.getByRole('button', { name: 'Save' });
      expect(save).not.toHaveAttribute('aria-disabled', 'true');
      await user.click(save);
      expect(client.setLimits).toHaveBeenCalledWith('m-1', { [member]: null });
    },
  );

  it('sends nothing while a limit is no number, and says so at its field', async () => {
    const { client } = renderDialog();
    const user = userEvent.setup();
    const agents = await screen.findByRole('spinbutton', { name: 'Agents' });
    // A browser reads a text that is no number as empty, and tells it so.
    Object.defineProperty(agents, 'validity', { configurable: true, value: { badInput: true } });
    fireEvent.input(agents, { target: { value: '' } });
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(agents);
    await user.keyboard('{Enter}');
    expect(agents).toHaveAccessibleDescription(/Enter a number$/);
    await user.click(save);
    expect(client.setLimits).not.toHaveBeenCalled();
  });

  it.each([
    ['Agents', 30, 304],
    ['Longest session days', null, 4],
    ['Longest session hours', null, 4],
  ])(
    'keeps the focus in "%s" while Enter saves, takes no typing until a refusal',
    async (name, held, typed) => {
      const answer = deferred<PersonLimits>();
      const { client } = renderDialog({ setLimits: vi.fn(() => answer.promise) });
      const user = userEvent.setup();
      const field = await screen.findByRole('spinbutton', { name });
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
    expect(screen.getByRole('spinbutton', { name: 'Agents' })).toHaveValue(null);
  });

  it('drafts a stored lifetime of no whole hours into an input whose step takes it', async () => {
    renderDialog({
      getLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: { ...LIMITS.override, max_lifetime_seconds: 5400 },
      }),
    });
    const dialog = await screen.findByRole('dialog');
    const hours = await within(dialog).findByRole('spinbutton', { name: 'Longest session hours' });
    expect(hours).toHaveValue(1.5);
    expect(hours).toHaveAttribute('step', 'any');
    expect(hours).not.toBeInvalid();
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

  it('shows the default days only while no hours are typed', async () => {
    renderDialog();
    const user = userEvent.setup();
    const days = await screen.findByRole('spinbutton', { name: 'Longest session days' });
    const hours = screen.getByRole('spinbutton', { name: 'Longest session hours' });
    expect(days).toHaveAttribute('placeholder', 'Default: 1 day');
    await user.type(hours, '3');
    expect(days).not.toHaveAttribute('placeholder');
    await user.clear(hours);
    expect(days).toHaveAttribute('placeholder', 'Default: 1 day');
  });

  it("shows a colleague's change to an untouched row, and saves the edited row alone", async () => {
    const { client } = renderDialog({
      getLimits: vi
        .fn()
        .mockResolvedValueOnce(LIMITS)
        .mockResolvedValue({
          ...LIMITS,
          override: { ...LIMITS.override, max_agents: 7, network_reach: 'tools-only' },
        }),
    });
    const user = userEvent.setup();
    await user.type(await screen.findByRole('spinbutton', { name: 'Open sessions' }), '8');
    refocusWindow();
    await waitFor(() => {
      expect(screen.getByRole('spinbutton', { name: 'Agents' })).toHaveValue(7);
    });
    expect(screen.getByRole('combobox', { name: 'Network' })).toHaveTextContent(
      'Platform tools only',
    );
    expect(screen.getByRole('spinbutton', { name: 'Open sessions' })).toHaveValue(8);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', { max_open_sessions: 8 });
    });
  });

  it('reads the limits again after a save that answered an error, and saves the old value back', async () => {
    const { client } = renderDialog({
      getLimits: vi
        .fn()
        .mockResolvedValueOnce(LIMITS)
        .mockResolvedValue({ ...LIMITS, override: { ...LIMITS.override, max_agents: 7 } }),
      setLimits: vi
        .fn()
        .mockRejectedValueOnce(new ApiError('the answer was lost', 502))
        .mockResolvedValue(LIMITS),
    });
    const user = userEvent.setup();
    const agents = await screen.findByRole('spinbutton', { name: 'Agents' });
    await user.clear(agents);
    await user.type(agents, '7{Enter}');
    expect(await screen.findByText('the answer was lost')).toBeInTheDocument();
    await waitFor(() => {
      expect(client.getLimits).toHaveBeenCalledTimes(2);
    });
    await user.clear(agents);
    await user.type(agents, '30{Enter}');
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenLastCalledWith('m-1', { max_agents: 30 });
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

  it('shows the environment reach default as its placeholder', async () => {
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
  });

  it('saves a picked environment reach alone', async () => {
    const { client } = renderDialog();
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('combobox', { name: 'Environment' }));
    await user.click(await screen.findByRole('option', { name: 'Base image only' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        environment_reach: 'base',
      });
    });
  });

  it('clears a stored environment reach with its Use default', async () => {
    const { client } = renderDialog({
      getLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: { ...LIMITS.override, environment_reach: 'base' },
      }),
    });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    await user.click(
      await within(dialog).findByRole('button', { name: 'Use default Environment' }),
    );
    expect(within(dialog).getByRole('combobox', { name: 'Environment' })).toHaveTextContent(
      'Default: Packages and images',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        environment_reach: null,
      });
    });
  });

  it.each([
    ['Agents', 'max_agents must be a positive integer'],
    ['Environment', 'environment_reach must be base or custom'],
    ['Publications', 'max_publications must be a positive integer'],
    ['Apps', 'max_apps must be a positive integer'],
    [
      'Largest version',
      "max_publication_version_bytes must be at most 268435456, the deployment's largest version",
    ],
    ['Publish without going live', 'publish_not_live must be true or false'],
  ])('shows a refusal naming its member under the %s row', async (row, refusal) => {
    const { onSaved } = renderDialog({
      setLimits: vi.fn().mockRejectedValue(new ApiError(refusal, 400)),
    });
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
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows sharing with everyone on by default, and saves it turned off alone', async () => {
    const { client } = renderDialog();
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog');
    const share = await within(dialog).findByRole('checkbox', { name: 'Share with everyone' });
    expect(share).toBeChecked();
    const row = within(dialog).getByRole('group', { name: 'Share with everyone' });
    expect(within(row).getByText('Default: on')).toBeInTheDocument();
    await user.click(share);
    expect(share).not.toBeChecked();
    expect(within(row).queryByText('Default: on')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', { share_with_everyone: false });
    });
  });

  it('clears a stored share switch with its Use default', async () => {
    const { client } = renderDialog({
      getLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: { ...LIMITS.override, share_with_everyone: false },
      }),
    });
    const user = userEvent.setup();
    const share = await screen.findByRole('checkbox', { name: 'Share with everyone' });
    expect(share).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Use default Share with everyone' }));
    expect(share).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', { share_with_everyone: null });
    });
  });

  it('shows the publishing rows after Agents, each with its default and its help', async () => {
    renderDialog();
    const agents = await screen.findByRole('group', { name: 'Agents' });
    const rows = screen.getAllByRole('group');
    const after = rows.slice(rows.indexOf(agents) + 1, rows.indexOf(agents) + 5);
    expect(after).toEqual(
      ['Publications', 'Apps', 'Largest version', 'Publish without going live'].map((name) =>
        screen.getByRole('group', { name }),
      ),
    );
    for (const [name, placeholder] of [
      ['Publications', 'Default: 20'],
      ['Apps', 'Default: 5'],
      ['Largest version', 'Default: 256 MiB'],
    ] as const) {
      expect(screen.getByRole('spinbutton', { name })).toHaveAttribute('placeholder', placeholder);
    }
    expect(screen.getByRole('group', { name: 'Largest version' })).toHaveAccessibleDescription(
      "At most 256 MiB, the deployment's largest version.",
    );
    const notLive = screen.getByRole('group', { name: 'Publish without going live' });
    expect(notLive).toHaveAccessibleDescription(
      'A preview link before visitors see a version. An app gets one test copy, not counted here.',
    );
    expect(within(notLive).getByText('Default: off')).toBeInTheDocument();
    expect(within(notLive).getByRole('checkbox')).not.toBeChecked();
  });

  it('saves the typed publishing limits, the largest version in bytes', async () => {
    const { client } = renderDialog();
    const user = userEvent.setup();
    await user.type(await screen.findByRole('spinbutton', { name: 'Publications' }), '8');
    await user.type(screen.getByRole('spinbutton', { name: 'Apps' }), '2');
    await user.type(screen.getByRole('spinbutton', { name: 'Largest version' }), '1.5');
    await user.click(screen.getByRole('checkbox', { name: 'Publish without going live' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        max_publications: 8,
        max_apps: 2,
        max_publication_version_bytes: 1572864,
        publish_not_live: true,
      });
    });
  });

  it('shows the stored publishing limits, and clears each with its Use default', async () => {
    const { client } = renderDialog({
      getLimits: vi.fn().mockResolvedValue({
        ...LIMITS,
        override: {
          ...LIMITS.override,
          max_publications: 8,
          max_apps: 2,
          max_publication_version_bytes: 134217728,
          publish_not_live: true,
        },
      }),
    });
    const user = userEvent.setup();
    expect(await screen.findByRole('spinbutton', { name: 'Publications' })).toHaveValue(8);
    expect(screen.getByRole('spinbutton', { name: 'Apps' })).toHaveValue(2);
    expect(screen.getByRole('spinbutton', { name: 'Largest version' })).toHaveValue(128);
    const notLive = screen.getByRole('checkbox', { name: 'Publish without going live' });
    expect(notLive).toBeChecked();
    for (const name of ['Publications', 'Apps', 'Largest version', 'Publish without going live']) {
      await user.click(screen.getByRole('button', { name: `Use default ${name}` }));
    }
    expect(notLive).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(client.setLimits).toHaveBeenCalledWith('m-1', {
        max_publications: null,
        max_apps: null,
        max_publication_version_bytes: null,
        publish_not_live: null,
      });
    });
  });

  it('closes on Escape without saving', async () => {
    const { client, onClose } = renderDialog();
    await screen.findByRole('spinbutton', { name: 'Agents' });
    await userEvent.setup().keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(client.setLimits).not.toHaveBeenCalled();
  });

  it.each(['Agents', 'Longest session days', 'Longest session hours'])(
    'keeps the focus in "%s" while Enter saves, and saves once',
    async (name) => {
      const save = deferred<never>();
      const setLimits = vi.fn(() => save.promise);
      renderDialog({ setLimits });
      const user = userEvent.setup();
      const dialog = await screen.findByRole('dialog');
      const field = await within(dialog).findByRole('spinbutton', { name });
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
    },
  );
});
