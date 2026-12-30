/**
 * The editor's *Sessions* section: whether a session of the agent keeps running between turns by
 * default, and how long an ended one is kept.
 */
import { Checkbox, Field, NumberInput } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { EditorSection } from './EditorSection';

export interface AgentSessionsSectionProps {
  readonly keepRunning: boolean;
  readonly onKeepRunningChange: (keepRunning: boolean) => void;
  /** The seconds as typed; empty for the deployment's retention. */
  readonly retentionSeconds: string;
  readonly onRetentionSecondsChange: (retentionSeconds: string) => void;
  readonly retentionError: string | undefined;
  readonly disabled: boolean;
}

export function AgentSessionsSection({
  keepRunning,
  onKeepRunningChange,
  retentionSeconds,
  onRetentionSecondsChange,
  retentionError,
  disabled,
}: AgentSessionsSectionProps): ReactNode {
  return (
    <EditorSection id="agent-sessions" title="Sessions">
      <Checkbox
        label="Keep running between turns by default"
        checked={keepRunning}
        disabled={disabled}
        onCheckedChange={onKeepRunningChange}
      />
      <Field
        label="Keep an ended session for (seconds)"
        description="Blank uses the deployment's retention. After that time an ended session is removed."
        error={retentionError}
      >
        <NumberInput
          value={retentionSeconds}
          min={1}
          disabled={disabled}
          onChange={(event) => {
            onRetentionSecondsChange(event.target.value);
          }}
        />
      </Field>
    </EditorSection>
  );
}
