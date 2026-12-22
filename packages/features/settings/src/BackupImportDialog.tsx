/**
 * The dialog that holds the settings page while a backup import runs, and over the API keys the
 * import minted until Done: they are shown once, and only here. No keys, or a refusal, and it
 * closes on the answer, which the Backup tab shows.
 */
import type { BackupImportReport } from '@tai42/api-client';
import { Button, CopyField, Dialog, Spinner, useNavigationGuard } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { dialogActionsStyle } from './api-keys-styles';
import { warningStyle } from './backup-styles';
import type { BackupImport } from './use-backup-import';

function mintedKeys(report: BackupImportReport | undefined) {
  return Object.entries(report?.sections ?? {}).flatMap(([name, section]) =>
    (section.details.new_api_keys ?? []).map((key) => ({ section: name, ...key })),
  );
}

export function BackupImportDialog({
  backupImport,
}: {
  readonly backupImport: BackupImport;
}): ReactNode {
  const { isPending, data } = backupImport;
  const [taken, setTaken] = useState<BackupImportReport | undefined>(undefined);
  const keys = data === taken ? [] : mintedKeys(data);
  const held = isPending || keys.length > 0;
  useNavigationGuard(held, () => false);
  if (!held) return null;
  if (isPending) {
    return (
      <Dialog
        title="Importing backup"
        description="Keep this page open until the import ends."
        open
        dismissable={false}
      >
        <Spinner label="Importing" />
      </Dialog>
    );
  }
  return (
    <Dialog title="API keys created" open dismissable={false}>
      <div className="tai-stack">
        <p className="tai-warn-state" style={warningStyle}>
          New API keys were minted during restore — copy them now, they cannot be retrieved again.
        </p>
        {keys.map((key) => (
          <CopyField
            key={`${key.section}-${key.user_id}`}
            value={key.api_key}
            label={`${key.user_id} — ${key.description}`}
            idPrefix={`minted-${key.user_id}`}
          />
        ))}
      </div>
      <div style={dialogActionsStyle}>
        <Button
          type="button"
          variant="primary"
          onClick={() => {
            setTaken(data);
          }}
        >
          Done
        </Button>
      </div>
    </Dialog>
  );
}
