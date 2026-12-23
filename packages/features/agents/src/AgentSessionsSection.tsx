/** The editor's *Sessions* section: whether a session of the agent keeps running between turns by default. */
import { Checkbox } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { EditorSection } from './EditorSection';

export interface AgentSessionsSectionProps {
  readonly keepRunning: boolean;
  readonly onChange: (keepRunning: boolean) => void;
  readonly disabled: boolean;
}

export function AgentSessionsSection({
  keepRunning,
  onChange,
  disabled,
}: AgentSessionsSectionProps): ReactNode {
  return (
    <EditorSection id="agent-sessions" title="Sessions">
      <Checkbox
        label="Keep running between turns by default"
        checked={keepRunning}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </EditorSection>
  );
}
