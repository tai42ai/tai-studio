/**
 * One directory of the workspace: its directories open, its files download and are published.
 *
 * SAFETY: names are the workspace's own strings, rendered as ESCAPED text through the DS
 * components, never an HTML sink.
 */
import type { WorkspaceEntry } from '@tai42/api-client';
import {
  ActionButton,
  EMPTY_PLACEHOLDER,
  errorMessage,
  formatBytes,
  formatTimestamp,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useFocusReturnOnLeave,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useId, useRef } from 'react';

import { useSaveFile } from './use-save-file';
import { joinPath } from './workspace-path';

function FolderRow({
  entry,
  onOpen,
}: {
  readonly entry: WorkspaceEntry;
  readonly onOpen: () => void;
}): ReactNode {
  return (
    <TR>
      <TD>
        <ActionButton
          type="button"
          className="tai-link tai-link-button tai-mono"
          style={{ textAlign: 'start' }}
          onClick={onOpen}
        >
          {entry.name}
        </ActionButton>
      </TD>
      <TD numeric>{EMPTY_PLACEHOLDER}</TD>
      <TD>{formatTimestamp(entry.modified_at)}</TD>
      <TD />
    </TR>
  );
}

function FileRow({
  entry,
  path,
  sessionId,
  onPublish,
}: {
  readonly entry: WorkspaceEntry;
  readonly path: string;
  readonly sessionId: string;
  readonly onPublish: ((path: string) => void) | undefined;
}): ReactNode {
  const nameId = useId();
  const download = useMutation({ mutationFn: useSaveFile(sessionId) });
  return (
    <TR>
      <TD>
        <span id={nameId} className="tai-mono">
          {entry.name}
        </span>
      </TD>
      <TD numeric>{formatBytes(entry.bytes)}</TD>
      <TD>{formatTimestamp(entry.modified_at)}</TD>
      <TD>
        <div className="tai-row">
          <ActionButton
            type="button"
            className="tai-link tai-link-button"
            aria-describedby={nameId}
            pending={download.isPending}
            pendingLabel="Downloading"
            onClick={() => {
              download.mutate(path);
            }}
          >
            Download
          </ActionButton>
          {onPublish === undefined ? null : (
            <ActionButton
              type="button"
              className="tai-link tai-link-button"
              aria-describedby={nameId}
              onClick={() => {
                onPublish(path);
              }}
            >
              Publish…
            </ActionButton>
          )}
        </div>
        {download.isError ? (
          <div role="alert" className="tai-field-error">
            {errorMessage(download.error)}
          </div>
        ) : null}
      </TD>
    </TR>
  );
}

export interface EntriesTableProps {
  readonly sessionId: string;
  readonly folder: string;
  readonly entries: readonly WorkspaceEntry[];
  readonly onOpen: (path: string) => void;
  /** Publish a file; absent where the caller may not. */
  readonly onPublish: ((path: string) => void) | undefined;
}

/** The host keys it by the directory, so that the focus on a pressed link is handed back. */
export function EntriesTable({
  sessionId,
  folder,
  entries,
  onOpen,
  onPublish,
}: EntriesTableProps): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <div ref={root}>
      <ScrollRegion label="Workspace files">
        <Table>
          <THead>
            <TR>
              <TH>Name</TH>
              <TH numeric>Size</TH>
              <TH>Modified</TH>
              <TH aria-label="Actions" />
            </TR>
          </THead>
          <TBody>
            {entries.map((entry) => {
              const path = joinPath(folder, entry.name);
              return entry.kind === 'dir' ? (
                <FolderRow
                  key={entry.name}
                  entry={entry}
                  onOpen={() => {
                    onOpen(path);
                  }}
                />
              ) : (
                <FileRow
                  key={entry.name}
                  entry={entry}
                  path={path}
                  sessionId={sessionId}
                  onPublish={onPublish}
                />
              );
            })}
          </TBody>
        </Table>
      </ScrollRegion>
    </div>
  );
}
