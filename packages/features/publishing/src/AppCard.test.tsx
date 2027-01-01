import type { PublicationAppLane } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { sandboxProfile } from '@tai42/test-support';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AppCard } from './AppCard';
import { renderWithProviders } from './test-utils';

const EMPTY_LANE: PublicationAppLane = {
  state: 'nothing published',
  version: null,
  held_version: null,
  held_profile: null,
  started_at: null,
  start_error: null,
  start_output: null,
};

describe('AppCard', () => {
  it('shows the lanes, the profile they run under and what no backup holds', async () => {
    const onSandboxProfileChange = vi.fn();
    renderWithProviders(
      <FailedRefreshBoundary noun="publication">
        <AppCard
          name="board"
          sandboxProfile={null}
          onSandboxProfileChange={onSandboxProfileChange}
          error={undefined}
          disabled={false}
        />
      </FailedRefreshBoundary>,
      {
        client: {
          getPublicationApp: () =>
            Promise.resolve({ live: EMPTY_LANE, test: EMPTY_LANE, sandbox_profile: null }),
          listSandboxProfiles: () => Promise.resolve({ items: [sandboxProfile()] }),
        },
      },
    );
    expect(await screen.findByRole('group', { name: 'Live:' })).toBeVisible();
    expect(
      screen.getByText(
        'The folder is replaced at every new version; the app keeps its data outside it, in /workspace/data or in its home. Nothing the app keeps in its sandboxes is in a backup: a restored server starts the app with its files and without what it saved.',
      ),
    ).toBeVisible();
    const profile = screen.getByRole('combobox', { name: 'Sandbox profile' });
    expect(profile).toHaveAccessibleDescription(
      "The app's sandboxes run with these limits and sleep after their idle time.",
    );
    await vi.waitFor(() => {
      expect(profile).toBeEnabled();
    });
    await userEvent.click(profile);
    await userEvent.click(screen.getByRole('option', { name: /^small/ }));
    expect(onSandboxProfileChange).toHaveBeenCalledWith('small');
  });
});
