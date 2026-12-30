/**
 * Create / edit a per-target conversation config. `PUT
 * /api/conversation-configs/{target_kind}/{target_name}` is an UPSERT, so this one
 * dialog is both paths: with no `initial` it is the blank create form, whose target is
 * picked through `ConversationTargetFields` (so the binding reads only ever a chosen
 * target); with an `initial` config it starts prefilled and saves back over it (its
 * `(target_kind, target_name)` key shown read-only, because the key IS the config's
 * identity).
 *
 * The body is authored through the SDK's `SchemaForm` over a client-authored schema
 * (see `config-schema`), and the conversation door's state binding through the shared
 * `StateBindingSection` below it. Submit/error house style follows the route form.
 */
import type { TargetConversationConfig } from '@tai42/api-client';
import {
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  FormReadyScope,
  invalidateBoundStateAttachments,
  SchemaForm,
  type SchemaFormErrors,
  StateBindingSection,
  type TargetKind,
  useApi,
  useFormReadiness,
  validateAgainstSchema,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, type SyntheticEvent, useMemo, useState } from 'react';

import {
  blankConfigValue,
  CONFIG_TARGET_DESCRIPTION,
  configFormSchema,
  type ConfigFormValue,
  configToFormValue,
  formValueToBody,
  requiredFieldErrors,
} from './config-schema';
import { conversationConfigsQuery } from './configs-query';
import { ConversationTargetFields } from './ConversationTargetFields';
import { conversationConfigsKey } from './keys';
import { useConfigBinding } from './use-config-binding';
import { useTargetPickers } from './use-target-pickers';

/** A save the server refused: the config it wrote, by its kind and name, and how. */
export interface ConfigSaveFailure {
  readonly error: unknown;
  readonly target: string;
}

export interface ConfigFormDialogProps {
  /** A config to edit; absent renders the blank create form. */
  readonly initial?: TargetConversationConfig;
  /** Called on Cancel, any close gesture, and after a successful save. */
  readonly onClose: () => void;
  /** Told a refused save; the dialog shows it itself while it is open. */
  readonly onFailed: (failure: ConfigSaveFailure) => void;
}

export function ConfigFormDialog({ initial, onClose, onFailed }: ConfigFormDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const editing = initial !== undefined;

  // Depend on the key primitives, not the `initial` object identity: the schema
  // pins those two fields read-only on the edit path and leaves them out on create.
  const initialKind = initial?.target_kind;
  const initialName = initial?.target_name;
  const schema = useMemo(
    () =>
      configFormSchema(
        initialKind !== undefined && initialName !== undefined
          ? { target_kind: initialKind, target_name: initialName }
          : undefined,
      ),
    [initialKind, initialName],
  );
  const [value, setValue] = useState<ConfigFormValue>(() =>
    initial === undefined ? blankConfigValue() : configToFormValue(initial),
  );
  const [errors, setErrors] = useState<SchemaFormErrors | undefined>(undefined);
  const readiness = useFormReadiness();
  const { reads: bindingReads, ...binding } = useConfigBinding(
    value.target_kind,
    value.target_name,
    value.state_binding ?? null,
  );

  const mutation = useMutation({
    mutationFn: (body: TargetConversationConfig) => api.setConversationConfig(body),
    onSuccess: (_saved, body) => {
      void queryClient.invalidateQueries({ queryKey: conversationConfigsKey });
      void invalidateBoundStateAttachments(queryClient, body.state_binding ?? null);
      onClose();
    },
    onError: (error, body) => {
      onFailed({ error, target: `${body.target_kind} ${body.target_name}` });
    },
  });

  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (!readiness.ready) return;
    // A submit starts with no verdict of an earlier save.
    mutation.reset();
    const found: SchemaFormErrors = {
      ...validateAgainstSchema(schema, value),
      ...requiredFieldErrors(value, editing),
    };
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    mutation.mutate(formValueToBody(value));
  };

  const title = editing
    ? `Edit config ${initial.target_kind}: ${initial.target_name}`
    : 'Create config';

  return (
    <Dialog
      title={title}
      open
      refreshReads={bindingReads}
      refreshNoun="this form"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <form
        aria-label={editing ? 'Edit config' : 'Create config'}
        onSubmit={onSubmit}
        className="tai-stack"
      >
        {editing ? null : <CreateTargetFields value={value} onChange={setValue} errors={errors} />}
        <FormReadyScope value={readiness.hold}>
          <SchemaForm
            schema={schema}
            value={value}
            onChange={(next) => {
              setValue(next as ConfigFormValue);
            }}
            errors={errors}
            idPrefix="config-form"
          />
        </FormReadyScope>
        <StateBindingSection
          inputInjections
          outcomeOnlyOnTurn={false}
          value={value.state_binding ?? null}
          onChange={(next) => {
            setValue((current) => ({ ...current, state_binding: next }));
          }}
          {...binding}
        />
        {mutation.isError ? <ErrorState message={errorMessage(mutation.error)} /> : null}
        <div className="tai-dialog-actions">
          <Button type="button" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            aria-disabled={!readiness.ready}
            pending={mutation.isPending}
            pendingLabel={editing ? 'Saving' : 'Creating'}
          >
            {editing ? 'Save changes' : 'Create config'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const CONFIG_TARGET_KINDS: readonly TargetKind[] = ['agent', 'tool'];

/**
 * The create path's target picker; mounted only there, so the picker lists are read
 * only while a target is being chosen. Saving is an upsert, so a target that already has a
 * config is told under the picker.
 */
function CreateTargetFields({
  value,
  onChange,
  errors,
}: {
  readonly value: ConfigFormValue;
  readonly onChange: (next: ConfigFormValue) => void;
  readonly errors: SchemaFormErrors | undefined;
}): ReactNode {
  const api = useApi();
  const pickers = useTargetPickers(value.target_kind);
  // The table that opens this form holds the list and its failures: observed here, never read.
  const configs = useQuery({ ...conversationConfigsQuery(api), enabled: false });
  const replacesExisting =
    configs.data?.items.some(
      (config) =>
        config.target_kind === value.target_kind && config.target_name === value.target_name,
    ) ?? false;
  return (
    <>
      <ConversationTargetFields
        value={value}
        onChange={onChange}
        description={CONFIG_TARGET_DESCRIPTION}
        kindError={errors?.target_kind}
        nameError={errors?.target_name}
        pickers={pickers}
        kinds={CONFIG_TARGET_KINDS}
      />
      {replacesExisting ? (
        <p role="status" style={{ margin: 0, color: 'var(--tai-color-warn-text)' }}>
          {`A config for ${value.target_kind ?? ''} ${value.target_name ?? ''} already exists. Saving will replace it.`}
        </p>
      ) : null}
    </>
  );
}
