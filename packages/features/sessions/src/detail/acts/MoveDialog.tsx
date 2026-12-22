/**
 * The move of a session to another version of its agent. The active version is chosen already
 * where the session is not on it; else the person chooses one.
 */
import type { AgentTemplateVersion } from '@tai42/api-client';
import { Field, FormDialog, type RefreshableRead, Select } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

function versionLabel({ version, is_current }: AgentTemplateVersion, sessionOn: number): string {
  const marks = [
    ...(version === sessionOn ? ['current'] : []),
    ...(is_current ? ['active'] : []),
  ].join(', ');
  return `v${String(version)}${marks === '' ? '' : ` (${marks})`}`;
}

export interface MoveDialogProps {
  /** The version the session is on. */
  readonly sessionOn: number;
  readonly versions: readonly AgentTemplateVersion[];
  readonly read: RefreshableRead;
  /** Rejects with its refusal. */
  readonly write: (version: number) => Promise<void>;
  readonly onClose: () => void;
}

export function MoveDialog({
  sessionOn,
  versions,
  read,
  write,
  onClose,
}: MoveDialogProps): ReactNode {
  const [picked, setPicked] = useState<number | undefined>(undefined);
  const active = versions.find((entry) => entry.is_current)?.version;
  const asked = picked ?? active;
  const chosen = asked === sessionOn ? undefined : asked;

  return (
    <FormDialog
      title="Move to a version"
      submitLabel="Move"
      pendingLabel="Moving"
      errorScope="move to a version"
      submitDisabled={chosen === undefined}
      refreshNoun="versions"
      refreshReads={[read]}
      onSubmit={async () => {
        if (chosen !== undefined) await write(chosen);
      }}
      onClose={onClose}
    >
      <div className="tai-stack">
        <Field label="Version">
          <Select
            options={[...versions]
              .sort((a, b) => b.version - a.version)
              .map((entry) => ({
                value: String(entry.version),
                label: versionLabel(entry, sessionOn),
                disabled: entry.version === sessionOn,
              }))}
            value={chosen === undefined ? '' : String(chosen)}
            onValueChange={(next) => {
              setPicked(Number(next));
            }}
          />
        </Field>
        <p className="tai-muted" style={{ margin: 0 }}>
          The sandbox starts again in the chosen version&apos;s environment, with that
          version&apos;s instructions and skills. The workspace&apos;s other files and the home
          stay.
        </p>
      </div>
    </FormDialog>
  );
}
