import type { ApiClient } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { BackupTab } from './BackupTab';
import { fullProjection, renderWithProviders } from './test-utils';
import { useBackupImport } from './use-backup-import';

const BACKUP = { version: 1, created_at: '2026-07-05T00:00:00Z', sections: { records: {} } };

function BackupTabOnPage(): ReactNode {
  return <BackupTab readOnly={false} backupImport={useBackupImport()} />;
}

async function renderTab() {
  const user = userEvent.setup();
  const importBackup = vi.fn().mockResolvedValue({ ok: true, sections: {} });
  const client = {
    listBackupSections: vi.fn().mockResolvedValue([{ name: 'records', secret: false }]),
    importBackup,
  } as unknown as ApiClient;
  renderWithProviders(<BackupTabOnPage />, { client, projection: fullProjection() });
  const input = await screen.findByLabelText('Backup file');
  const pickFile = async (name: string): Promise<void> => {
    await user.upload(
      input,
      new File([JSON.stringify(BACKUP)], name, { type: 'application/json' }),
    );
    await screen.findByRole('button', { name: 'Import selected' });
  };
  return { user, importBackup, pickFile };
}

const keep = () => screen.getByRole('radio', { name: 'Keep what is here' });
const overwrite = () => screen.getByRole('radio', { name: 'Overwrite it with the backup' });

describe('BackupTab — what a restore does with what is already here', () => {
  it('asks once a file is picked, keeping what is here first and chosen', async () => {
    const { pickFile } = await renderTab();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    await pickFile('backup.json');
    const group = screen.getByRole('radiogroup', {
      name: 'If something in the backup is already here',
    });
    expect(within(group).getAllByRole('radio')).toEqual([keep(), overwrite()]);
    expect(keep()).toBeChecked();
    expect(overwrite()).not.toBeChecked();
  });

  it('sends skip when nothing is touched', async () => {
    const { user, importBackup, pickFile } = await renderTab();
    await pickFile('backup.json');
    await user.click(screen.getByRole('button', { name: 'Import selected' }));
    await waitFor(() => {
      expect(importBackup).toHaveBeenCalledWith({
        document: BACKUP,
        sections: ['records'],
        mode: 'skip',
      });
    });
  });

  it('sends overwrite when it is chosen', async () => {
    const { user, importBackup, pickFile } = await renderTab();
    await pickFile('backup.json');
    await user.click(overwrite());
    await user.click(screen.getByRole('button', { name: 'Import selected' }));
    await waitFor(() => {
      expect(importBackup).toHaveBeenCalledWith({
        document: BACKUP,
        sections: ['records'],
        mode: 'overwrite',
      });
    });
  });

  it('goes back to keeping what is here at each new file', async () => {
    const { user, pickFile } = await renderTab();
    await pickFile('first.json');
    await user.click(overwrite());
    expect(overwrite()).toBeChecked();
    await pickFile('second.json');
    await waitFor(() => {
      expect(keep()).toBeChecked();
    });
    expect(overwrite()).not.toBeChecked();
  });
});
