/**
 * The dialog of a member action that ends an account: what the account owns, what others use
 * of it, and the one choice over what it owns, sent as the action's `owned` input. An action
 * whose `ends_account` names an input field ends one of the row's principals: the field is
 * drawn as a choice among them, and the reading and the choice are of the one picked. Any
 * other input the action declares stands above them in the platform's `SchemaForm`. The host
 * runs the action, and the dialog cannot be left while it runs.
 */
import type { MemberActionDescriptor, MemberRow } from '@tai42/api-client';
import {
  AccountEndChoice,
  accountEndSettled,
  ConfirmDialog,
  defaultValueForSchema,
  Field,
  FormReadyScope,
  type JsonSchema,
  type OwnedChoice,
  SchemaForm,
  type SchemaFormErrors,
  Select,
  useAccountEnd,
  useFormReadiness,
  validateAgainstSchema,
} from '@tai42/studio-sdk';
import { type ReactNode, useMemo, useState } from 'react';

import { asInput, schemaHasFields, schemaWithout } from './member-actions';
import { personName } from './person-name';

const OWNED_FIELD = 'owned';

export function EndAccountDialog({
  descriptor,
  member,
  isPending,
  failure,
  onSubmit,
  onInvoke,
  onClose,
}: {
  readonly descriptor: MemberActionDescriptor;
  readonly member: MemberRow;
  readonly isPending: boolean;
  /** The action's rejection, or `null` while there is none. */
  readonly failure: unknown;
  /** Called as each submit starts, one its input blocks included. */
  readonly onSubmit: () => void;
  readonly onInvoke: (input: Record<string, unknown>) => void;
  readonly onClose: () => void;
}): ReactNode {
  const inputSchema = descriptor.input_schema as JsonSchema;
  const loginField = descriptor.ends_account === 'member' ? null : descriptor.ends_account;
  const restSchema = schemaWithout(
    inputSchema,
    loginField === null ? [OWNED_FIELD] : [OWNED_FIELD, loginField],
  );
  const [value, setValue] = useState<unknown>(() => defaultValueForSchema(restSchema));
  const [errors, setErrors] = useState<SchemaFormErrors>({});
  const readiness = useFormReadiness();
  const [login, setLogin] = useState<string | null>(null);
  const [choice, setChoice] = useState<OwnedChoice | null>(null);
  const loginDue = loginField !== null && login === null;
  const principals = useMemo(() => {
    if (loginField === null) return member.principals.map((principal) => principal.user_id);
    return login === null ? [] : [login];
  }, [loginField, login, member]);
  const end = useAccountEnd(principals);

  const submit = (): void => {
    onSubmit();
    const found = validateAgainstSchema(restSchema, value);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onInvoke({
      ...asInput(value),
      ...(loginField === null ? {} : { [loginField]: login }),
      [OWNED_FIELD]: choice,
    });
  };

  return (
    <ConfirmDialog
      title={`Remove ${personName(member)}?`}
      confirmLabel="Remove"
      pendingLabel="Removing"
      confirmDisabled={loginDue || !accountEndSettled(end, choice) || !readiness.ready}
      cancelDisabled={isPending}
      isPending={isPending}
      failure={{ error: failure, scope: descriptor.label }}
      onConfirm={submit}
      onClose={() => {
        if (!isPending) onClose();
      }}
    >
      {schemaHasFields(restSchema) ? (
        <FormReadyScope value={readiness.hold}>
          <SchemaForm
            schema={restSchema}
            value={value}
            onChange={setValue}
            errors={errors}
            idPrefix={`member-action-${descriptor.key}`}
          />
        </FormReadyScope>
      ) : null}
      {loginField === null ? null : (
        <Field label={inputSchema.properties?.[loginField]?.title ?? loginField}>
          <Select
            options={member.principals.map(({ user_id: id, display_name: name }) => ({
              value: id,
              label: `${name} (${id})`,
            }))}
            value={login ?? ''}
            placeholder="Select a login"
            disabled={isPending}
            onValueChange={(next) => {
              setLogin(next);
              setChoice(null);
            }}
          />
        </Field>
      )}
      {loginDue ? (
        <p className="tai-muted" style={{ margin: 0 }}>
          Pick a login to read what it owns.
        </p>
      ) : (
        <AccountEndChoice end={end} choice={choice} onChoose={setChoice} disabled={isPending} />
      )}
    </ConfirmDialog>
  );
}
