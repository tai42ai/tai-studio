/**
 * Granular manifest-section editing on the artifact page (Administration) — the
 * `tools` / `agents` per-entry add-remove doors and the `api_tools` include/exclude
 * list edits, each a thin surface over its server door:
 *
 *  - `POST /api/tools-config/entries` / `DELETE …/{title}` (and the agents twins) —
 *    add or replace one entry by title, or remove one by title.
 *  - `POST /api/api-tools` — add/remove names on the include/exclude lists by delta.
 *
 * The manifest read serves `mcp`, `user_tools` and the extension settings, never the
 * `tools`/`agents` entries or the `api_tools` lists, so this is a deliberate DELTA surface: an entry is added by pasting
 * its JSON (title validated client-side) and removed by naming its title; an api-tools
 * name is added to / removed from a list by name. Every write crosses the config
 * pipeline and reloads the fleet, so a save re-reads the manifest artifact and the MCP
 * status and reports its fleet outcome: any failed propagation, the workers left awaiting a
 * restart, and the recycle roll it ran. Removing an entry is destructive and asks the house
 * confirm; taking a name off an `api_tools` list does not, since the same form adds it again.
 * Each section renders only for a caller whose projection can reach its door.
 */
import type { ApiClient } from '@tai42/api-client';
import { apiRoutes, summarizeFleetFanout } from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  FleetOutcomeReport,
  hasFleetOutcome,
  Select,
  Stack,
  Textarea,
  TextInput,
  useApi,
  useCanWrite,
  useOpenDialog,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { type ApplyFanout, refreshAfterSectionWrite, useEntrySection } from './use-entry-section';

/** The removal of one entry, as its report and its failure name it. */
const removalOf = (noun: string, title: string): string => `remove ${noun} entry ${title}`;

