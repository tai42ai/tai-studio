/**
 * The sign-in service client credentials belong to: which one the form starts on, and
 * the field that shows or asks for it. The secret is sent to that service alone.
 */
import { Field, Select } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

const WRAP: CSSProperties = { minWidth: 0, overflowWrap: 'anywhere' };

/**
 * The service preselected among the `listed` ones, and the stored credentials' service
 * where the server lists it no more. A single listed service is the one; among several,
 * the stored one while it is still listed, else none.
 */
export function signInChoice(
  listed: readonly string[],
  stored: string | null,
): { readonly preselected: string | null; readonly unlisted: string | null } {
  const unlisted = stored !== null && !listed.includes(stored) ? stored : null;
  const [only] = listed;
  if (only !== undefined && listed.length === 1) return { preselected: only, unlisted };
  return { preselected: unlisted === null ? stored : null, unlisted };
}

export function UnlistedService({ issuer }: { readonly issuer: string }): ReactNode {
  return (
    <div role="alert" className="tai-warn-state tai-stack tai-stack-2">
      <span>
        The sign-in service these credentials were set for is no longer listed by this server.
      </span>
      <code className="tai-mono" style={WRAP}>
        {issuer}
      </code>
    </div>
  );
}

export function SignInServiceField({
  listed,
  issuer,
  onIssuer,
  error,
  disabled,
}: {
  readonly listed: readonly string[];
  readonly issuer: string | null;
  readonly onIssuer: (issuer: string) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}): ReactNode {
  if (listed.length === 1) {
    return (
      <div className="tai-field">
        <span className="tai-field-label">Sign-in service</span>
        <span className="tai-mono" style={WRAP}>
          {listed[0]}
        </span>
        <p className="tai-field-hint" style={{ margin: 0 }}>
          The client secret is sent only to this service.
        </p>
      </div>
    );
  }
  return (
    <Field label="Sign-in service" error={error}>
      <Select
        value={issuer ?? ''}
        onValueChange={onIssuer}
        placeholder="Choose a sign-in service"
        disabled={disabled}
        options={listed.map((address) => ({ value: address, label: address }))}
      />
    </Field>
  );
}
