/**
 * `CreatePrincipalForm` — the one create form of a principal: a display name, a role from the
 * roles listing, and an optional user id, writing `POST /api/auth/principals` with the kind
 * its opener fixes. It is PRESENTATIONAL over its one read: the opener makes the roles listing
 * (`rolesQuery`) on its query client and hands it in; the create is the form's own over the
 * API client. On success the new principal is handed back, for the opener to read again what the
 * create changes; of a create that landed and did not finish, the server's text is, which the
 * answer carries in the principal's place. Every refusal surfaces inline — a duplicate id (409)
 * gets its own line; anything else shows the server message — and is told to the opener in the
 * same words.
 */
import type { Principal } from '@tai42/api-client';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { errorMessage, errorStatus } from '../errors';
import { useApi } from '../hooks/useApi';
import type { WriteLineEnds } from '../hooks/useWriteLine';
import { useRegisterRefreshableRead } from './failed-refresh-notice';
import { Field } from './field';
import { TextInput } from './inputs';
import { Button, ErrorState } from './primitives';
import type { RolesRead } from './principal-action-menu';
import { Select } from './select';

/** The kind of principal a create form adds. */
export type CreatedPrincipalKind = 'human' | 'service';

const formStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-3)',
  padding: 'var(--tai-space-3)',
  borderRadius: 'var(--tai-radius-md)',
  border: '1px solid var(--tai-color-control-border)',
};

const ROLE_HINT = 'Required. What this principal, and every key it owns, may reach.';

const actionsStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 'var(--tai-space-2)',
};

/** The inline copy for a rejected create: a duplicate id gets its own line; every other
 *  failure shows the server message verbatim. */
function createErrorMessage(error: unknown): string {
  if (errorStatus(error) === 409) return 'A principal with that user ID already exists.';
  return errorMessage(error);
}

export interface CreatePrincipalFormProps {
  readonly kind: CreatedPrincipalKind;
  /** The form's accessible name. */
  readonly label: string;
  readonly roles: RolesRead;
  readonly onCreated: (principal: Principal) => void;
  /** Told the server's text where the principal was created and the create did not finish. */
  readonly onOwed: (text: string) => void;
  /** Told every refusal of the create. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onCancel: () => void;
}

export function CreatePrincipalForm({
  kind,
  label,
  roles,
  onCreated,
  onOwed,
  onFailed,
  onCancel,
}: CreatePrincipalFormProps): ReactNode {
  const api = useApi();
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState('');
  const [userId, setUserId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useRegisterRefreshableRead(roles);

  const create = async (body: Parameters<typeof api.createPrincipal>[0]): Promise<void> => {
    setIsPending(true);
    try {
      onCreated(await api.createPrincipal(body));
    } catch (error) {
      if (api.isCompletionOwedError(error)) {
        onOwed(errorMessage(error));
        return;
      }
      const message = createErrorMessage(error);
      setFailure(message);
      onFailed({
        error: message,
        scope: 'create principal',
        about: `create principal ${body.display_name}`,
      });
    } finally {
      setIsPending(false);
    }
  };

  const submit = (): void => {
    // A submit starts with no verdict of an earlier save.
    setFailure(null);
    setFormError(null);
    const name = displayName.trim();
    if (name.length === 0) {
      setFormError('A display name is required.');
      return;
    }
    if (role.length === 0) {
      setFormError('Choose a role for the principal.');
      return;
    }
    const id = userId.trim();
    void create({ kind, display_name: name, role, ...(id.length > 0 ? { user_id: id } : {}) });
  };

  const roleOptions = (roles.data ?? []).map((r) => ({ value: r.name, label: r.name }));

  return (
    <form
      style={formStyle}
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field label="Display name" description="Required. The name shown for this principal.">
        <TextInput
          value={displayName}
          autoComplete="off"
          onChange={(event) => {
            setDisplayName(event.target.value);
            if (formError !== null) setFormError(null);
          }}
        />
      </Field>
      {roles.isLoadingError ? (
        <Field label="Role" description={ROLE_HINT} group>
          <ErrorState message={errorMessage(roles.error)} onRetry={() => void roles.refetch()} />
        </Field>
      ) : (
        <Field label="Role" description={ROLE_HINT}>
          <Select
            options={roleOptions}
            value={role}
            disabled={roles.data === undefined}
            placeholder={roles.data === undefined ? 'Loading roles…' : 'Select a role'}
            onValueChange={(next) => {
              setRole(next);
              if (formError !== null) setFormError(null);
            }}
          />
        </Field>
      )}
      <Field label="Principal user ID" description="Optional. Leave empty to generate one.">
        <TextInput
          value={userId}
          autoComplete="off"
          onChange={(event) => {
            setUserId(event.target.value);
          }}
        />
      </Field>
      {formError !== null ? (
        <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
          {formError}
        </p>
      ) : null}
      {failure === null ? null : <ErrorState message={failure} />}
      <div style={actionsStyle}>
        <Button type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" pending={isPending} pendingLabel="Creating">
          Create principal
        </Button>
      </div>
    </form>
  );
}
