/**
 * The row and dialog pieces of `VersionHistoryPanel`: one version's table row and
 * action cluster (`VersionRow`), the selected version's body (`SelectedVersionBody`),
 * the two-version compare dialog (`CompareDialog`), and the rollback confirm
 * dialog (`RollbackConfirmDialog`). All generic and kind-agnostic.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { WriteLineEnds } from '../hooks/useWriteLine';
import { Dialog } from './dialog';
import { CheckCircleIcon, PendingIcon } from './icons';
import { JsonDiff } from './json-diff';
import { JsonTree } from './json-tree';
import { Button, Card } from './primitives';
import { ScrollRegion } from './scroll-region';
import { TD, TR } from './table';
import { TagChips } from './tags';
import type { VersionHistoryEntry } from './version-history-panel';
import { WriteFailure } from './write-failure';

interface VersionRowProps {
  readonly entry: VersionHistoryEntry;
  readonly showTags: boolean;
  readonly canCompare: boolean;
  /** This row is the armed Compare source. */
  readonly compareArmed: boolean;
  readonly readOnly: boolean;
  /** An edit-tags affordance is available (the consumer supplied `onEditTags`). */
  readonly canEditTags: boolean;
  /** The row a deep link points at: marked current on the accent tint, scrolled to. */
  readonly highlighted: boolean;
  readonly onView: (version: number) => void;
  readonly onCompare: (version: number) => void;
  readonly onEditTags: (version: number) => void;
  readonly onRollback: (version: number) => void;
}

/** One version's row: its number, timestamp, status mark, optional tags, and the
 *  View / Compare / Edit tags / Roll back action cluster. */
export function VersionRow({
  entry,
  showTags,
  canCompare,
  compareArmed,
  readOnly,
  canEditTags,
  highlighted,
  onView,
  onCompare,
  onEditTags,
  onRollback,
}: VersionRowProps): ReactNode {
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);
  return (
    <TR
      ref={rowRef}
      data-testid={`version-row-${String(entry.version)}`}
      aria-current={highlighted ? 'true' : undefined}
      style={highlighted ? { background: 'var(--tai-color-accent-tint)' } : undefined}
    >
      <TD className="tai-table-id" numeric>
        {entry.version}
      </TD>
      <TD className="tai-mono">{entry.created_at}</TD>
      <TD>
        {entry.is_current ? (
          <span className="tai-status tai-status-ok">
            <CheckCircleIcon />
            Current
          </span>
        ) : (
          <span className="tai-status tai-status-pending">
            <PendingIcon />
            Historical
          </span>
        )}
      </TD>
      {showTags ? (
        <TD>
          {(entry.tags ?? []).length > 0 ? (
            <TagChips tags={entry.tags ?? []} />
          ) : (
            <span className="tai-muted">—</span>
          )}
        </TD>
      ) : null}
      <TD>
        <div className="tai-row">
          <Button
            aria-label={`View version ${String(entry.version)}`}
            onClick={() => {
              onView(entry.version);
            }}
          >
            View
          </Button>
          {canCompare ? (
            <Button
              // The name starts with the word the button is SHOWING, which is what
              // WCAG 2.5.3 (Label in Name) asks: a constant "Compare …" would leave a
              // button reading "Comparing…" named "Compare", and a voice-control user
              // naming a control they cannot see. The button stays ENABLED while armed
              // — unlike an Edit action, a second click on the armed row is the disarm,
              // so there is nothing to take away.
              aria-label={`${compareArmed ? 'Comparing' : 'Compare'} version ${String(entry.version)}`}
              onClick={() => {
                onCompare(entry.version);
              }}
            >
              {compareArmed ? 'Comparing…' : 'Compare'}
            </Button>
          ) : null}
          {canEditTags && !readOnly ? (
            <Button
              aria-label={`Edit tags for version ${String(entry.version)}`}
              onClick={() => {
                onEditTags(entry.version);
              }}
            >
              Edit tags
            </Button>
          ) : null}
          {readOnly ? null : (
            <Button
              variant="secondary"
              aria-label={`Roll back to version ${String(entry.version)}`}
              disabled={entry.is_current}
              onClick={() => {
                onRollback(entry.version);
              }}
            >
              Roll back
            </Button>
          )}
        </div>
      </TD>
    </TR>
  );
}

/** The selected version's opaque body, rendered through `JsonTree`. */
export function SelectedVersionBody({ entry }: { readonly entry: VersionHistoryEntry }): ReactNode {
  return (
    <section className="tai-stack tai-stack-2">
      <h3 className="tai-section-title">Version {entry.version} body</h3>
      <Card>
        <JsonTree data={entry.body} label={`Version ${String(entry.version)} body`} />
      </Card>
    </section>
  );
}

/** A structural diff of two version bodies, in a dialog. */
export function CompareDialog({
  from,
  to,
  fromBody,
  toBody,
  onClose,
}: {
  readonly from: number;
  readonly to: number;
  readonly fromBody: unknown;
  readonly toBody: unknown;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <Dialog
      title={`v${String(from)} compared with v${String(to)}`}
      description="A structural diff of the two version bodies. Arrays compare whole."
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {/* A deep diff row can run wider than the dialog; it scrolls in place. */}
      <ScrollRegion label="Version diff">
        <JsonDiff before={fromBody} after={toBody} />
      </ScrollRegion>
      <div className="tai-dialog-actions">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}

/** The rollback confirmation: it runs `onRollback` with its own pending and error state, closes
 *  once it resolves, and tells `onFailed` a refusal. */
export function RollbackConfirmDialog({
  version,
  record,
  extraDescription,
  onRollback,
  onFailed,
  onClose,
}: {
  readonly version: number;
  readonly record: string;
  readonly extraDescription: string | undefined;
  readonly onRollback: (version: number) => Promise<void>;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const scope = `roll back ${record}`;

  const submit = (): void => {
    setPending(true);
    setError(null);
    onRollback(version).then(onClose, (reason: unknown) => {
      setError(reason);
      setPending(false);
      onFailed({ error: reason, scope, about: `${scope} to version ${String(version)}` });
    });
  };

  return (
    <Dialog
      title="Roll back version"
      description={
        `Make version ${String(version)} the active version? The version history is preserved.` +
        (extraDescription !== undefined ? ` ${extraDescription}` : '')
      }
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {error === null ? null : <WriteFailure error={error} scope={scope} />}
      <div className="tai-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={submit} pending={pending} pendingLabel="Rolling back">
          Roll back
        </Button>
      </div>
    </Dialog>
  );
}
