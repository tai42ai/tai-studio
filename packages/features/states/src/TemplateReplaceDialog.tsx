/**
 * The name-clash Replace confirm shared by the states and state-template upload doors. It says
 * what happens to the template's jq file: an uploaded one replaces it; with none uploaded the
 * stored one is kept unless the operator ticks `Remove its jq file`. Owns the in-dialog
 * busy/error state so a failed replace renders in place rather than closing.
 */
import { ConfirmDialog } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import type { PendingTemplateReplace } from './state-template-upload';

export interface TemplateReplaceDialogProps {
  readonly pending: PendingTemplateReplace;
  readonly onClose: () => void;
  /** Run the replace. `jq` follows `StateTemplateUpload.jq`: the uploaded file's text, `null`
   * to remove the stored file, omitted to keep it. */
  readonly onReplace: (jq: string | null | undefined) => Promise<void>;
}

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
      <p>
        The uploaded <span style={MONO}>{pending.jq.fileName}</span>{' '}
        {pending.storedJq ? 'replaces its jq file.' : 'becomes its jq file.'}
      </p>
    );
  }
  if (!pending.storedJq) return null;
  return (
    <>
      <p>
        {removeJq
          ? 'Its jq file is removed; the replace is refused while a program still calls its defs.'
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
}: TemplateReplaceDialogProps): ReactNode {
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
      isPending={busy}
      failure={{ error, scope: 'replace template' }}
      onConfirm={() => {
        setBusy(true);
        setError(null);
        onReplace(jq).catch((err: unknown) => {
          setError(err);
          setBusy(false);
        });
      }}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div style={{ overflowWrap: 'anywhere' }}>
        <p>
          A template named <strong>{pending.name}</strong> exists. Replacing it rewrites the
          document; attached states keep their values and are re-validated.
        </p>
        <JqFileNote pending={pending} removeJq={removeJq} onRemoveJqChange={setRemoveJq} />
      </div>
    </ConfirmDialog>
  );
}
