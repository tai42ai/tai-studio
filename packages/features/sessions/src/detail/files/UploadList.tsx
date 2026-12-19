/** The files of the last pick, each with how its upload stands. */
import { Badge, Button, useFocusReturnOnLeave } from '@tai42/studio-sdk';
import { type ReactNode, useId, useRef } from 'react';

import type { Upload } from './use-workspace-files';

function RetryUpload({
  describedBy,
  onRetry,
}: {
  readonly describedBy: string;
  readonly onRetry: () => void;
}): ReactNode {
  const root = useRef<HTMLSpanElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <span ref={root}>
      <Button type="button" aria-describedby={describedBy} onClick={onRetry}>
        Retry
      </Button>
    </span>
  );
}

interface UploadRowProps {
  readonly upload: Upload;
  /** Absent where the session takes no files any more. */
  readonly onRetry: ((upload: Upload) => void) | undefined;
}

function UploadRow({ upload, onRetry }: UploadRowProps): ReactNode {
  const root = useRef<HTMLLIElement>(null);
  useFocusReturnOnLeave(root);
  const nameId = useId();
  return (
    <li ref={root} className="tai-row" style={{ overflowWrap: 'anywhere' }}>
      <span style={{ minWidth: 0 }}>
        <span id={nameId} className="tai-mono">
          {upload.shown}
        </span>
        {upload.state === 'uploading' ? ' — Uploading…' : null}
      </span>
      {upload.state === 'done' ? <Badge variant="success">Done</Badge> : null}
      {upload.state === 'failed' ? (
        <>
          <span role="alert" className="tai-field-error">
            {upload.error}
          </span>
          {onRetry === undefined ? null : (
            <RetryUpload
              describedBy={nameId}
              onRetry={() => {
                onRetry(upload);
              }}
            />
          )}
        </>
      ) : null}
    </li>
  );
}

export interface UploadListProps extends Pick<UploadRowProps, 'onRetry'> {
  readonly uploads: readonly Upload[];
}

export function UploadList({ uploads, onRetry }: UploadListProps): ReactNode {
  if (uploads.length === 0) return null;
  return (
    <ul
      aria-label="Uploads"
      className="tai-stack tai-stack-2"
      style={{ listStyle: 'none', margin: 0, padding: 0 }}
    >
      {uploads.map((upload) => (
        <UploadRow key={upload.id} upload={upload} onRetry={onRetry} />
      ))}
    </ul>
  );
}
