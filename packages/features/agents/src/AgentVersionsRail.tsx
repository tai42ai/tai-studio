/**
 * The editor rail's *Versions*: the template's versions, newest first, each with its tag
 * badges and the active one marked; for the template's owner every other row offers
 * "Roll back to…" behind a confirm. A rollback makes that version the active one.
 */
import type { AgentTemplateVersion } from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  errorMessage,
  ErrorState,
  Skeleton,
  useApi,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { useAgentVersions } from './agent-reads';

export interface AgentVersionsRailProps {
  readonly name: string;
  /** The session owns the template, so the rows offer the rollback. */
  readonly canRollBack: boolean;
  /** Called once a rollback has landed, so the editor reloads the active version. */
  readonly onRolledBack: () => void;
}

function VersionRow({
  version,
  onRollback,
}: {
  readonly version: AgentTemplateVersion;
  /** Absent where the session may not roll back. */
  readonly onRollback: ((version: number) => void) | undefined;
}): ReactNode {
  return (
    <li
      className="tai-stack tai-stack-2"
      data-testid="agent-version"
      data-version={version.version}
    >
      <div className="tai-row">
        <span className="tai-mono">{`v${String(version.version)}`}</span>
        {version.is_current ? <Badge variant="success">Active</Badge> : null}
        {version.tags.map((tag) => (
          <Badge key={tag}>{tag}</Badge>
        ))}
      </div>
      {version.is_current || onRollback === undefined ? null : (
        <div>
          <Button
            type="button"
            onClick={() => {
              onRollback(version.version);
            }}
          >
            {`Roll back to v${String(version.version)}…`}
          </Button>
        </div>
      )}
    </li>
  );
}

export function AgentVersionsRail({
  name,
  canRollBack,
  onRolledBack,
}: AgentVersionsRailProps): ReactNode {
  const api = useApi();
  const versions = useAgentVersions(name);
  const [target, setTarget] = useState<number | null>(null);
  const rollback = useMutation({
    mutationFn: (version: number) => api.rollbackAgent(name, version),
    onSuccess: () => {
      setTarget(null);
      onRolledBack();
    },
  });

  let body: ReactNode;
  if (versions.isPending) {
    body = (
      <div className="tai-stack tai-stack-2" data-testid="agent-versions-loading">
        <Skeleton height={24} />
        <Skeleton height={24} />
      </div>
    );
  } else if (versions.isError) {
    body = (
      <ErrorState message={errorMessage(versions.error)} onRetry={() => void versions.refetch()} />
    );
  } else {
    const newestFirst = [...versions.data].sort((a, b) => b.version - a.version);
    body = (
      <ul className="tai-stack tai-stack-3" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {newestFirst.map((version) => (
          <VersionRow
            key={version.version}
            version={version}
            onRollback={canRollBack ? setTarget : undefined}
          />
        ))}
      </ul>
    );
  }

  return (
    <Card>
      <div className="tai-stack">
        <h2 className="tai-card-title">Versions</h2>
        {body}
      </div>
      {target === null ? null : (
        <ConfirmDialog
          title={`Roll back ${name} to v${String(target)}?`}
          confirmLabel="Roll back"
          pendingLabel="Rolling back"
          confirmVariant="primary"
          isPending={rollback.isPending}
          failure={{ error: rollback.error, scope: `Roll back ${name}` }}
          onConfirm={() => {
            rollback.mutate(target);
          }}
          onClose={() => {
            rollback.reset();
            setTarget(null);
          }}
        >
          <p style={{ margin: 0 }}>
            {`v${String(target)} becomes the active version; unsaved edits in this editor are discarded.`}
          </p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
