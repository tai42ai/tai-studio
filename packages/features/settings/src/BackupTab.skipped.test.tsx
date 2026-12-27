import { type ApiClient, schemas } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { BackupTab } from './BackupTab';
import { fullProjection, renderWithProviders } from './test-utils';
import { useBackupImport } from './use-backup-import';

const BACKUP = { version: 1, created_at: 'now', sections: { storage: {} } };

function BackupTabOnPage(): ReactNode {
  return <BackupTab readOnly={false} backupImport={useBackupImport()} />;
}

/** The Skipped cell of a section's row, after an import the server answered with these reports. */
async function skippedCells(sections: Record<string, unknown>) {
  const user = userEvent.setup();
  const client = {
    listBackupSections: vi.fn().mockResolvedValue([{ name: 'storage', secret: false }]),
    importBackup: vi
      .fn()
      .mockResolvedValue(schemas.backupImportReport.parse({ ok: true, sections })),
  } as unknown as ApiClient;
  renderWithProviders(<BackupTabOnPage />, { client, projection: fullProjection() });
  await user.upload(
    await screen.findByLabelText('Backup file'),
    new File([JSON.stringify(BACKUP)], 'backup.json', { type: 'application/json' }),
  );
  await user.click(await screen.findByRole('button', { name: 'Import selected' }));
  await screen.findByRole('columnheader', { name: 'Skipped' });
  return (name: string) =>
    within(screen.getByTestId(`report-row-${name}`)).getAllByRole('cell')[3]?.textContent;
}

describe('BackupTab — the Skipped count of a restore', () => {
  it('counts the records kept with the ones refused', async () => {
    const skipped = await skippedCells({
      access_control: { details: { skipped_existing: 4, new_api_keys: [] } },
      webhooks: {
        skipped: 1,
        errors: ["hook 'relay': refused"],
        details: {
          skipped_existing: 2,
          not_restored_links: [{ name: 'alerts', reason: 'expired' }],
        },
      },
    });
    expect(skipped('access_control')).toBe('4');
    expect(skipped('webhooks')).toBe('3');
  });

  it('adds up the kinds of a section that counts each kind on its own', async () => {
    const skipped = await skippedCells({
      states: {
        created: 1,
        skipped: 1,
        errors: ["records for state 'notes': refused"],
        details: {
          templates: { created: 0, updated: 0, skipped_existing: 1, failed: 0 },
          declarations: { created: 0, updated: 0, skipped_existing: 2, failed: 0 },
          attachments: { created: 0, updated: 0, skipped_existing: 0, failed: 0 },
          aliases: { restored: 0, skipped_existing: 3, failed: 0 },
          records: { restored: 1, skipped_existing: 5, failed: 1 },
        },
      },
      jq_library: { details: { files: { created: 0, updated: 0, skipped_existing: 6 } } },
    });
    expect(skipped('states')).toBe('12');
    expect(skipped('jq_library')).toBe('6');
  });

  it('shows the refused alone where a section counts no kept record', async () => {
    const skipped = await skippedCells({
      env: { updated: 1 },
      plugin_records: { skipped: 2, errors: ['first', 'second'] },
    });
    expect(skipped('env')).toBe('0');
    expect(skipped('plugin_records')).toBe('2');
  });
});
