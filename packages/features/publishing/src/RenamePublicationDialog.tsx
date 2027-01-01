/**
 * The dialog that renames a publication. A refusal of the new name shows under its field, any
 * other under the form. A landed rename drops the reads kept under the old name and reads
 * again what it changes.
 */
import { refusedFieldFromError } from '@tai42/api-client';
import {
  DialogForm,
  Field,
  placeRefusal,
  publicationKey,
  publicationNameHelp,
  readAgainAfterPublicationWrite,
  refusalUnder,
  TextInput,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { PublishingFormDialog } from './PublishingFormDialog';

const SCOPE = 'rename publication';

export interface RenamePublicationDialogProps {
  readonly name: string;
  /** Told the new name once the rename landed, before the dialog closes. */
  readonly onRenamed?: (newName: string) => void;
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

const placed = (error: unknown) => placeRefusal(error, refusedFieldFromError(error), ['new_name']);

function RenameForm({
  name,
  domain,
  onRenamed,
  onFailed,
  onClose,
}: RenamePublicationDialogProps & { readonly domain: string }): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [newName, setNewName] = useState('');
  const next = newName.trim();
  const rename = useMutation({
    mutationFn: () => api.renamePublication(name, { new_name: next }),
    onSuccess: (renamed) => {
      queryClient.removeQueries({ queryKey: publicationKey(name) });
      void readAgainAfterPublicationWrite(queryClient, renamed.name);
      onRenamed?.(renamed.name);
    },
    onError: (error) => {
      onFailed({ error, scope: SCOPE, about: `${SCOPE} ${name}` });
    },
  });
  return (
    <DialogForm
      submitLabel="Rename"
      pendingLabel="Renaming"
      submitDisabled={next === ''}
      errorScope={SCOPE}
      failureShownInBody={(error) => placed(error)?.member === 'new_name'}
      onSubmit={async () => {
        await rename.mutateAsync();
      }}
      onClose={onClose}
    >
      <div className="tai-stack">
        <Field
          label="New name"
          description={publicationNameHelp(domain)}
          error={refusalUnder(placed(rename.error), 'new_name')}
        >
          <TextInput
            value={newName}
            autoComplete="off"
            onChange={(event) => {
              setNewName(event.target.value);
            }}
          />
        </Field>
        <p style={{ margin: 0 }}>
          The address changes at once; the old one and the preview links stop answering.
        </p>
      </div>
    </DialogForm>
  );
}

export function RenamePublicationDialog(props: RenamePublicationDialogProps): ReactNode {
  return (
    <PublishingFormDialog title={`Rename ${props.name}`} onClose={props.onClose}>
      {({ domain }, close) => <RenameForm {...props} domain={domain} onClose={close} />}
    </PublishingFormDialog>
  );
}
