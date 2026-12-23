/**
 * The open dialog's "Keep running between turns" box. While no value is known to apply it is
 * disabled and drawn as neither on nor off.
 */
import type { AgentTemplateVersion } from '@tai42/api-client';
import { Checkbox, ErrorState } from '@tai42/studio-sdk';
import { type KeyboardEvent, type ReactNode, useId } from 'react';

import type { OpeningRead } from './use-opening-read';

export interface KeepRunningFieldProps {
  /** `undefined` while no value is known to apply. */
  readonly value: boolean | undefined;
  readonly onChange: (keepRunning: boolean) => void;
  /** The read the untouched value comes from. */
  readonly versionRead: OpeningRead<AgentTemplateVersion>;
}

/** A checkbox takes no Enter of its own, so the field's Enter submits the form. */
function submitOnEnter(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.key !== 'Enter') return;
  if (!(event.target instanceof HTMLElement) || event.target.role !== 'checkbox') return;
  event.target.closest('form')?.requestSubmit();
}

export function KeepRunningField({
  value,
  onChange,
  versionRead,
}: KeepRunningFieldProps): ReactNode {
  const helpId = useId();
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- the box inside owns the focus; the wrapper only hears its Enter
    <div className="tai-stack tai-stack-2" onKeyDown={submitOnEnter}>
      <Checkbox
        label="Keep running between turns"
        checked={value ?? 'indeterminate'}
        onCheckedChange={onChange}
        disabled={value === undefined}
        aria-describedby={helpId}
      />
      <p id={helpId} className="tai-field-hint" style={{ margin: 0 }}>
        The agent&apos;s engine stays up while the session is idle, until its idle shutdown.
      </p>
      {value === undefined && versionRead.status === 'failed' ? (
        <ErrorState message={versionRead.message} onRetry={versionRead.retry} />
      ) : null}
    </div>
  );
}
