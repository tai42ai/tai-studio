/**
 * The backup import the settings page holds: its dialog shows the run and the API keys it
 * minted, the Backup tab its refusal and its report, which outlive a tab switch.
 */
import type { BackupImportReport } from '@tai42/api-client';
import { useApi } from '@tai42/studio-sdk';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';

/** What an import sends: the picked document and the sections of it to restore. */
interface BackupImportRequest {
  readonly document: unknown;
  readonly sections: string[];
}

export type BackupImport = UseMutationResult<BackupImportReport, Error, BackupImportRequest>;

export function useBackupImport(): BackupImport {
  const api = useApi();
  return useMutation({ mutationFn: (body: BackupImportRequest) => api.importBackup(body) });
}
