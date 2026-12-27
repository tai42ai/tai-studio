import {
  Badge,
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  Field,
  RadioGroup,
  Textarea,
  TextInput,
  useApi,
  type WriteFailureProps,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, type CSSProperties, type ReactNode, useState } from 'react';

import { rereadLists, storageEntryKey } from './keys';
import { monoStyle } from './storage-view';
import {
  notTextMessage,
  STATUS_BADGE,
  type StoredNames,
  type UploadFailure,
  type UploadMode,
} from './upload-data';
import { type FilesUpload, useFilesUpload } from './use-files-upload';
import type { StorageDoor } from './use-storage-doors';

const endRowStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 'var(--tai-space-2)',
};

/** The page's line of a refused upload. */
function uploadRefusal({ error, what }: UploadFailure): Required<WriteFailureProps> {
  return { error, scope: 'upload resource', about: `upload ${what}` };
}

/** What an upload does to an id that exists, by its mode and what is known of the stored names. */
function existingIdLine(mode: UploadMode, storedNames: StoredNames): string {
  if (mode === 'text') return 'Uploading an existing id overwrites its content.';
  if (storedNames === 'pending') return 'Checking the stored names. The upload waits for them.';
  if (storedNames === 'unread') {
    return 'The stored names could not be checked. A file whose id is already stored is overwritten.';
  }
  return 'A file whose id is already stored is refused.';
}

/** FILES mode's fields: the picker, each file's status and the batch's refusals. It draws the
 *  dialog's batch, which outlives a look at TEXT mode. */
function FilesUploadPanel({
  upload,
  onClose,
}: {
  readonly upload: FilesUpload;
  readonly onClose: () => void;
}): ReactNode {
  const { entries, conflicts, notText, canSubmit, submitting, choose, submit } = upload;
  const conflictSet = new Set(conflicts);

  return (
    <>
      <Field label="Files" description="Each file becomes a resource id from its name." group>
        <input
          type="file"
          multiple
          aria-label="Choose files"
          disabled={submitting}
          onChange={(event) => {
            choose(Array.from(event.target.files ?? []));
          }}
        />
      </Field>

      {entries.length > 0 ? (
        <ul
          style={{ listStyle: 'none', margin: 0, padding: 0 }}
          className="tai-stack tai-stack-2"
          aria-label="Selected files"
        >
          {entries.map((entry, at) => {
            const badge = STATUS_BADGE[entry.status];
            const conflict = conflictSet.has(entry.id);
            return (
              <li
                // A batch may hold one id twice, and never changes its order.
                key={at}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 'var(--tai-space-2)',
                }}
              >
                <span style={{ flex: '1 1 auto', ...monoStyle }}>{entry.id}</span>
                <Badge variant={conflict ? 'danger' : badge.variant}>
                  {conflict ? 'Conflict' : badge.label}
                </Badge>
                {entry.error !== null ? (
                  <span className="tai-status tai-status-err" style={{ flexBasis: '100%' }}>
                    {entry.error}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {notText.length > 0 ? <ErrorState message={notTextMessage(notText)} /> : null}
      {conflicts.length > 0 ? (
        <ErrorState
          message={`These ids already exist or repeat in this batch: ${conflicts.join(', ')}. Rename or remove them before uploading.`}
        />
      ) : null}
      {entries.some((entry) => entry.status === 'error') ? (
        <ErrorState message="Some files failed to upload. The ones still marked Failed can be retried." />
      ) : null}

      <div style={endRowStyle}>
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!canSubmit}
          onClick={() => {
            void submit();
          }}
          pending={submitting}
          pendingLabel="Uploading"
        >
          Upload
        </Button>
      </div>
    </>
  );
}

/**
 * The upload dialog. TEXT mode authors one resource: an id + its text content
 * (`content_text`). FILES mode picks one or more files (see {@link FilesUploadPanel}).
 * It says what the mode does to an id that exists. It posts through the upload door
 * the caller reaches; while an upload runs, the source and the files cannot be changed; the
 * dialog can still be left. Server errors render verbatim.
 */
export function UploadDialog({
  door,
  storedNames,
  onFailed,
  onClose,
}: {
  readonly door: StorageDoor;
  readonly storedNames: StoredNames;
  /** Told every refused upload. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<UploadMode>('text');
  const [id, setId] = useState('');
  const [text, setText] = useState('');

  const onWritten = (ids: readonly string[]): void => {
    rereadLists(queryClient);
    for (const written of ids) {
      void queryClient.invalidateQueries({ queryKey: storageEntryKey(written) });
    }
  };

  const textUpload = useMutation({
    mutationFn: async (sent: { readonly id: string; readonly text: string }): Promise<void> => {
      if (door === 'storage') {
        await api.uploadStorageResource({ id: sent.id, content_text: sent.text });
      } else {
        await api.uploadTemplate(sent.id, sent.text);
      }
    },
    onSuccess: (_result, sent) => {
      onWritten([sent.id]);
      onClose();
    },
    onError: (error, sent) => {
      onFailed(uploadRefusal({ error, what: sent.id }));
    },
  });
  const filesUpload = useFilesUpload({
    door,
    storedNames,
    onWritten,
    onFailed: (failure) => {
      onFailed(uploadRefusal(failure));
    },
    onClose,
  });
  const uploading = textUpload.isPending || filesUpload.submitting;
  const canSubmitText = id.trim().length > 0 && text.length > 0;

  return (
    <Dialog
      title="Upload resource"
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
        <p role="status" style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
          {existingIdLine(mode, storedNames)}
        </p>
        <Field label="Source" group>
          <RadioGroup
            name="upload-mode"
            value={mode}
            disabled={uploading}
            onValueChange={(next) => {
              setMode(next as UploadMode);
            }}
            options={[
              { value: 'text', label: 'Text' },
              { value: 'files', label: 'Files' },
            ]}
          />
        </Field>

        {mode === 'text' ? (
          <>
            <Field label="Resource id">
              <TextInput
                value={id}
                placeholder="notes/todo.txt"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  setId(event.target.value);
                }}
              />
            </Field>
            <Field label="Text content">
              <Textarea
                value={text}
                onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
                  setText(event.target.value);
                }}
              />
            </Field>
            {textUpload.isError ? <ErrorState message={errorMessage(textUpload.error)} /> : null}
            <div style={endRowStyle}>
              <Button type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={!canSubmitText}
                pending={textUpload.isPending}
                pendingLabel="Uploading"
                onClick={() => {
                  textUpload.mutate({ id: id.trim(), text });
                }}
              >
                Upload
              </Button>
            </div>
          </>
        ) : (
          <FilesUploadPanel upload={filesUpload} onClose={onClose} />
        )}
      </div>
    </Dialog>
  );
}
