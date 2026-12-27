/**
 * The settings page's backup import: its dialog holds the page while it runs and over the API keys
 * it minted until Done; the Backup tab then shows its report, or its refusal.
 */
import { ApiError, schemas } from '@tai42/api-client';
import { heldWrite } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SettingsPage } from './SettingsPage';
import { pageClient } from './test-settings-page';
import { fullProjection, renderWithProviders } from './test-utils';

const BACKUP = { version: 1, created_at: '2026-07-05T00:00:00Z', sections: { manifest: {} } };

/** An access-control restore's report, as the server sends it, with the keys it minted. */
const reportOf = (...newApiKeys: { user_id: string; description: string; api_key: string }[]) =>
  schemas.backupImportReport.parse({
    ok: true,
    sections: {
      access_control: {
        created: 1,
        updated: 0,
        skipped: 0,
        errors: [],
        notes: [],
        details: { skipped_existing: 0, new_api_keys: newApiKeys },
        fanout: null,
        recycle: null,
        span_release_error: null,
        roll_deferred: false,
        roll_deferred_to: null,
        awaiting_respawn: [],
      },
    },
  });
const MINTED = { user_id: 'svc-alpha', description: 'Relay key', api_key: 'sk-restored' };

const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });

/** Send an import from the Backup tab; `running` is its dialog. */
async function startImport() {
  const held = heldWrite();
  renderWithProviders(<SettingsPage search={{}} />, {
    client: pageClient({
      listBackupSections: vi.fn(() => Promise.resolve([{ name: 'manifest', secret: false }])),
      importBackup: held.write,
    }),
    projection: fullProjection(),
  });
  await user.click(await screen.findByRole('tab', { name: 'Backup' }));
  await user.upload(
    await screen.findByLabelText('Backup file'),
    new File([JSON.stringify(BACKUP)], 'backup.json', { type: 'application/json' }),
  );
  await user.click(await screen.findByRole('button', { name: 'Import selected' }));
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledTimes(1);
  });
  return held;
}

describe('SettingsPage: a backup import', () => {
  it('holds the page while it runs', async () => {
    await startImport();
    const dialog = screen.getByRole('dialog', { name: 'Importing backup' });
    expect(within(dialog).getByRole('status', { name: 'Importing' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Importing backup' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Profiles' })).toBeNull();
  });

  it('shows the keys it minted until Done, then its report on the tab', async () => {
    const { land } = await startImport();
    await land(reportOf(MINTED));
    const dialog = within(screen.getByRole('dialog', { name: 'API keys created' }));
    expect(
      dialog.getByText(
        'New API keys were minted during restore — copy them now, they cannot be retrieved again.',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText('svc-alpha — Relay key')).toBeInTheDocument();
    expect(dialog.getByText('sk-restored')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByText('sk-restored')).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('sk-restored')).toBeNull();
    expect(screen.getByTestId('report-row-access_control')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import selected' })).toHaveFocus();
  });

  it('closes on a report without keys, which the tab shows', async () => {
    const { land } = await startImport();
    await land(reportOf());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('report-row-access_control')).toBeInTheDocument();
  });

  it('closes on a refusal, which the tab shows', async () => {
    const { refuse } = await startImport();
    await refuse(new ApiError('the store is read-only', 409));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('the store is read-only')).toBeInTheDocument();
  });
});
