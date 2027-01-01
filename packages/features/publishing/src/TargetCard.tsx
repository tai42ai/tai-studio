/** What a page kind's publication shows, in the kind's own words. */
import { Field, TextInput } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { PageCard } from './PageCard';

export interface TargetCardProps {
  /** The kind's help; absent for a kind the deployment has no more. */
  readonly help: string | undefined;
  readonly target: string;
  readonly onTargetChange: (target: string) => void;
  readonly error: string | undefined;
  readonly readOnly: boolean;
  /** The settings form an Enter in the field submits. */
  readonly formId: string;
}

export function TargetCard({
  help,
  target,
  onTargetChange,
  error,
  readOnly,
  formId,
}: TargetCardProps): ReactNode {
  return (
    <PageCard title="Target">
      <Field label="Target" description={help} error={error}>
        <TextInput
          value={target}
          readOnly={readOnly}
          form={formId}
          onChange={(event) => {
            onTargetChange(event.target.value);
          }}
        />
      </Field>
    </PageCard>
  );
}
