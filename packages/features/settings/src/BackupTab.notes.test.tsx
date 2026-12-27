import type { ApiClient } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { BackupTab } from './BackupTab';
import { fullProjection, renderWithProviders } from './test-utils';
import { useBackupImport } from './use-backup-import';

function BackupTabOnPage(): ReactNode {
  return <BackupTab readOnly={false} backupImport={useBackupImport()} />;
}

function section(errors: string[], notes: string[]) {
  return {
    created: 0,
    updated: 1,
    skipped: 0,
    errors,
    notes,
    details: {},
    fanout: null,
    recycle: null,
    awaiting_respawn: [],
    roll_deferred: false,
    roll_deferred_to: null,
    span_release_error: null,
  };
}

describe('BackupTab — the notes of a restore', () => {
  it("lists each section's notes in their own column, tinting no row", async () => {
    const user = userEvent.setup();
    const client = {
      listBackupSections: vi.fn().mockResolvedValue([{ name: 'records', secret: false }]),
      importBackup: vi.fn().mockResolvedValue({
        ok: true,
        sections: {
          records: section([], ['first <b>line</b>', 'second line']),
          manifest: section([], []),
        },
      }),
    } as unknown as ApiClient;
    renderWithProviders(<BackupTabOnPage />, { client, projection: fullProjection() });

    const document_ = { version: 1, created_at: 'now', sections: { records: {}, manifest: {} } };
    await user.upload(
      await screen.findByLabelText('Backup file'),
      new File([JSON.stringify(document_)], 'backup.json', { type: 'application/json' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));

    const noted = await screen.findByTestId('report-row-records');
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Section',
      'Created',
      'Updated',
      'Skipped',
      'Errors',
      'Notes',
    ]);
    const cells = within(noted).getAllByRole('cell');
    expect(cells[4]).toHaveTextContent('—');
    expect(cells[5]).toHaveTextContent('first <b>line</b>second line');
    expect(within(noted).getAllByRole('listitem')).toHaveLength(2);
    expect(noted.style.background).toBe('');
    const silent = within(screen.getByTestId('report-row-manifest')).getAllByRole('cell');
    expect(silent[5]).toHaveTextContent('—');
  });
});
