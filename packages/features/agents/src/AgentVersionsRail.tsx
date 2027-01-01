/**
 * The editor rail's *Versions*: the template's versions, newest first, each with its tag
 * badges and the active one marked; for the template's owner, where their access reaches it,
 * every other row offers "Roll back to…" behind a confirm. A rollback makes that version the active one.
 */
import type { AgentTemplateVersion } from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmWriteDialog,
  heldDialog,
  useApi,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export interface AgentVersionsRailProps {
  readonly name: string;
  readonly versions: readonly AgentTemplateVersion[];
  /** The rows offer the rollback: the session owns the template and its access reaches it. */
  readonly canRollBack: boolean;
  /**
   * Called once a rollback has landed, so the editor reads the active version again; `stayed`
   * is whether its confirm was still open, the person having agreed to drop their edits.
   */
  readonly onRolledBack: (stayed: boolean) => void;
  /** The page's line of a refusal that lands once its confirm is gone. */
  readonly lineEnds: WriteLineEnds;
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

function RollbackDialog({
  name,
  version,
  onRolledBack,
  onFailed,
  onClose,
}: {
  readonly name: string;
  readonly version: number;
  readonly onRolledBack: () => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const scope = `Roll back ${name}`;
  const rollback = useMutation({
    mutationFn: () => api.rollbackAgent(name, version),
    onSuccess: onRolledBack,
    onError: (error) => {
      onFailed({
        error,
        scope,
        about: `roll back agent ${name} to version ${String(version)}`,
      });
    },
  });
  return (
    <ConfirmWriteDialog
      title={`Roll back ${name} to v${String(version)}?`}
      confirmLabel="Roll back"
      pendingLabel="Rolling back"
      confirmVariant="primary"
      write={rollback}
      scope={scope}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        {`v${String(version)} becomes the active version; unsaved edits in this editor are discarded.`}
      </p>
    </ConfirmWriteDialog>
  );
}

export function AgentVersionsRail({
  name,
  versions,
  canRollBack,
  onRolledBack,
  lineEnds,
}: AgentVersionsRailProps): ReactNode {
  const dialogs = useOpenDialog<{ readonly version: number }>();
  const held = heldDialog(dialogs, lineEnds.failed);
  const open = (version: number): void => {
    lineEnds.opened();
    dialogs.open({ version });
  };

  const newestFirst = [...versions].sort((a, b) => b.version - a.version);

  return (
    <Card>
      <div className="tai-stack">
        <h2 className="tai-card-title">Versions</h2>
        <ul className="tai-stack tai-stack-3" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {newestFirst.map((version) => (
            <VersionRow
              key={version.version}
              version={version}
              onRollback={canRollBack ? open : undefined}
            />
          ))}
        </ul>
      </div>
      {held === null ? null : (
        <RollbackDialog
          key={held.key}
          name={name}
          version={held.dialog.version}
          onRolledBack={() => {
            onRolledBack(held.onClose());
          }}
          onFailed={held.onFailed}
          onClose={held.onClose}
        />
      )}
    </Card>
  );
}
