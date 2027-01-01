/**
 * The dry-run VERDICT surface, shared by the create and save-version dialogs.
 *
 * An INVALID verdict is an answer, not a failure: the server ran the same
 * pre-store check a write would run and said no. It therefore reads as the
 * counterpart of the clean verdict — the same badge line, warn-tinted, with the
 * server's reason verbatim under it — never the crossed-circle error surface,
 * whose headline blames the system for a question the server answered.
 *
 * `role="status"` because the verdict lands asynchronously after the Validate
 * press and is the whole point of that press; polite, since neither verdict
 * interrupts what the author is typing. A request that never REACHED a verdict
 * (a 503) is a real failure and stays loud.
 */
import type { PresetValidation } from '@tai42/api-client';
import { Badge, errorMessage, ErrorState } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

function ValidateVerdict({ valid, error }: PresetValidation): ReactNode {
  return (
    <div role="status" className="tai-stack tai-stack-2">
      <div>
        <Badge variant={valid ? 'success' : 'warning'}>
          {valid ? 'Draft binds cleanly' : 'Draft is invalid'}
        </Badge>
      </div>
      {valid || error === null ? null : (
        <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{error}</p>
      )}
    </div>
  );
}

/** The answer of a dry run: its request's failure, or its verdict once there is one. */
export function DryRunOutcome({
  validate,
}: {
  readonly validate: {
    readonly isError: boolean;
    readonly error: unknown;
    readonly data: PresetValidation | undefined;
  };
}): ReactNode {
  if (validate.isError) return <ErrorState message={errorMessage(validate.error)} />;
  return validate.data === undefined ? null : <ValidateVerdict {...validate.data} />;
}
