/**
 * `VersionHistoryPanel` — a GENERIC, kind-agnostic viewer for a versioned
 * document's history. It knows nothing about presets, AC policies, or authored
 * agents: it takes a plain versions list (`{version, body, is_current,
 * created_at}`, optionally `tags`) plus an `onRollback` callback, renders the list
 * (a "Current" status mark driven by `is_current`), a `JsonTree` view of the selected
 * version's opaque body, a per-row Rollback action behind a confirm dialog, and a
 * per-row Compare action that opens a structural `JsonDiff` of two versions' bodies.
 * Each consumer (e.g. presets, AC policies) wires it to its own routes. A rollback's
 * in-flight state and refusal are its confirm's; a refusal whose confirm is no longer
 * open stands on the host's line.
 *
 * Two optional affordances, inert unless supplied:
 *  - a Tags column appears when any entry carries `tags` OR `onEditTags` is given
 *    (so tag-less consumers see no empty column);
 *  - when `onEditTags` is provided, a per-row "Edit tags" action opens a small
 *    dialog seeded from the row's tags; SAVE calls the callback with the NEW list
 *    and the panel awaits it with INTERNAL pending/error state, rendering a
 *    rejection in it, or on the host's line once the panel is gone.
 *
 * SAFETY: `body` and tags are arbitrary server JSON, rendered through `JsonTree` /
 * `Badge` (React escapes every value) — never an HTML sink.
 *
 * Geometry and ink come from the design-system classes. Two rules shape the table:
 * a row's state is a MARK plus a label (`tai-status` + `CheckCircleIcon` /
 * `PendingIcon`), never color alone, and the version number and timestamp are the
 * machine voice (`tai-table-id` / `tai-mono`). The table itself sits in a
 * `ScrollRegion` so a narrow viewport scrolls it instead of the page.
 */
import { type ReactNode, useState } from 'react';

import { useOpenDialog } from '../hooks/useOpenDialog';
import { useToldOnceGone } from '../hooks/useToldOnceGone';
import type { WriteLineEnds } from '../hooks/useWriteLine';
import { Dialog } from './dialog';
import { Field } from './field';
import { Button, Card } from './primitives';
import { ScrollRegion } from './scroll-region';
import { Table, TBody, TH, THead, TR } from './table';
import { TagsInput } from './tags';
import {
  CompareDialog,
  RollbackConfirmDialog,
  SelectedVersionBody,
  VersionRow,
} from './version-history-rows';
import { WriteFailure } from './write-failure';

/** One version row — the kind-agnostic shape every consumer projects into. */
export interface VersionHistoryEntry {
  readonly version: number;
  readonly body: unknown;
  readonly is_current: boolean;
  readonly created_at: string;
  /** The version's generic label list, surfaced as a Tags column when present. */
  readonly tags?: readonly string[];
}

export interface VersionHistoryPanelProps {
  readonly versions: readonly VersionHistoryEntry[];
  /** The versioned record's kind and name (e.g. `preset paris`), as a refusal names it. */
  readonly record: string;
  /**
   * Roll the active pointer to `version`; the confirm awaits it with its own pending and
   * error state, and closes once it resolves.
   */
  readonly onRollback: (version: number) => Promise<void>;
  /**
   * The host's line: a dialog's opening ends it, and a rollback or a tags edit refused once
   * its dialog is gone stands on it.
   */
  readonly lineEnds: WriteLineEnds;
  /** Fired when a version is selected for viewing (optional). */
  readonly onView?: (version: number) => void;
  /**
   * A read-only history view: the version list and each version's body stay
   * visible (history is a read surface), but EVERY mutating action is hidden —
   * the per-row Rollback and, where `onEditTags` is supplied, Edit tags.
   * Defaults to interactive.
   */
  readonly readOnly?: boolean;
  /**
   * Extra consequence copy appended to the rollback confirm dialog's description
   * (announced to assistive tech via the dialog's `aria-describedby`). Consumers
   * whose rollback has an immediate live effect (e.g. re-pointing access-control
   * enforcement) pass a sentence stating so; omitted when there is nothing extra.
   */
  readonly rollbackConfirmDescription?: string;
  /**
   * Replace one version's tag annotation. When provided, a per-row "Edit tags"
   * action opens a dialog seeded from the row's tags and SAVE calls this with the
   * NEW list; the panel awaits the returned promise with internal pending/error
   * state. Omitted ⇒ no edit affordance (tags stay read-only).
   */
  readonly onEditTags?: (version: number, tags: string[]) => Promise<void>;
  /**
   * A version to point the reader at (a deep link names it): its row is marked
   * `aria-current="true"` on the accent tint and scrolled into view. Omitted ⇒ no
   * row is marked.
   */
  readonly highlightVersion?: number;
}

/** The initially-selected version: the current one, else the first listed. */
function initialSelection(versions: readonly VersionHistoryEntry[]): number | null {
  const current = versions.find((entry) => entry.is_current);
  return current?.version ?? versions[0]?.version ?? null;
}

/**
 * The per-version tag editor dialog. Seeds a draft from the row's tags and calls
 * `onSave` on submit, awaiting it with LOCAL pending/error state: a rejection renders
 * here and the dialog stays open, or is the host's line's once this dialog is gone; success
 * closes it.
 */
