/**
 * One templated-text field whose inline authoring surface is a `JqField` (a resting
 * input with an always-present visual-editor door). The stored-template picker is
 * gated on a storage backend; a fresh `resetToken` remounts the control blank after
 * a successful create.
 */
import type { JqFieldDeclaration } from '@tai42/jq-studio';
import { JqField } from '@tai42/jq-studio';
import { TemplatedJqField, type TemplatedJqFieldProps } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export interface HookTemplatedJqFieldProps extends Omit<TemplatedJqFieldProps, 'renderJq'> {
  readonly declaration: JqFieldDeclaration;
  readonly resetToken: number;
}

export function HookTemplatedJqField({
  declaration,
  resetToken,
  ...field
}: HookTemplatedJqFieldProps): ReactNode {
  return (
    <TemplatedJqField
      key={`${field.label}-${String(resetToken)}`}
      {...field}
      renderJq={(inline) => <JqField {...inline} shape={declaration.shape} multiline={false} />}
    />
  );
}