function RemoveEntryDialog({
  noun,
  title,
  remove,
  onRemoved,
  onFailed,
  onClose,
}: {
  readonly noun: string;
  readonly title: string;
  readonly remove: (title: string) => Promise<ApplyFanout>;
  readonly onRemoved: (result: ApplyFanout) => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const scope = removalOf(noun, title);
  const removal = useMutation({
    mutationFn: () => remove(title),
    onSuccess: async (result) => {
      await refreshAfterSectionWrite(queryClient);
      onRemoved(result);
    },
    onError: (error) => {
      onFailed({ error, scope, about: scope });
    },
  });
  return (
    <ConfirmDialog
      title={`Remove ${noun} entry`}
      confirmLabel={`Remove ${noun} entry`}
      pendingLabel={`Removing ${title}`}
      onConfirm={() => {
        removal.mutate();
      }}
      onClose={onClose}
      isPending={removal.isPending}
      failure={{ error: removal.error, scope }}
    >
      <p style={{ margin: 0 }}>
        Remove the {noun} entry{' '}
        <strong style={{ fontFamily: 'var(--tai-font-mono)' }}>{title}</strong> from the manifest?
        This reloads the fleet.
      </p>
    </ConfirmDialog>
  );
}

/** A removal with something to report, with the name its report carries. */
interface RemovalReport {
  readonly scope: string;
  readonly result: ApplyFanout;
}

/** One section's remove-by-title control, its confirm, the last removal with something to
 *  report, and the refusal of one whose dialog was gone. */
function EntryRemoval({
  noun,
  remove,
}: {
  readonly noun: string;
  readonly remove: (title: string) => Promise<ApplyFanout>;
}): ReactNode {
  const [draft, setDraft] = useState('');
  const { ends, line: refusalLine } = useWriteLine(null);
  const [report, setReport] = useState<RemovalReport | null>(null);
  const dialogs = useOpenDialog<{ readonly title: string }>();
  const { dialog } = dialogs;
  return (
    <>
      <Field label={`Remove ${noun} entry`} description="The title of the entry to remove.">
        <TextInput
          value={draft}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
      </Field>
      <div>
        <Button
          type="button"
          variant="danger"
          disabled={draft.trim() === ''}
          onClick={() => {
            ends.opened();
            setReport(null);
            // A stored title keeps the spaces around it, so it is sent as typed.
            dialogs.open({ title: draft });
          }}
        >
          Remove {noun} entry
        </Button>
      </div>
      {report === null ? null : (
        <FleetOutcomeReport
          summary={summarizeFleetFanout(report.result)}
          recycle={report.result.recycle}
          scope={report.scope}
        />
      )}
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      {dialog !== null ? (
        <RemoveEntryDialog
          key={dialogs.key}
          noun={noun}
          title={dialog.title}
          remove={remove}
          onRemoved={(result) => {
            if (hasFleetOutcome(summarizeFleetFanout(result), result.recycle)) {
              setReport({ scope: removalOf(noun, dialog.title), result });
            }
            // A title typed since the dialog was left is another removal's.
            if (dialogs.close(dialog)) setDraft('');
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, ends.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </>
  );
}

/** One section's add-entries + remove-by-title surface (tools or agents). The remove
 *  affordance rides its OWN door (a DELETE, distinct from add's POST), so it is gated
 *  separately: `canRemove` withdraws it for a caller whose projection cannot reach it. */
function EntrySectionEditor({
  legend,
  addLabel,
  canRemove,
  add,
  remove,
}: {
  readonly legend: string;
  /** The singular noun for prose ("tool" / "agent"). */
  readonly addLabel: string;
  /** Whether the caller's projection reaches this section's DELETE door. */
  readonly canRemove: boolean;
  readonly add: (entries: unknown[], replace: boolean) => Promise<ApplyFanout>;
  readonly remove: (title: string) => Promise<ApplyFanout>;
}): ReactNode {
  const { text, setText, replace, setReplace, parseError, addMutation, onAdd } =
    useEntrySection(add);
  const addWrite = `add ${addLabel} entries`;

  return (
    <Stack>
      <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>{legend}</h3>
      <Field
        label={`Add ${addLabel} entries`}
        description={`A JSON ${addLabel} entry object, or an array of them. Each needs a unique "title".`}
        error={parseError}
      >
        <Textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
          rows={5}
          spellCheck={false}
          style={{ fontFamily: 'var(--tai-font-mono)' }}
        />
      </Field>
      <label style={{ display: 'flex', gap: 'var(--tai-space-2)', alignItems: 'center' }}>
        <input
          type="checkbox"
          checked={replace}
          onChange={(event) => {
            setReplace(event.target.checked);
          }}
        />
        <span style={{ fontSize: 'var(--tai-text-sm)' }}>
          Replace an existing {addLabel} entry with the same title
        </span>
      </label>
      <div style={{ display: 'flex', gap: 'var(--tai-space-3)', alignItems: 'center' }}>
        <Button
          type="button"
          variant="primary"
          onClick={onAdd}
          pending={addMutation.isPending}
          pendingLabel={`Adding ${addLabel} entries`}
        >
          Add {addLabel} entries
        </Button>
        <span role="status">
          {addMutation.isSuccess ? <Badge variant="success">Added</Badge> : null}
        </span>
      </div>
      {addMutation.isError ? <WriteFailure error={addMutation.error} scope={addWrite} /> : null}
      {addMutation.isSuccess ? (
        <FleetOutcomeReport
          summary={summarizeFleetFanout(addMutation.data)}
          recycle={addMutation.data.recycle}
          scope={addWrite}
        />
      ) : null}

      {/* The remove door (a DELETE) is gated apart from add — a caller who can add but
          not delete is never shown a remove control that can only 403 on submit. */}
      {canRemove ? <EntryRemoval noun={addLabel} remove={remove} /> : null}
    </Stack>
  );
}

type ApiToolsList = 'include' | 'exclude';
type ApiToolsAction = 'add' | 'remove';

/** The name the api_tools edit's report and failure carry. */
const API_TOOLS_WRITE = 'api_tools';

/** The api_tools include/exclude list editor: add/remove one name on either list by
 *  delta (there is no read of the current lists, so this edits by name). */
function ApiToolsEditor({ api }: { readonly api: ApiClient }): ReactNode {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [list, setList] = useState<ApiToolsList>('include');

  const edit = useMutation({
    mutationFn: (args: { list: ApiToolsList; action: ApiToolsAction; name: string }) => {
      const field = `${args.list}_${args.action}` as const;
      return api.updateApiTools({ [field]: [args.name] });
    },
    onSuccess: async (_reply, sent) => {
      await refreshAfterSectionWrite(queryClient);
      // A name typed while the edit ran is the next edit's.
      setName((current) => (current.trim() === sent.name ? '' : current));
    },
  });

  const trimmed = name.trim();
  const run = (action: ApiToolsAction): void => {
    if (trimmed === '') return;
    edit.mutate({ list, action, name: trimmed });
  };
  const inFlight = edit.isPending ? edit.variables.action : undefined;

  return (
    <Stack>
      <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>API tools</h3>
      <p className="tai-muted" style={{ margin: 0, fontSize: 'var(--tai-text-sm)' }}>
        Curate which operations the api_tools surface projects. Add or remove one name on the
        include or exclude list.
      </p>
      <Field label="Operation name">
        <TextInput
          value={name}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </Field>
      <Field label="List">
        <Select
          aria-label="List"
          value={list}
          onValueChange={(next) => {
            setList(next as ApiToolsList);
          }}
          options={[
            { value: 'include', label: 'Include' },
            { value: 'exclude', label: 'Exclude' },
          ]}
        />
      </Field>
      <div style={{ display: 'flex', gap: 'var(--tai-space-3)', alignItems: 'center' }}>
        <Button
          type="button"
          variant="primary"
          disabled={trimmed === '' || edit.isPending}
          onClick={() => {
            run('add');
          }}
          pending={inFlight === 'add'}
          pendingLabel="Updating api_tools"
        >
          Add name
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={trimmed === '' || edit.isPending}
          onClick={() => {
            run('remove');
          }}
          pending={inFlight === 'remove'}
          pendingLabel="Updating api_tools"
        >
          Remove name
        </Button>
        <span role="status">
          {edit.isSuccess ? <Badge variant="success">Updated</Badge> : null}
        </span>
      </div>
      {edit.isError ? <WriteFailure error={edit.error} scope={API_TOOLS_WRITE} /> : null}
      {edit.isSuccess ? (
        <FleetOutcomeReport
          summary={summarizeFleetFanout(edit.data)}
          recycle={edit.data.recycle}
          scope={API_TOOLS_WRITE}
        />
      ) : null}
    </Stack>
  );
}

/**
 * The manifest-sections editor card: granular per-entry add/remove for the `tools` and
 * `agents` sections plus the `api_tools` list edits. Each section is gated on its own
 * write door; the card renders only when at least one is reachable.
 */
export function ManifestSectionsCard(): ReactNode {
  const api = useApi();
  const canTools = useCanWrite(apiRoutes.post_api_tools_config_entries.path, 'POST');
  const canAgents = useCanWrite(apiRoutes.post_api_agents_config_entries.path, 'POST');
  const canApiTools = useCanWrite(apiRoutes.post_api_api_tools.path, 'POST');
  // Remove rides a DYNAMIC per-title door (`DELETE /api/{…}-config/entries/{title}`),
  // distinct from add's POST, gated on its template path with `DELETE` (projection ⊆
  // gate).
  const canRemoveTools = useCanWrite(
    apiRoutes.delete_api_tools_config_entries_title.path,
    'DELETE',
  );
  const canRemoveAgents = useCanWrite(
    apiRoutes.delete_api_agents_config_entries_title.path,
    'DELETE',
  );

  if (!canTools && !canAgents && !canApiTools) return null;

  return (
    <Card>
      <Stack gap={6}>
        <div>
          <h2 style={{ margin: 0, fontSize: 'var(--tai-text-lg)' }}>Manifest sections</h2>
          <p className="tai-muted" style={{ margin: 0, fontSize: 'var(--tai-text-sm)' }}>
            Add or remove individual entries in the manifest&apos;s configuration sections. Each
            change persists and reloads the fleet.
          </p>
        </div>
        {canTools ? (
          <EntrySectionEditor
            legend="Tools"
            addLabel="tool"
            canRemove={canRemoveTools}
            add={(entries, replace) => api.addToolsEntries(entries, replace)}
            remove={(title) => api.removeToolsEntry(title)}
          />
        ) : null}
        {canAgents ? (
          <EntrySectionEditor
            legend="Agents"
            addLabel="agent"
            canRemove={canRemoveAgents}
            add={(entries, replace) => api.addAgentsEntries(entries, replace)}
            remove={(title) => api.removeAgentsEntry(title)}
          />
        ) : null}
        {canApiTools ? <ApiToolsEditor api={api} /> : null}
      </Stack>
    </Card>
  );
}
