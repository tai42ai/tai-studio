/**
 * The config soft-restart control on the Settings surface.
 *
 * `POST /api/config/reload` re-reads env from the config manager, resets the settings
 * caches, and re-initializes the deployment from its manifest, on the serving worker and
 * across the fleet; then it restarts, one at a time, the workers whose moved settings need
 * a new process. It is DISTINCT from the System page's fleet door
 * (`/api/fleet/reload-config`): this is the config surface's own "apply the saved
 * configuration" action, so it lives beside the config-mode card.
 *
 * The door is admin-`fenced` server-side, so the control gates on the caller's
 * projection reaching this exact route+method (`useCanWrite`): fail-closed (disabled)
 * while the projection is not ready, and hidden entirely once ready-and-denied so a
 * non-admin never sees a button that would 403.
 *
 * A confirm dialog owns the mutation. The outcome renders through the shared
 * `FleetReloadReport`, the same report the System page's reload mounts. A failed request
 * surfaces loudly inside the dialog, or under the button once the dialog is gone.
 */
import { apiRoutes, type FleetReloadResult, summarizeFleetReload } from '@tai42/api-client';
import {
  Button,
  ConfirmDialog,
  FleetReloadReport,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { configModeKey, envConfigKey, settingsSchemaKey } from './keys';

/**
 * The admin-only local soft-restart door. Admin-`fenced` server-side, so the control
 * gates on the caller's projection reaching this exact route+method.
 */
const RELOAD_ROUTE = apiRoutes.post_api_config_reload.path;

/**
 * The reload confirmation. Self-contained: it owns its mutation and is mounted only
 * while the operator confirms, so any close discards a prior error — a reopened dialog
 * starts clean. On success it invalidates the config reads the surface shows (so the
 * freshly loaded env/mode/schema are re-fetched) and hands the per-worker report back
 * through `onReloaded` for the card to render after this dialog unmounts.
 */
function ReloadConfigDialog({
  onReloaded,
  onFailed,
  onClose,
}: {
  readonly onReloaded: (result: FleetReloadResult) => void;
  /** Told each refusal, for the control's seat once the dialog is gone. */
  readonly onFailed: (error: unknown) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const reload = useMutation({
    mutationFn: () => api.reloadConfig(null),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: envConfigKey });
      void queryClient.invalidateQueries({ queryKey: configModeKey });
      void queryClient.invalidateQueries({ queryKey: settingsSchemaKey });
      onReloaded(result);
    },
    onError: onFailed,
  });

  return (
    <ConfirmDialog
      title="Reload configuration"
      confirmLabel="Reload config"
      pendingLabel="Reloading config"
      confirmVariant="primary"
      isPending={reload.isPending}
      failure={{ error: reload.error, scope: 'reload' }}
      onConfirm={() => {
        reload.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Soft-restart the deployment? Each worker re-reads its environment and reloads its manifest
        registries. A worker whose changed settings need a new process is then restarted, one at a
        time. No configuration is changed.
      </p>
    </ConfirmDialog>
  );
}

/** How the last reload ended, where the control says it: the per-worker report, kept once its
 *  dialog closes, or a refusal that landed once its dialog was gone. */
type ReloadEnd =
  | { readonly kind: 'reloaded'; readonly reply: FleetReloadResult }
  | { readonly kind: 'refused'; readonly error: unknown };

/**
 * The reload-configuration action for the Settings surface. Hidden for a caller whose
 * projection cannot reach the fenced door; disabled (fail-closed) until the projection
 * resolves.
 */
export function ReloadConfigButton(): ReactNode {
  const { state } = useCapabilities();
  const canReload = useCanWrite(RELOAD_ROUTE, 'POST');
  const ready = state.status === 'ready';
  const hide = ready && !canReload;

  const dialogs = useOpenDialog<{ readonly kind: 'reload' }>();
  const { dialog } = dialogs;
  const [reloadEnd, setReloadEnd] = useState<ReloadEnd | null>(null);

  if (hide) return null;

  return (
    <div className="tai-stack tai-stack-3">
      <div>
        <Button
          variant="primary"
          disabled={!canReload}
          onClick={() => {
            setReloadEnd(null);
            dialogs.open({ kind: 'reload' });
          }}
        >
          Reload configuration
        </Button>
      </div>

      {reloadEnd?.kind === 'reloaded' ? (
        <FleetReloadReport
          summary={summarizeFleetReload(reloadEnd.reply, null)}
          recycle={reloadEnd.reply.recycle}
          scope="reload"
        />
      ) : null}
      {reloadEnd?.kind === 'refused' ? (
        <WriteFailure error={reloadEnd.error} scope="reload" about="reload the configuration" />
      ) : null}

      {dialog !== null ? (
        <ReloadConfigDialog
          key={dialogs.key}
          onReloaded={(result) => {
            setReloadEnd({ kind: 'reloaded', reply: result });
            dialogs.close(dialog);
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, (error: unknown) => {
            setReloadEnd({ kind: 'refused', error });
          })}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </div>
  );
}
