/**
 * Edit one attachment's static declaration values, over the template's declarations schema:
 * the form opens once the catalog read lands; a failed opening read says so with Retry.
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
} from '@tai42/studio-sdk';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { OrphanResolveFields } from './OrphanResolveFields';
import { type OrphanRecord, reconcileOrphans } from './reconcileOrphans';
import { declarationsSchema, declaresAnything } from './stateTemplateSchemas';

export interface EditDeclarationsDialogProps {
  readonly stateName: string;
  readonly attachment: StateAttachment;
  /** The template catalog read the attachment's declarations schema comes from. */
  readonly catalog: UseQueryResult<StateTemplateListItem[]>;
  readonly onClose: () => void;
  /** Runs as each attempt starts, before its answer. */
  readonly onAttempt: () => void;
  readonly onSaved: () => void;
}

export function EditDeclarationsDialog({
  stateName,
  attachment,
  catalog,
  onClose,
  onAttempt,
  onSaved,
}: EditDeclarationsDialogProps): ReactNode {
  const api = useApi();
  const template = catalog.data?.find((t) => t.name === attachment.template);
  const schema = declarationsSchema(template);
  const [value, setValue] = useState<unknown>(attachment.declarations);
  // When the edit would orphan open records the server refuses with a 422 whose body
  // carries `{ reconcile: true, orphans: [...] }`; the resolve step keys on THAT
  // structured data and the operator names a reconcile resolution.
  const [orphans, setOrphans] = useState<readonly OrphanRecord[] | null>(null);
  const [resolution, setResolution] = useState('');

  const editMutation = useMutation({
    mutationFn: (body: StateAttachmentBody) =>
      api.patchStateAttachment(stateName, attachment.template, body),
  });

  const onSubmit = async (): Promise<void> => {
    onAttempt();
    const body: StateAttachmentBody = {
      declarations: (value ?? {}) as Record<string, unknown>,
      // Once the refusal has surfaced, the retry carries the close directive.
      ...(orphans !== null ? { options: { orphans: 'close', resolution } } : {}),
    };
    try {
      await editMutation.mutateAsync(body);
      onSaved();
    } catch (error) {
      // A reconcile refusal reveals the resolve view from its STRUCTURED payload; any
      // other error surfaces as-is. The throw keeps the dialog open — FormDialog closes
      // ONLY on a resolved submit.
      const found = reconcileOrphans(error);
      if (orphans === null && found !== null) setOrphans(found);
      throw error;
    }
  };

  return (
    <FormDialog
      title={`Edit declarations of '${attachment.template}'`}
      refreshReads={[catalog]}
      submitLabel={orphans !== null ? 'Close orphans and save' : 'Save changes'}
      pendingLabel="Saving"
      errorScope="edit declarations"
      submitDisabled={catalog.data === undefined || (orphans !== null && resolution.trim() === '')}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      {catalog.isPending ? (
        <Skeleton height={120} />
      ) : catalog.isLoadingError ? (
        <ErrorState message={errorMessage(catalog.error)} onRetry={() => void catalog.refetch()} />
      ) : declaresAnything(schema) ? (
        <SchemaForm schema={schema} value={value} onChange={setValue} />
      ) : (
        <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
          This template declares nothing.
        </p>
      )}
      {orphans !== null ? (
        <OrphanResolveFields
          orphans={orphans}
          resolution={resolution}
          onResolutionChange={setResolution}
        />
      ) : null}
    </FormDialog>
  );
}
