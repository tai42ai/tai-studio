/**
 * The Consumers tab: each holder is its summary, a link to where it lives where its kind has
 * one; the holders of a kind the caller may not read are one count line with no link; no holder
 * shows the empty line; a refused read is a muted line; a 501 shows FeatureDisabled.
 */
import { ApiError, type ReferenceHolder, type StateDetail } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ConsumersTab } from './ConsumersTab';
import { renderWithProviders } from './test-utils';

const state = {
  name: 'profile',
  description: '',
  schema: {},
  subject_kinds: ['person'],
  default_subject_kind: 'person',
  retention_days: null,
  attachments: [],
} as unknown as StateDetail;

function holder(over: Partial<ReferenceHolder>): ReferenceHolder {
  return {
    kind: 'hook',
    tag: 'hooks',
    name: 'notify',
    locator: {},
    summary: "hook 'notify' binds state 'profile'",
    owned_kind: null,
    ...over,
  };
}

const REFUSED = /^Reading what holds this state is outside your access/;

describe('ConsumersTab', () => {
  it('draws each holder as its summary alone, linked to the screen of its kind', async () => {
    const user = userEvent.setup({ delay: null });
    const preset = "preset 'daily_note' runs 'state_read' with state 'profile'";
    const { navigate } = renderWithProviders(<ConsumersTab state={state} />, {
      client: {
        stateConsumers: vi
          .fn()
          .mockResolvedValue([
            holder({}),
            holder({ kind: 'preset', tag: 'presets', name: 'daily_note', summary: preset }),
          ]),
      },
    });
    const list = await screen.findByRole('list', { name: 'Holders of profile' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(["hook 'notify' binds state 'profile'", preset]);
    await user.click(
      within(list).getByRole('link', { name: "hook 'notify' binds state 'profile'" }),
    );
    expect(navigate).toHaveBeenLastCalledWith('hooks', { hook: 'notify' });
    await user.click(within(list).getByRole('link', { name: preset }));
    expect(navigate).toHaveBeenLastCalledWith('presets', { preset: 'daily_note' });
  });

  it('follows a holder link from the keyboard', async () => {
    const user = userEvent.setup({ delay: null });
    const { navigate } = renderWithProviders(<ConsumersTab state={state} />, {
      client: { stateConsumers: vi.fn().mockResolvedValue([holder({})]) },
    });
    const link = await screen.findByRole('link', { name: /^hook 'notify'/ });
    link.focus();
    await user.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledWith('hooks', { hook: 'notify' });
  });

  it("opens a plugin kind's holder on the page its plugin registered, at the holder's place", async () => {
    const user = userEvent.setup({ delay: null });
    const summary = "report 'greeter' step 'ask' binds state 'profile'";
    const { navigatePlugin } = renderWithProviders(<ConsumersTab state={state} />, {
      client: {
        stateConsumers: vi.fn().mockResolvedValue([
          holder({
            kind: 'report step',
            tag: 'reports',
            name: 'greeter',
            locator: { step: 'ask' },
            summary,
          }),
        ]),
      },
      resolveHolderLink: ({ name, locator }) => ({
        pluginId: 'tai42_acme_plugin',
        pagePath: 'reports',
        search: { report: name, step: String(locator.step) },
      }),
    });
    await user.click(await screen.findByRole('link', { name: summary }));
    expect(navigatePlugin).toHaveBeenCalledWith('tai42_acme_plugin', 'reports', undefined, {
      report: 'greeter',
      step: 'ask',
    });
  });

  it('shows the holders of a kind the caller may not read as one count line, with no link', async () => {
    renderWithProviders(<ConsumersTab state={state} />, {
      client: {
        stateConsumers: vi.fn().mockResolvedValue([
          holder({
            kind: 'preset',
            tag: 'presets',
            name: 'presets',
            locator: { count: 2 },
            summary: 'preset: 2 you may not read',
          }),
        ]),
      },
    });
    expect(await screen.findByText('preset: 2 you may not read')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('says so when nothing holds the state', async () => {
    renderWithProviders(<ConsumersTab state={state} />, {
      client: { stateConsumers: vi.fn().mockResolvedValue([]) },
    });
    expect(await screen.findByText('Nothing holds this state.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('a 501 shows FeatureDisabled', async () => {
    renderWithProviders(<ConsumersTab state={state} />, {
      client: {
        stateConsumers: vi.fn().mockRejectedValue(new ApiError('no store', 501)),
      },
    });
    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
  });

  it('a refused read is a muted line, with no error and no Retry', async () => {
    renderWithProviders(<ConsumersTab state={state} />, {
      client: { stateConsumers: vi.fn().mockRejectedValue(new ApiError('forbidden', 403)) },
    });
    expect(await screen.findByText(REFUSED)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it("a re-read refused after the list was drawn takes the list's place, with no failed re-read line", async () => {
    renderWithProviders(<ConsumersTab state={state} />, {
      client: {
        stateConsumers: vi
          .fn()
          .mockResolvedValueOnce([holder({})])
          .mockRejectedValue(new ApiError('forbidden', 403)),
      },
    });
    await screen.findByRole('list');
    refocusWindow();
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/^Could not refresh/)).not.toBeInTheDocument();
  });

  it('a failed read is an error with a Retry that reads again', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<ConsumersTab state={state} />, {
      client: {
        stateConsumers: vi
          .fn()
          .mockRejectedValueOnce(new Error('consumers down'))
          .mockResolvedValue([holder({})]),
      },
    });
    expect(await screen.findByText('consumers down')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('list')).toBeInTheDocument();
  });
});
