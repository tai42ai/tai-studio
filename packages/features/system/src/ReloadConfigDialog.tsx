/**
 * The reload-config confirmation. A self-contained dialog that owns its own mutation
 * and is mounted only while the operator is confirming, so any close discards the
 * mutation's error state — a reopened dialog always starts clean. On success it
 * invalidates what a reload changes (the census, the plugin kinds, the backend) and hands the
 * per-worker fleet report, with the targets it was sent for, back through `onReloaded` so the
 * card can render it after this (now-unmounted) dialog closes.
 */
import type { FleetReloadResult } from '@tai42/api-client';
import { ConfirmDialog, useApi, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { backendInfoKey, fleetWorkersKey, systemKindsKey } from './keys';

const SCOPE = 'reload';

/** The reload as its refusal names it, from the workers it was sent for. */
function reloadOf(targets: readonly string[] | null): string {
  return `reload the config of ${targets === null ? 'every worker' : targets.join(', ')}`;
}

export interface ReloadConfigDialogProps {
  readonly targets: string[] | null;
  readonly onReloaded: (result: FleetReloadResult, sentTargets: string[] | null) => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function ReloadConfigDialog({
  targets,
  onReloaded,
  onFailed,
  onClose,
}: ReloadConfigDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const reload = useMutation({
    mutationFn: (sentTargets: string[] | null) => api.reloadFleetConfig(sentTargets),
    onSuccess: (result, sentTargets) => {
      for (const queryKey of [fleetWorkersKey, systemKindsKey, backendInfoKey]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      onReloaded(result, sentTargets);
    },
    onError: (error, sentTargets) => {
      onFailed({ error, scope: SCOPE, about: reloadOf(sentTargets) });
    },
  });

  return (
    <ConfirmDialog
      title="Reload worker config"
      confirmLabel="Reload config"
      pendingLabel="Reloading config"
      confirmVariant="primary"
      isPending={reload.isPending}
      failure={{ error: reload.error, scope: SCOPE }}
      onConfirm={() => {
        reload.mutate(targets);
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        {targets === null
          ? 'Soft-restart every worker in the fleet? '
          : `Soft-restart ${String(targets.length)} selected worker${targets.length === 1 ? '' : 's'}? `}
        Each targeted worker re-reads its environment and reloads its manifest registries. A
        targeted worker whose changed settings need a new process is then restarted, one at a time.
      </p>
    </ConfirmDialog>
  );
}
