/** The editor's *Sandbox profile* section: the profile whose limits the agent's sessions run with. */
import { SandboxProfilePicker } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useSandboxProfiles } from './agent-reads';
import { EditorSection } from './EditorSection';

export interface AgentSandboxProfileSectionProps {
  /** The profile's name; `null` for the deployment's default. */
  readonly sandboxProfile: string | null;
  readonly onChange: (sandboxProfile: string | null) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

export function AgentSandboxProfileSection({
  sandboxProfile,
  onChange,
  error,
  disabled,
}: AgentSandboxProfileSectionProps): ReactNode {
  const profiles = useSandboxProfiles();
  return (
    <EditorSection id="agent-sandbox-profile" title="Sandbox profile">
      <SandboxProfilePicker
        query={profiles}
        value={sandboxProfile}
        onValueChange={onChange}
        description="Sessions from this agent run in a sandbox with these limits."
        error={error}
        disabled={disabled}
      />
    </EditorSection>
  );
}
