/**
 * What to restore of a picked backup file: its sections, all chosen at first, and whether a
 * record already here is kept (chosen at first) or overwritten.
 */
import type { schemas } from '@tai42/api-client';
import { Button, Checkbox, RadioGroup } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { checklistStyle, headingStyle } from './backup-styles';
import type { BackupImport } from './use-backup-import';

/** A picked backup file: its document as read, and the names of its sections. */
export interface PickedBackup {
  readonly document: unknown;
  readonly sections: readonly string[];
}

const IMPORT_MODES: readonly {
  readonly value: schemas.BackupImportMode;
  readonly label: string;
}[] = [
  { value: 'skip', label: 'Keep what is here' },
  { value: 'overwrite', label: 'Overwrite it with the backup' },
];

export function BackupRestoreForm({
  backup,
  backupImport,
}: {
  readonly backup: PickedBackup;
  readonly backupImport: BackupImport;
}): ReactNode {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(backup.sections));
  const [mode, setMode] = useState<schemas.BackupImportMode>('skip');

  const toggle = (name: string, next: boolean): void => {
    setSelected((current) => {
      const updated = new Set(current);
      if (next) updated.add(name);
      else updated.delete(name);
      return updated;
    });
  };

  return (
    <div style={{ marginTop: 'var(--tai-space-4)' }}>
      <h4 style={headingStyle}>Sections to restore</h4>
      <div style={checklistStyle}>
        {backup.sections.map((name) => (
          <Checkbox
            key={name}
            label={name}
            checked={selected.has(name)}
            onCheckedChange={(next) => {
              toggle(name, next);
            }}
          />
        ))}
      </div>
      <div style={checklistStyle}>
        <RadioGroup
          label="If something in the backup is already here"
          value={mode}
          onValueChange={(next) => {
            setMode(next as schemas.BackupImportMode);
          }}
          options={IMPORT_MODES}
        />
      </div>
      <Button
        type="button"
        variant="danger"
        disabled={selected.size === 0}
        onClick={() => {
          backupImport.mutate({ document: backup.document, sections: [...selected], mode });
        }}
      >
        Import selected
      </Button>
    </div>
  );
}
