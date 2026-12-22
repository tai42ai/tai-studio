/**
 * Where the focus stands after an api_tools edit, whose success empties the name and so leaves
 * both buttons nothing to press.
 */
import type { ApiClient } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { fullProjection, renderWithProviders } from '../test-utils';
import { ManifestSectionsCard } from './ManifestSectionsCard';

type Applied = Awaited<ReturnType<ApiClient['updateApiTools']>>;

const applied: Applied = {
  status: 'ok',
  env_keys: 0,
  awaiting_respawn: [],
  recycle: null,
  roll_deferred: false,
  roll_deferred_to: null,
  span_release_error: null,
  fanout: { mode: 'local-only', note: 'only this worker reloaded' },
};

describe.each(['Add name', 'Remove name'])('the focus after "%s"', (act) => {
  async function press(write: () => Promise<Applied>) {
    const user = userEvent.setup();
    const updateApiTools = vi.fn(write);
    renderWithProviders(<ManifestSectionsCard />, {
      client: { updateApiTools },
      projection: fullProjection(),
    });
    const name = await screen.findByLabelText('Operation name');
    await user.type(name, 'list_agents');
    const button = screen.getByRole('button', { name: act });
    button.focus();
    await user.keyboard('{Enter}');
    return { user, name, button, updateApiTools };
  }

  it('stays on the button on a success, which takes no press on the emptied name', async () => {
    const { user, name, button, updateApiTools } = await press(() => Promise.resolve(applied));
    await waitFor(() => {
      expect(name).toHaveValue('');
    });
    expect(await screen.findByText('Updated')).toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('disabled');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(updateApiTools).toHaveBeenCalledOnce();
  });

  it('stays on the button on a refusal, the name kept', async () => {
    const { name, button } = await press(() => Promise.reject(new Error('refused')));
    expect(await screen.findByText('refused')).toBeInTheDocument();
    expect(name).toHaveValue('list_agents');
    expect(button).toHaveFocus();
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-disabled');
  });
});
