/**
 * App-tool live-registry administration — the `POST /api/tools/reload` and
 * `POST /api/tools/remove` doors surfaced on the Tools page. Each re-registers or
 * removes ONE app tool from the running registry by its reloader `kind` (the key a
 * plugin registered its reloader under, e.g. `example_tool`) and `name`, applied on
 * this worker and broadcast to the fleet.
 *
 * The identifying `kind` is not carried by any catalog read the Studio can enumerate,
 * so this is a deliberate power-user FORM (kind + name) rather than a per-row button:
 * the operator names the tool to act on. Reload is non-destructive; Remove detaches a
 * live tool, so it asks the house confirm first. Both are fenced server-side; a refusal
 * (unknown kind, reload-gated) surfaces loudly. The card only renders for a caller whose
 * projection can reach the fenced doors.
 */
import {
  apiRoutes,
  type FleetReportSummary,
  type FleetResult,
  isFleetReportFailure,
  summarizeFleetResult,
  type ToolAdminArgs,
} from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  FleetReport,
  readAgain,
  Stack,
  TextInput,
  toolMetaKey,
  useApi,
  useCanWrite,
  useOpenDialog,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { toolSchemaKey, toolsListKey } from './keys';

/** The fenced live-registry doors — each gated on its OWN route. */
const TOOL_RELOAD_ROUTE = apiRoutes.post_api_tools_reload.path;
const TOOL_REMOVE_ROUTE = apiRoutes.post_api_tools_remove.path;

/** Re-read what the live registry feeds every screen: the catalog list and the overlay. */
function useInvalidateCatalog(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: toolsListKey });
    await queryClient.invalidateQueries({ queryKey: toolMetaKey });
  };
}

/** The reload of one tool, as its report and its failure name it. */
const reloadOf = (tool: ToolAdminArgs): string => `reload tool ${tool.name}`;

/** The removal of one tool, as its report and its failure name it. */
const removalOf = (tool: ToolAdminArgs): string => `remove tool ${tool.name}`;

function RemoveToolDialog({
  tool,
  onRemoved,
  onFailed,
  onClose,
}: {
  readonly tool: ToolAdminArgs;
  readonly onRemoved: (result: FleetResult) => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const invalidateCatalog = useInvalidateCatalog();
  const scope = removalOf(tool);
  const remove = useMutation({
    mutationFn: () => api.removeTool(tool),
    onSuccess: async (result) => {
      await invalidateCatalog();
      onRemoved(result);
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope, about: scope });
    },
  });
  return (
    <ConfirmDialog
      title="Remove app tool"
      confirmLabel="Remove tool"
      pendingLabel={`Removing ${tool.name}`}
      onConfirm={() => {
        remove.mutate();
      }}
      onClose={onClose}
      isPending={remove.isPending}
      failure={{ error: remove.error, scope }}
    >
      <p style={{ margin: 0 }}>
        Remove <strong style={{ fontFamily: 'var(--tai-font-mono)' }}>{tool.name}</strong> (kind{' '}
        <strong style={{ fontFamily: 'var(--tai-font-mono)' }}>{tool.kind}</strong>) from the live
        registry? Reload it to bring it back.
      </p>
    </ConfirmDialog>
  );
}

/** A removal the fleet has not wholly applied, with the name its report carries. */
interface RemovalReport {
  readonly scope: string;
  readonly summary: FleetReportSummary;
}

export function ToolAdminCard(): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const invalidateCatalog = useInvalidateCatalog();
  // Reload and Remove are SEPARATE doors; each affordance gates on its own route so a
  // caller fenced to one is never shown the other (a door that can only refuse is never
  // offered). The card renders when EITHER is reachable.
  const canReload = useCanWrite(TOOL_RELOAD_ROUTE, 'POST');
  const canRemove = useCanWrite(TOOL_REMOVE_ROUTE, 'POST');
  const [kind, setKind] = useState('');
  const [name, setName] = useState('');
  const dialogs = useOpenDialog<ToolAdminArgs>();
  const { dialog } = dialogs;
  const { ends, line: refusalLine } = useWriteLine(null);
  const [removal, setRemoval] = useState<RemovalReport | null>(null);

  const reload = useMutation({
    mutationFn: (args: ToolAdminArgs) => api.reloadTool(args),
    onSuccess: async (_result, { name: reloaded }) => {
      await Promise.all([invalidateCatalog(), readAgain(queryClient, toolSchemaKey(reloaded))]);
    },
  });

  // A card whose every door can only refuse is never offered.
  if (!canReload && !canRemove) return null;

  const trimmedKind = kind.trim();
  const trimmedName = name.trim();
  const ready = trimmedKind !== '' && trimmedName !== '';
  const args: ToolAdminArgs = { kind: trimmedKind, name: trimmedName };

  return (
    <Card>
      <Stack>
        <h2 className="tai-card-title">App tool administration</h2>
        <p className="tai-muted" style={{ margin: 0, fontSize: 'var(--tai-text-sm)' }}>
          Reload re-registers one app tool from its stored definition; Remove detaches it from the
          live registry. Name the tool by its reloader kind and name.
        </p>
        <Field label="Kind" description="The tool reloader kind (e.g. example_tool).">
          <TextInput
            value={kind}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setKind(event.target.value);
            }}
          />
        </Field>
        <Field label="Name" description="The tool name within that kind.">
          <TextInput
            value={name}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </Field>
        <div style={{ display: 'flex', gap: 'var(--tai-space-3)', alignItems: 'center' }}>
          {canReload ? (
            <Button
              type="button"
              variant="primary"
              disabled={!ready}
              onClick={() => {
                reload.mutate(args);
              }}
              pending={reload.isPending}
              pendingLabel="Reloading tool"
            >
              Reload tool
            </Button>
          ) : null}
          {canRemove ? (
            <Button
              type="button"
              variant="danger"
              disabled={!ready}
              onClick={() => {
                ends.opened();
                setRemoval(null);
                dialogs.open(args);
              }}
            >
              Remove tool
            </Button>
          ) : null}
          {reload.isSuccess ? <Badge variant="success">Reloaded</Badge> : null}
        </div>
        {reload.isError ? (
          <WriteFailure
            error={reload.error}
            scope={reloadOf(reload.variables)}
            about={reloadOf(reload.variables)}
          />
        ) : null}
        {/* Each op broadcasts a registry change to the fleet; surface any failed
            propagation honestly (nothing on a converged / lone-worker op). */}
        {reload.isSuccess ? (
          <FleetReport
            summary={summarizeFleetResult(reload.data)}
            action="reload"
            scope={reloadOf(reload.variables)}
          />
        ) : null}
        {removal === null ? null : <FleetReport {...removal} action="remove" />}
        {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      </Stack>
      {dialog !== null ? (
        <RemoveToolDialog
          key={dialogs.key}
          tool={dialog}
          onRemoved={(result) => {
            const summary = summarizeFleetResult(result);
            // A converged removal says nothing, so it leaves an earlier removal's report.
            if (isFleetReportFailure(summary)) setRemoval({ scope: removalOf(dialog), summary });
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, ends.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
