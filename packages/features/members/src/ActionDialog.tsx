/**
 * The invoke flow for one declared member action: an input form (when the action
 * declares input), an optional destructive confirm, the invoke itself, and the
 * read-only result.
 *
 * The input form is the platform's own `SchemaForm` over the action's `input_schema`,
 * validated with `validateAgainstSchema` before submit — its correct, input-only use.
 * A `destructive` action takes a confirm step before it runs; one that ends the account of a
 * people row's person asks through {@link EndAccountDialog} instead. On success the result is
 * shown through {@link ActionResult} (read-only, schema-driven); because a result may
 * carry a one-time secret, the dialog cannot be left while the action runs, by Back
 * either, and only Done closes the result view — so an accidental dismiss cannot lose a
 * value the server will not reproduce. Where a change the action made landed and
 * the action did not finish, it hands back the server's text, which names both.
 *
 * Everything is driven by the opaque descriptor: the title is the provider's rendered
 * label, the description is the display name the provider declares, the form and result
 * come from the declared schemas, and the invoke echoes the opaque `key` and row
 * `handle`. The dialog hard-codes no provider, route, or field.
 */
import type { MemberActionDescriptor, MemberRow } from '@tai42/api-client';
import {
  Button,
  defaultValueForSchema,
  Dialog,
  errorMessage,
  ErrorState,
  FormReadyScope,
  type JsonSchema,
  SchemaForm,
  type SchemaFormErrors,
  useApi,
  useFormReadiness,
  useNavigationGuard,
  validateAgainstSchema,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { ActionResult } from './ActionResult';
import { EndAccountDialog } from './EndAccountDialog';
import { asInput, schemaHasFields } from './member-actions';

const promptStyle: CSSProperties = {
  margin: 0,
  color: 'var(--tai-color-text-muted)',
};

const destructiveStyle: CSSProperties = {
  margin: 0,
  color: 'var(--tai-color-err-text)',
};

export function ActionDialog({
  descriptor,
  targetHandle,
  member,
  onClose,
  onCompleted,
  onOwed,
}: {
  readonly descriptor: MemberActionDescriptor;
  /** The row's opaque handle, or `null` for a page-scoped action. */
  readonly targetHandle: string | null;
  /** The person of the people row the action acts on, or `null` for any other action. */
  readonly member: MemberRow | null;
  readonly onClose: () => void;
  /** Called once the invoke succeeds, for the caller to refresh the directory. */
  readonly onCompleted: () => void;
  /** Called with the server's text where a change the action made landed and it did not finish. */
  readonly onOwed: (text: string) => void;
}): ReactNode {
  const api = useApi();
  const inputSchema = descriptor.input_schema as JsonSchema;
  const resultSchema = descriptor.result_schema as JsonSchema;
  const hasInput = schemaHasFields(inputSchema);

  const [value, setValue] = useState<unknown>(() => defaultValueForSchema(inputSchema));
  const [errors, setErrors] = useState<SchemaFormErrors>({});
  const [confirming, setConfirming] = useState(false);
  const readiness = useFormReadiness();

  const mutation = useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      api.invokeMemberAction({
        action_key: descriptor.key,
        target_handle: targetHandle,
        input,
      }),
    onSuccess: onCompleted,
    onError: (error) => {
      if (api.isCompletionOwedError(error)) onOwed(errorMessage(error));
    },
  });

  const result = mutation.data?.result;
  useNavigationGuard(mutation.isPending || result !== undefined, () => false);

  // The one-time-reveal result phase: undismissable so a stray click cannot lose a
  // minted secret, Done is the only way out.
  if (result !== undefined) {
    return (
      <Dialog
        title={descriptor.label}
        description={descriptor.provider_name}
        open
        dismissable={false}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <ActionResult schema={resultSchema} value={result} />
        <div className="tai-dialog-actions">
          <Button type="button" variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
    );
  }

  if (descriptor.ends_account !== null && member !== null) {
    return (
      <EndAccountDialog
        descriptor={descriptor}
        member={member}
        isPending={mutation.isPending}
        failure={mutation.error}
        onSubmit={mutation.reset}
        onInvoke={mutation.mutate}
        onClose={onClose}
      />
    );
  }

  const submit = (): void => {
    // A submit starts with no verdict of an earlier save.
    mutation.reset();
    if (hasInput) {
      const found = validateAgainstSchema(inputSchema, value);
      setErrors(found);
      if (Object.keys(found).length > 0) return;
    }
    if (descriptor.destructive && !confirming) {
      setConfirming(true);
      return;
    }
    mutation.mutate(asInput(value));
  };

  return (
    <Dialog
      title={descriptor.label}
      description={descriptor.provider_name}
      open
      dismissable={!mutation.isPending}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {hasInput ? (
        <FormReadyScope value={readiness.hold}>
          <SchemaForm
            schema={inputSchema}
            value={value}
            onChange={setValue}
            errors={errors}
            idPrefix={`member-action-${descriptor.key}`}
          />
        </FormReadyScope>
      ) : null}
      {confirming ? (
        <p role="alert" style={destructiveStyle} data-testid="member-action-confirm">
          This is a destructive action. Confirm to proceed.
        </p>
      ) : !hasInput ? (
        <p style={promptStyle}>Run this action now?</p>
      ) : null}
      {mutation.isError ? <ErrorState message={errorMessage(mutation.error)} /> : null}
      <div className="tai-dialog-actions">
        <Button type="button" disabled={mutation.isPending} onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant={descriptor.destructive ? 'danger' : 'primary'}
          onClick={submit}
          aria-disabled={!readiness.ready}
          pending={mutation.isPending}
          pendingLabel="Working"
        >
          {confirming ? 'Confirm' : descriptor.label}
        </Button>
      </div>
    </Dialog>
  );
}
