/**
 * The states list header: Refresh, an Upload door (a hidden file input the Upload button
 * triggers, taking a `.json` document and, for a state template, its `.jq` file), and Declare
 * state, with a hint line saying what Upload takes. A spinner rides Refresh while the list
 * refetches and Upload while a document uploads.
 */
import { Button, Spinner } from '@tai42/studio-sdk';
import { type ChangeEvent, type ReactNode, useId, useRef } from 'react';

export interface StatesToolbarProps {
  readonly refreshing: boolean;
  readonly uploading: boolean;
  readonly onRefresh: () => void;
  readonly onDeclare: () => void;
  readonly onFile: (event: ChangeEvent<HTMLInputElement>) => void;
}

export function StatesToolbar({
  refreshing,
  uploading,
  onRefresh,
  onDeclare,
  onFile,
}: StatesToolbarProps): ReactNode {
  const fileRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  return (
    <header style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--tai-space-2)',
        }}
      >
        <h2 className="tai-card-title">All states</h2>
        <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
          <Button type="button" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? <Spinner label="Refreshing" /> : null}
            Refresh
          </Button>
          <Button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            aria-describedby={hintId}
          >
            {uploading ? <Spinner label="Uploading" /> : null}
            Upload
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.jq"
            multiple
            style={{ display: 'none' }}
            aria-hidden="true"
            tabIndex={-1}
            onChange={onFile}
          />
          <Button type="button" variant="primary" onClick={onDeclare}>
            Declare state
          </Button>
        </div>
      </div>
      <p
        id={hintId}
        style={{
          margin: 0,
          fontSize: 'var(--tai-text-sm)',
          color: 'var(--tai-color-text-muted)',
        }}
      >
        Upload takes a .json state or state-template document; select a template&apos;s .jq file
        with it to upload both.
      </p>
    </header>
  );
}