function EditTagsDialog({
  record,
  version,
  initialTags,
  onSave,
  lineEnds,
  onClose,
}: {
  readonly record: string;
  readonly version: number;
  readonly initialTags: readonly string[];
  readonly onSave: (version: number, tags: string[]) => Promise<void>;
  readonly lineEnds: WriteLineEnds;
  readonly onClose: () => void;
}): ReactNode {
  const [tags, setTags] = useState<string[]>([...initialTags]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const tellOnceGone = useToldOnceGone(lineEnds.failed);
  const scope = `edit the tags of ${record}`;

  const submit = (): void => {
    lineEnds.opened();
    setPending(true);
    setError(null);
    onSave(version, tags).then(
      () => {
        onClose();
      },
      (reason: unknown) => {
        setError(reason);
        setPending(false);
        tellOnceGone({ error: reason, scope, about: `${scope} version ${String(version)}` });
      },
    );
  };

  return (
    <Dialog
      title={`Edit tags — version ${String(version)}`}
      description="Version tags are labels on an immutable body; editing them rebinds nothing."
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <div className="tai-stack">
        {/* The editor is named by its Field, like every other site: its draft input
            claims the Field's control id, so the visible label IS the name. */}
        <Field label="Tags" description="Labels on this version's immutable body.">
          <TagsInput value={tags} onChange={setTags} disabled={pending} />
        </Field>
        {error === null ? null : <WriteFailure error={error} scope={scope} />}
      </div>
      <div className="tai-dialog-actions">
        <Button
          onClick={() => {
            onClose();
          }}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button variant="primary" onClick={submit} pending={pending} pendingLabel="Saving tags">
          Save tags
        </Button>
      </div>
    </Dialog>
  );
}

export function VersionHistoryPanel({
  versions,
  record,
  onRollback,
  lineEnds,
  onView,
  readOnly = false,
  rollbackConfirmDescription,
  onEditTags,
  highlightVersion,
}: VersionHistoryPanelProps): ReactNode {
  const [selected, setSelected] = useState<number | null>(() => initialSelection(versions));
  const rollbacks = useOpenDialog<{ readonly version: number }>();
  const { dialog: confirming, close: closeRollback } = rollbacks;
  // The armed Compare source (first click), and the open compare pair (second click).
  const [compareFrom, setCompareFrom] = useState<number | null>(null);
  const [comparePair, setComparePair] = useState<{ from: number; to: number } | null>(null);
  const [editingTags, setEditingTags] = useState<number | null>(null);

  const selectedEntry = versions.find((entry) => entry.version === selected);
  const showTags =
    onEditTags !== undefined || versions.some((entry) => (entry.tags ?? []).length > 0);
  const canCompare = versions.length >= 2;

  const view = (version: number): void => {
    setSelected(version);
    onView?.(version);
  };

  const compare = (version: number): void => {
    if (compareFrom === null) {
      setCompareFrom(version);
    } else if (compareFrom === version) {
      setCompareFrom(null);
    } else {
      lineEnds.opened();
      setComparePair({ from: compareFrom, to: version });
    }
  };

  const closeCompare = (): void => {
    setComparePair(null);
    setCompareFrom(null);
  };

  const editingEntry = versions.find((entry) => entry.version === editingTags);
  const fromBody = versions.find((entry) => entry.version === comparePair?.from)?.body;
  const toBody = versions.find((entry) => entry.version === comparePair?.to)?.body;

  return (
    <div className="tai-stack">
      <Card>
        {/* The action column makes this table wider than a phone viewport; it scrolls
            inside its own region rather than pushing the page sideways. */}
        <ScrollRegion label="Version history">
          <Table>
            <THead>
              <TR>
                <TH numeric>Version</TH>
                <TH>Created</TH>
                <TH>Status</TH>
                {showTags ? <TH>Tags</TH> : null}
                <TH>Actions</TH>
              </TR>
            </THead>
            <TBody>
              {versions.map((entry) => (
                <VersionRow
                  key={entry.version}
                  entry={entry}
                  showTags={showTags}
                  canCompare={canCompare}
                  compareArmed={compareFrom === entry.version}
                  readOnly={readOnly}
                  canEditTags={onEditTags !== undefined}
                  highlighted={entry.version === highlightVersion}
                  onView={view}
                  onCompare={compare}
                  onEditTags={(version) => {
                    lineEnds.opened();
                    setEditingTags(version);
                  }}
                  onRollback={(version) => {
                    lineEnds.opened();
                    rollbacks.open({ version });
                  }}
                />
              ))}
            </TBody>
          </Table>
        </ScrollRegion>
      </Card>

      {compareFrom !== null && comparePair === null ? (
        <p role="status" className="tai-muted">
          Comparing from version {compareFrom} — pick another version, or Compare again to cancel.
        </p>
      ) : null}

      {selectedEntry !== undefined ? <SelectedVersionBody entry={selectedEntry} /> : null}

      {comparePair !== null ? (
        <CompareDialog
          from={comparePair.from}
          to={comparePair.to}
          fromBody={fromBody}
          toBody={toBody}
          onClose={closeCompare}
        />
      ) : null}

      {editingEntry !== undefined && onEditTags !== undefined ? (
        <EditTagsDialog
          record={record}
          version={editingEntry.version}
          initialTags={editingEntry.tags ?? []}
          onSave={onEditTags}
          lineEnds={lineEnds}
          onClose={() => {
            setEditingTags(null);
          }}
        />
      ) : null}

      {confirming !== null ? (
        <RollbackConfirmDialog
          key={rollbacks.key}
          version={confirming.version}
          record={record}
          extraDescription={rollbackConfirmDescription}
          onRollback={onRollback}
          onFailed={rollbacks.failureOfDialogAct(confirming, lineEnds.failed)}
          onClose={() => {
            closeRollback(confirming);
          }}
        />
      ) : null}
    </div>
  );
}
