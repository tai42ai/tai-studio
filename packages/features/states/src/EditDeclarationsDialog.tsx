/**
 * Edit one attachment's static declaration values, over the template's declarations schema:
 * the form opens once the catalog read lands; a failed opening read says so with Retry.
 * A save that would leave open records uncovered is refused with those records; the dialog
 * lists them, takes the template's close input and saves again with it.
 */
import type {
  StateAttachment,
  StateAttachmentBody,
  StateTemplateListItem,
} from '@tai42/api-client';
import {
  errorMessage,
  ErrorState,
  FormDialog,
  SchemaForm,
  Skeleton,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useRef, useState } from 'react';

import { type CloseInput, closeInputErrors, seedCloseInput } from './closeInput';
import { OrphanCloseFields } from './OrphanCloseFields';
import { type OrphanRecord, reconcileOrphans } from './reconcileOrphans';
import { closeInputSchema, declarationsSchema, declaresAnything } from './stateTemplateSchemas';

const EDIT = 'edit declarations';

export interface EditDeclarationsDialogProps {
  readonly stateName: string;
  readonly attachment: StateAttachment;
  /** The template catalog read the attachment's declarations schema comes from. */
  readonly catalog: UseQueryResult<StateTemplateListItem[]>;
  readonly onClose: () => void;
  /** Runs as each attempt starts, before its answer. */
  readonly onAttempt: () => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onSaved: () => void;
}

function closeLabel(count: number): string {
  return `Close ${String(count)} record ${count === 1 ? 'item' : 'items'} and save`;
}

export function EditDeclarationsDialog({
  stateName,
  attachment,
  catalog,
  onClose,
  onAttempt,
  onFailed,
  onSaved,
}: EditDeclarationsDialogProps): ReactNode {
  const api = useApi();
  const template = catalog.data?.find((t) => t.name === attachment.template);
  const schema = declarationsSchema(template);
  const [value, setValue] = useState<unknown>(attachment.declarations);
  const inputSchema = closeInputSchema(template);
  // The records the last refusal named, for the declaration values as they stand.
  const [orphans, setOrphans] = useState<readonly OrphanRecord[] | null>(null);
  const [closeInput, setCloseInput] = useState<CloseInput | null>(null);
  const input = closeInput ?? { value: {}, unfillable: null };
  const errors = closeInputErrors(inputSchema, input.value);
  const closeReady = input.unfillable === null && Object.keys(errors).length === 0;
  const fieldsRef = useRef<HTMLFieldSetElement>(null);

  const onDeclarationsChange = (next: unknown): void => {
    setValue(next);
    // The list answers the values it was refused for; other values may leave out others.
    setOrphans(null);
  };

  // A refusal answers the values that were sent, so the form is held until it is in.
  const editMutation = useMutation({
    mutationFn: (body: StateAttachmentBody) =>
      api.patchStateAttachment(stateName, attachment.template, body),
    onError: (error) => {
      onFailed({ error, scope: EDIT, about: `${EDIT} of ${attachment.template} on ${stateName}` });
    },
  });

  // A browser drops the focus from a field its fieldset disables; Save is held and keeps it.
  const focusSaveFromFields = (): void => {
    const fields = fieldsRef.current;
    if (fields?.contains(document.activeElement) !== true) return;
    fields.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus();
  };

  const onSubmit = async (): Promise<void> => {
    focusSaveFromFields();
    onAttempt();
    const body: StateAttachmentBody = {
      declarations: (value ?? {}) as Record<string, unknown>,
      ...(orphans !== null ? { options: { close: input.value } } : {}),
    };
    try {
      await editMutation.mutateAsync(body);
      onSaved();
    } catch (error) {
      const found = reconcileOrphans(error);
      if (found !== null) {
        setOrphans(found);
        setCloseInput((current) => current ?? seedCloseInput(attachment.template, inputSchema));
      }
      // FormDialog closes on a resolved submit, so the refusal is thrown on.
      throw error;
    }
  };

  return (
    <FormDialog
      title={`Edit declarations of '${attachment.template}'`}
      refreshReads={[catalog]}
      submitLabel={orphans !== null ? closeLabel(orphans.length) : 'Save changes'}
      pendingLabel="Saving"
      errorScope={EDIT}
      submitDisabled={catalog.data === undefined || (orphans !== null && !closeReady)}
      onSubmit={onSubmit}
      onClose={onClose}
      failureShownInBody={(error) => reconcileOrphans(error) !== null}
    >
      <fieldset
        ref={fieldsRef}
        className="tai-stack"
        disabled={editMutation.isPending}
        style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}
      >
        {catalog.isPending ? (
          <Skeleton height={120} />
        ) : catalog.isLoadingError ? (
          <ErrorState
            message={errorMessage(catalog.error)}
            onRetry={() => void catalog.refetch()}
          />
        ) : declaresAnything(schema) ? (
          <SchemaForm schema={schema} value={value} onChange={onDeclarationsChange} />
        ) : (
          <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
            This template declares nothing.
          </p>
        )}
        {orphans !== null ? (
          <OrphanCloseFields
            orphans={orphans}
            inputSchema={inputSchema}
            input={input}
            inputErrors={errors}
            onInputChange={(next) => {
              setCloseInput({ value: next, unfillable: null });
            }}
          />
        ) : null}
      </fieldset>
    </FormDialog>
  );
}
