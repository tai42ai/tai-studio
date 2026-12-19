/**
 * The states list header: Refresh, an Upload door (a hidden file input the Upload button
 * triggers, taking a `.json` document and, for a state template, its `.jq` file), and Declare
 * state, with a hint line saying what Upload takes. A spinner rides Refresh while the list
 * refetches and Upload while a document uploads. Upload and its hint are drawn only for a caller
 * who may write what it takes; a line stands in place of Declare state for a caller who may not
 * declare one.
 */
import { Button, Spinner } from '@tai42/studio-sdk';
import { type ChangeEvent, type ReactNode, useId, useRef } from 'react';

import { OutsideAccessNote } from './OutsideAccessNote';

export interface StatesToolbarProps {
  readonly refreshing: boolean;
  readonly uploading: boolean;
  readonly canDeclare: boolean;
  readonly canUpload: boolean;
  readonly onRefresh: () => void;
  readonly onDeclare: () => void;
  readonly onFile: (event: ChangeEvent<HTMLInputElement>) => void;
}

export function StatesToolbar({
  refreshing,
  uploading,
  canDeclare,
  canUpload,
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
          {canUpload ? (
            <>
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
            </>
          ) : null}
          {canDeclare ? (
            <Button type="button" variant="primary" onClick={onDeclare}>
              Declare state
            </Button>
          ) : null}
        </div>
      </div>
      {canUpload ? (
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
      ) : null}
      {canDeclare ? null : (
        <OutsideAccessNote>Declaring a state is outside your access.</OutsideAccessNote>
      )}
    </header>
  );
}
