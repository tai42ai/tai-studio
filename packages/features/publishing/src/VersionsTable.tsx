/** The versions' table, one row per version, each offering its preview and, where given, the go live. */
import type { PublicationVersion } from '@tai42/api-client';
import {
  Badge,
  Button,
  formatTimestamp,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@tai42/studio-sdk';
import { type ReactNode, useId } from 'react';

import { filesWords, sourceWords, startWords } from './version-words';

interface VersionActs {
  /** An app's versions say how each one starts. */
  readonly isApp: boolean;
  /** Absent where the caller may not make a version live. */
  readonly onGoLive: ((version: number) => void) | undefined;
}

export interface VersionsTableProps extends VersionActs {
  /** The versions, as they are drawn from the top. */
  readonly versions: readonly PublicationVersion[];
}

function VersionRow({
  version: { version, created_at, body, is_live, is_test, preview_address },
  isApp,
  onGoLive,
}: VersionActs & { readonly version: PublicationVersion }): ReactNode {
  const numberId = useId();
  return (
    <TR>
      <TD>
        <div className="tai-row">
          <span id={numberId} className="tai-mono">{`v${String(version)}`}</span>
          {is_live ? <Badge variant="success">Live</Badge> : null}
          {is_test ? <Badge>Test</Badge> : null}
        </div>
      </TD>
      <TD>{formatTimestamp(created_at)}</TD>
      <TD>{sourceWords(body)}</TD>
      {isApp ? <TD>{startWords(body)}</TD> : null}
      <TD>{filesWords(body)}</TD>
      <TD>
        <div className="tai-row">
          {preview_address === null ? null : (
            <Button href={preview_address} aria-describedby={numberId}>
              Preview
            </Button>
          )}
          {onGoLive === undefined || is_live || body.files === null ? null : (
            <Button
              type="button"
              aria-describedby={numberId}
              onClick={() => {
                onGoLive(version);
              }}
            >
              Go live…
            </Button>
          )}
        </div>
      </TD>
    </TR>
  );
}

export function VersionsTable({ versions, isApp, onGoLive }: VersionsTableProps): ReactNode {
  return (
    <ScrollRegion label="Versions">
      <Table>
        <THead>
          <TR>
            <TH>Version</TH>
            <TH>Written</TH>
            <TH>What</TH>
            {isApp ? <TH>Start</TH> : null}
            <TH>Files</TH>
            <TH>Actions</TH>
          </TR>
        </THead>
        <TBody>
          {versions.map((version) => (
            <VersionRow key={version.version} version={version} isApp={isApp} onGoLive={onGoLive} />
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}
