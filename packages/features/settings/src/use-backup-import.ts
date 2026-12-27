/**
 * The backup import the settings page holds: its dialog shows the run and the API keys it
 * minted, the Backup tab its refusal and its report, which outlive a tab switch.
 */
import type { BackupImportReport, schemas } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';

/** What an import sends: the picked document, the sections of it to restore, and what to do
 *  with a record that is already here. */
interface BackupImportRequest {
  readonly document: unknown;
  readonly sections: string[];
  readonly mode: schemas.BackupImportMode;
}

export type BackupImport = UseMutationResult<BackupImportReport, Error, BackupImportRequest>;

export function useBackupImport(): BackupImport {
  const api = useApi();
  return useMutation({ mutationFn: (body: BackupImportRequest) => api.importBackup(body) });
}
