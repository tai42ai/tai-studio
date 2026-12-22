/**
 * The settings page's backup import: its run, its refusal and its report, whose API keys are
 * shown only there, are still on the Backup tab after a tab switch.
 */
import { ApiError, schemas } from '@tai42/api-client';
import { heldWrite } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingsPage } from './SettingsPage';
import { pageClient } from './test-settings-page';
import { fullProjection, renderWithProviders } from './test-utils';

const BACKUP = { version: 1, created_at: '2026-07-05T00:00:00Z', sections: { manifest: {} } };

const REPORT = schemas.backupImportReport.parse({
  ok: true,
  sections: {
    access_control: {
      created: 1,
      updated: 0,
      skipped: 0,
      errors: [],
      details: {
        skipped_existing: 0,
        new_api_keys: [{ user_id: 'svc-alpha', description: 'Relay key', api_key: 'sk-restored' }],
      },
      fanout: null,
      recycle: null,
      span_release_error: null,
      roll_deferred: false,
      roll_deferred_to: null,
      awaiting_respawn: [],
    },
  },
});

const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });

async function openTab(tab: string): Promise<void> {
  await user.click(await screen.findByRole('tab', { name: tab }));
}

async function chooseFile(): Promise<void> {
  await user.upload(
    await screen.findByLabelText('Backup file'),
    new File([JSON.stringify(BACKUP)], 'backup.json', { type: 'application/json' }),
  );
}

/** Send an import from the Backup tab, then move to Profiles while it runs. */
async function importThenLeave() {
  const held = heldWrite();
  renderWithProviders(<SettingsPage search={{}} />, {
    client: pageClient({
      listBackupSections: vi.fn(() => Promise.resolve([{ name: 'manifest', secret: false }])),
      importBackup: held.write,
    }),
    projection: fullProjection(),
  });
  await openTab('Backup');
  await chooseFile();
  await user.click(await screen.findByRole('button', { name: 'Import selected' }));
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledTimes(1);
  });
  await openTab('Profiles');
  await screen.findByRole('button', { name: 'New profile' });
  return held;
}

describe('SettingsPage: a backup import left by a tab switch', () => {
  it('is still running on return, then shows the keys it minted until a new file is chosen', async () => {
    const { land } = await importThenLeave();
    await openTab('Backup');
    expect(await screen.findByRole('status', { name: 'Importing' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose backup file' })).toBeDisabled();
    await openTab('Profiles');

    await land(REPORT);
    await openTab('Backup');
    expect(await screen.findByText('sk-restored')).toBeInTheDocument();
    await chooseFile();
    await waitFor(() => {
      expect(screen.queryByText('sk-restored')).toBeNull();
    });
  });

  it('shows its refusal on return', async () => {
    const { refuse } = await importThenLeave();
    await refuse(new ApiError('the store is read-only', 409));
    await openTab('Backup');
    expect(await screen.findByText('the store is read-only')).toBeInTheDocument();
  });
});
