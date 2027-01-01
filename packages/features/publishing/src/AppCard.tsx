/** An app's two lanes and the sandbox profile they run under. */
import { SandboxProfilePicker, sandboxProfilesQuery, useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { AppLanes } from './AppLanes';
import { PageCard } from './PageCard';

export interface AppCardProps {
  readonly name: string;
  /** The profile's name; `null` for the deployment's default. */
  readonly sandboxProfile: string | null;
  readonly onSandboxProfileChange: (sandboxProfile: string | null) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

export function AppCard({
  name,
  sandboxProfile,
  onSandboxProfileChange,
  error,
  disabled,
}: AppCardProps): ReactNode {
  const api = useApi();
  const profiles = useQuery(sandboxProfilesQuery(api));
  return (
    <PageCard title="App">
      <AppLanes name={name} />
      <SandboxProfilePicker
        query={profiles}
        value={sandboxProfile}
        onValueChange={onSandboxProfileChange}
        description="The app's sandboxes run with these limits and sleep after their idle time."
        error={error}
        disabled={disabled}
      />
      <p style={{ margin: 0 }}>
        The folder is replaced at every new version; the app keeps its data outside it, in
        /workspace/data or in its home. Nothing the app keeps in its sandboxes is in a backup: a
        restored server starts the app with its files and without what it saved.
      </p>
    </PageCard>
  );
}
