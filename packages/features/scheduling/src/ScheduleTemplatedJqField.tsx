/**
 * One templated-text door jq field for the add-schedule dialog, authored inline
 * through a `JqField` (a resting input with an always-present visual-editor door)
 * with an optional stored-template picker gated on a storage backend. Mirrors the
 * hooks feature's inline jq field; the add-schedule dialog is throwaway (it closes
 * on success), so it needs no reset token.
 */
import type { JqFieldDeclaration } from '@tai42/jq-studio';
import { JqField } from '@tai42/jq-studio';
import { TemplatedJqField, type TemplatedJqFieldProps } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export interface ScheduleTemplatedJqFieldProps extends Omit<TemplatedJqFieldProps, 'renderJq'> {
  readonly declaration: JqFieldDeclaration;
}

export function ScheduleTemplatedJqField({
  declaration,
  ...field
}: ScheduleTemplatedJqFieldProps): ReactNode {
  return (
    <TemplatedJqField
      {...field}
      renderJq={(inline) => <JqField {...inline} shape={declaration.shape} multiline={false} />}
    />
  );
}
