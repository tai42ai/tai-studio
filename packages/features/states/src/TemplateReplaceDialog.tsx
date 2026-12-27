/**
 * The name-clash Replace confirm shared by the states and state-template upload doors. It says
 * what happens to the template's jq file: an uploaded one replaces it; with none uploaded the
 * stored one is kept unless the operator ticks `Remove its jq file`. A document that narrows an
 * attached state's schema over stored records takes a migration program. Owns the in-dialog
 * busy/error state so a failed replace renders in place rather than closing; one that fails once
 * the dialog is gone is said on the page's write line.
 */
import type { StateMigrationBody } from '@tai42/api-client';
import { ConfirmDialog, useToldOnceGone, type WriteLineEnds } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { MigrationProgramSection } from './MigrationProgramSection';
import type { PendingTemplateReplace } from './state-template-upload';
import { useMigrationProgram } from './useMigrationProgram';

export interface TemplateReplaceDialogProps {
  readonly pending: PendingTemplateReplace;
  readonly onClose: () => void;
  /** Run the replace. `jq` follows `StateTemplateUpload.jq`: the uploaded file's text, `null`
   * to remove the stored file, omitted to keep it. */
  readonly onReplace: (
    jq: string | null | undefined,
    migration: StateMigrationBody | undefined,
  ) => Promise<void>;
  /** The page's write line, told of a refusal once this dialog is gone. */
  readonly writeEnds: WriteLineEnds;
}

const REPLACE = 'replace template';

const MONO = { fontFamily: 'var(--tai-font-mono)' } as const;

function JqFileNote({
  pending,
  removeJq,
  onRemoveJqChange,
}: {
  readonly pending: PendingTemplateReplace;
  readonly removeJq: boolean;
  readonly onRemoveJqChange: (value: boolean) => void;
}): ReactNode {
  if (pending.jq !== undefined) {
    return (
      <p style={{ margin: 0 }}>
        The uploaded <span style={MONO}>{pending.jq.fileName}</span>{' '}
        {pending.storedJq ? 'replaces its jq file.' : 'becomes its jq file.'}
      </p>
    );
  }
  if (!pending.storedJq) return null;
  return (
    <>
      <p style={{ margin: 0 }}>
        {removeJq
          ? 'Its jq file is removed; any other program that still calls its defs fails at its next run.'
          : 'Its jq file is kept.'}
      </p>
      <label style={{ display: 'flex', gap: 'var(--tai-space-2)', alignItems: 'center' }}>
        <input
          type="checkbox"
          checked={removeJq}
          onChange={(event) => {
            onRemoveJqChange(event.target.checked);
          }}
        />
        <span style={{ fontSize: 'var(--tai-text-sm)' }}>Remove its jq file</span>
      </label>
    </>
  );
}

export function TemplateReplaceDialog({
  pending,
  onClose,
  onReplace,
  writeEnds,
}: TemplateReplaceDialogProps): ReactNode {
  const migration = useMigrationProgram();
  const tellOnceGone = useToldOnceGone(writeEnds.failed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [removeJq, setRemoveJq] = useState(false);
  const jq = pending.jq !== undefined ? pending.jq.text : removeJq ? null : undefined;
  return (
    <ConfirmDialog
      title={`Replace template '${pending.name}'?`}
      confirmLabel="Replace template"
      pendingLabel="Replacing"
      cancelLabel="Keep existing"
      confirmVariant="danger"
      cancelDisabled={busy}
      isPending={busy}
      failure={{ error: migration.refused === null ? error : null, scope: REPLACE }}
      onConfirm={() => {
        writeEnds.opened();
        setBusy(true);
        setError(null);
        migration
          .run((body) => onReplace(jq, body))
          .catch((err: unknown) => {
            setError(err);
            setBusy(false);
            tellOnceGone({ error: err, scope: REPLACE, about: `${REPLACE} ${pending.name}` });
          });
      }}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--tai-space-3)',
          overflowWrap: 'anywhere',
        }}
      >
        <p style={{ margin: 0 }}>
          A template named <strong>{pending.name}</strong> exists. Replacing it rewrites the
          document and re-validates the attached states; their records keep their values unless a
          migration program rewrites them.
        </p>
        <JqFileNote pending={pending} removeJq={removeJq} onRemoveJqChange={setRemoveJq} />
        <MigrationProgramSection migration={migration} input="template-subtree" />
      </div>
    </ConfirmDialog>
  );
}
