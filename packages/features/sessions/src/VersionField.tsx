/** The open dialog's Version field: the chosen agent's versions, newest first. */
import type { AgentTemplateVersion } from '@tai42/api-client';
import { ErrorState, Field, Select, Skeleton } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { OpeningRead } from './use-opening-read';

export interface VersionFieldProps {
  /** Newest first. */
  readonly versions: OpeningRead<readonly AgentTemplateVersion[]>;
  readonly value: number | undefined;
  readonly onChange: (version: number) => void;
}

function versionLabel({ version, tags }: AgentTemplateVersion, newest: boolean): string {
  return [
    `v${String(version)}`,
    ...(newest ? ['(newest)'] : []),
    ...(tags.length > 0 ? [`(${tags.join(', ')})`] : []),
  ].join(' ');
}

export function VersionField({ versions, value, onChange }: VersionFieldProps): ReactNode {
  if (versions.status !== 'landed') {
    return (
      <Field label="Version" group>
        {versions.status === 'failed' ? (
          <ErrorState message={versions.message} onRetry={versions.retry} />
        ) : (
          <Skeleton height={36} />
        )}
      </Field>
    );
  }
  return (
    <Field label="Version">
      <Select
        options={versions.data.map((entry, index) => ({
          value: String(entry.version),
          label: versionLabel(entry, index === 0),
        }))}
        value={value === undefined ? '' : String(value)}
        onValueChange={(next) => {
          onChange(Number(next));
        }}
      />
    </Field>
  );
}
