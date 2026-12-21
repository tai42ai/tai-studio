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
  type FleetResult,
  summarizeFleetResult,
  type ToolAdminArgs,
} from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  errorMessage,
  ErrorState,
  Field,
  FleetReport,
  Stack,
  TextInput,
  toolMetaKey,
  useApi,
  useCanWrite,
  useOpenDialog,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { toolsListKey } from './keys';

/** The fenced live-registry doors — each gated on its OWN route. */
const TOOL_RELOAD_ROUTE = apiRoutes.post_api_tools_reload.path;
const TOOL_REMOVE_ROUTE = apiRoutes.post_api_tools_remove.path;

/** Re-read what the live registry feeds: the catalog list and the overlay. */
function useInvalidateCatalog(): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: toolsListKey });
    await queryClient.invalidateQueries({ queryKey: toolMetaKey });
  };
}

function RemoveToolDialog({
  tool,
  onRemoved,
  onFailed,
  onClose,
}: {
  readonly tool: ToolAdminArgs;
  readonly onRemoved: (result: FleetResult) => void;
  /** Told each refusal, for the card's seat once the dialog is gone. */
  readonly onFailed: (error: unknown) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const invalidateCatalog = useInvalidateCatalog();
  const remove = useMutation({
    mutationFn: () => api.removeTool(tool),
    onSuccess: async (result) => {
      await invalidateCatalog();
      onRemoved(result);
      onClose();
    },
    onError: onFailed,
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
      failure={{ error: remove.error, scope: 'remove' }}
    >
      <p style={{ margin: 0 }}>
        Remove <strong style={{ fontFamily: 'var(--tai-font-mono)' }}>{tool.name}</strong> (kind{' '}
        <strong style={{ fontFamily: 'var(--tai-font-mono)' }}>{tool.kind}</strong>) from the live
        registry? Reload it to bring it back.
      </p>
    </ConfirmDialog>
  );
}

/** How the card's last remove ended, where the card says it: the removal's report, or a refusal
 *  that landed once its dialog was gone. */
type RemoveEnd =
  | { readonly kind: 'removed'; readonly result: FleetResult }
  | { readonly kind: 'refused'; readonly error: unknown; readonly name: string };

export function ToolAdminCard(): ReactNode {
  const api = useApi();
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
  const [removeEnd, setRemoveEnd] = useState<RemoveEnd | null>(null);

  const reload = useMutation({
    mutationFn: (args: ToolAdminArgs) => api.reloadTool(args),
    onSuccess: invalidateCatalog,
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
                setRemoveEnd(null);
                dialogs.open(args);
              }}
            >
              Remove tool
            </Button>
          ) : null}
          {reload.isSuccess ? <Badge variant="success">Reloaded</Badge> : null}
        </div>
        {reload.isError ? <ErrorState message={errorMessage(reload.error)} /> : null}
        {/* Each op broadcasts a registry change to the fleet; surface any failed
            propagation honestly (nothing on a converged / lone-worker op). */}
        {reload.isSuccess ? (
          <FleetReport summary={summarizeFleetResult(reload.data)} action="reload" scope="reload" />
        ) : null}
        {removeEnd?.kind === 'removed' ? (
          <FleetReport
            summary={summarizeFleetResult(removeEnd.result)}
            action="remove"
            scope="remove"
          />
        ) : null}
        {removeEnd?.kind === 'refused' ? (
          <WriteFailure
            error={removeEnd.error}
            scope="remove"
            about={`remove tool ${removeEnd.name}`}
          />
        ) : null}
      </Stack>
      {dialog !== null ? (
        <RemoveToolDialog
          key={dialogs.key}
          tool={dialog}
          onRemoved={(result) => {
            setRemoveEnd({ kind: 'removed', result });
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, (error: unknown) => {
            setRemoveEnd({ kind: 'refused', error, name: dialog.name });
          })}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
