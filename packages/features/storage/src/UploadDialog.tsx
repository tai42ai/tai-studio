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
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, type CSSProperties, type ReactNode, useState } from 'react';

import { listKey, storageEntryKey, templateNamesKey } from './keys';
import { monoStyle } from './storage-view';
import { STATUS_BADGE, type UploadFailure, type UploadMode } from './upload-data';
import { useFilesUpload } from './use-files-upload';
import type { StorageDoor } from './use-storage-doors';

const endRowStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 'var(--tai-space-2)',
};

/** FILES mode's fields: the picker, each file's status and the batch's refusals. */
function FilesUploadPanel({
  door,
  existingIds,
  onWritten,
  onFailed,
  onClose,
}: {
  readonly door: StorageDoor;
  readonly existingIds: readonly string[];
  readonly onWritten: (ids: readonly string[]) => void;
  readonly onFailed: (failure: UploadFailure) => void;
  readonly onClose: () => void;
}): ReactNode {
  const { entries, conflicts, notText, canSubmit, submitting, choose, submit } = useFilesUpload({
    door,
    existingIds,
    onWritten,
    onFailed,
    onClose,
  });
  const conflictSet = new Set(conflicts);

  return (
    <>
      <Field label="Files" description="Each file becomes a resource id from its name." group>
        <input
          type="file"
          multiple
          aria-label="Choose files"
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
          {entries.map((entry) => {
            const badge = STATUS_BADGE[entry.status];
            const conflict = conflictSet.has(entry.id);
            return (
              <li
                key={entry.id}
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

      {notText.length > 0 ? (
        <ErrorState
          message={`These files are not UTF-8 text: ${notText.join(', ')}. Your access stores text only; ask for the storage grant to upload other files.`}
        />
      ) : null}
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
 * Uploading an existing id overwrites its content. It posts through the upload door
 * the caller reaches. Server errors render verbatim.
 */
export function UploadDialog({
  door,
  existingIds,
  onFailed,
  onClose,
}: {
  readonly door: StorageDoor;
  readonly existingIds: readonly string[];
  /** Told each refusal, for the page's seat once the dialog is gone. */
  readonly onFailed: (failure: UploadFailure) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<UploadMode>('text');
  const [id, setId] = useState('');
  const [text, setText] = useState('');

  const onWritten = (ids: readonly string[]): void => {
    void queryClient.invalidateQueries({ queryKey: listKey(door) });
    void queryClient.invalidateQueries({ queryKey: templateNamesKey });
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
      onFailed({ error, what: sent.id });
    },
  });
  const canSubmitText = id.trim().length > 0 && text.length > 0 && !textUpload.isPending;

  return (
    <Dialog
      title="Upload resource"
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
        <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
          Uploading an existing id overwrites its content.
        </p>
        <Field label="Source" group>
          <RadioGroup
            name="upload-mode"
            value={mode}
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
                onClick={() => {
                  textUpload.mutate({ id: id.trim(), text });
                }}
              >
                Upload
              </Button>
            </div>
          </>
        ) : (
          <FilesUploadPanel
            door={door}
            existingIds={existingIds}
            onWritten={onWritten}
            onFailed={onFailed}
            onClose={onClose}
          />
        )}
      </div>
    </Dialog>
  );
}
