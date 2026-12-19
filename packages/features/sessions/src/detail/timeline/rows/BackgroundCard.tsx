/** One background work and its end. */
import type { SessionEventOf } from '@tai42/api-client';
import { Badge, CodeBlock } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { BackgroundRow } from '../../fold';
import type { RowAct, RowControls } from '../row-controls';
import { RowCard, RowControlGroup, RowRefusal } from './row-parts';

interface RowPlace {
  readonly position: number;
  readonly controls: RowControls;
  readonly act: RowAct | undefined;
}

function ResultPath({
  path,
  position,
  controls: { download },
  act,
}: RowPlace & { readonly path: string }): ReactNode {
  const pending = act?.state === 'pending';
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      Full result in the workspace:{' '}
      {download === undefined ? (
        <span className="tai-mono">{path}</span>
      ) : (
        <RowControlGroup inline>
          <button
            type="button"
            className="tai-link tai-link-button tai-mono"
            style={{ textAlign: 'start', overflowWrap: 'anywhere' }}
            // Not `disabled`, which would drop the focus.
            aria-disabled={pending}
            onClick={() => {
              if (!pending) download(position, path);
            }}
          >
            {pending ? 'Downloading…' : path}
          </button>
        </RowControlGroup>
      )}
    </div>
  );
}

function Finished({
  work,
  ...place
}: RowPlace & { readonly work: SessionEventOf<'background.finished'>['data'] }): ReactNode {
  return (
    <>
      <CodeBlock code={work.result} language="result" />
      {work.result_path == null ? null : <ResultPath path={work.result_path} {...place} />}
    </>
  );
}

function StatusBadge({ ending }: { readonly ending: BackgroundRow['ending'] }): ReactNode {
  if (ending === undefined) return null;
  if (ending.event === 'background.lost') {
    return <Badge variant="warning">Lost: {ending.data.cause}</Badge>;
  }
  return ending.data.ok ? (
    <Badge variant="success">Done</Badge>
  ) : (
    <Badge variant="danger">Failed</Badge>
  );
}

export function BackgroundCard({
  row,
  ...place
}: RowPlace & { readonly row: BackgroundRow }): ReactNode {
  const { work, ending } = row;
  return (
    <RowCard
      owner={row}
      head={
        <>
          <Badge variant="primary">Background work</Badge>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{work.label}</span>
          <StatusBadge ending={ending} />
        </>
      }
    >
      {ending === undefined ? <span className="tai-muted">Running…</span> : null}
      {ending?.event === 'background.finished' ? <Finished work={ending.data} {...place} /> : null}
      <RowRefusal act={place.act} />
    </RowCard>
  );
}
