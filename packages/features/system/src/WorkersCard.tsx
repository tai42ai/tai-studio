/**
 * The worker-fleet census + the reload-config action. The census reads bus presence
 * directly and needs no backend, so it renders independently of the backend identity;
 * a failed presence read surfaces as a loud error, never a fabricated empty fleet.
 *
 * The census is an UNFENCED read (never gated). The reload is the admin-only fleet
 * soft-restart: it gates on the caller reaching `POST /api/fleet/reload-config`. Fail
 * closed while the projection is not ready; once ready and denied, the button is not
 * rendered so a non-admin never sees a control that 403s.
 */
import { apiRoutes, type FleetReloadResult, summarizeFleetReload } from '@tai42/api-client';
import {
  Button,
  Card,
  EmptyState,
  errorMessage,
  ErrorState,
  FleetReloadReport,
  Skeleton,
  Spinner,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
  useRegisterRefreshableRead,
  useWriteLine,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { cardHeaderStyle, readOnlyNoteStyle } from './cardChrome';
import { FleetWorkersTable } from './FleetWorkersTable';
import { fleetWorkersKey } from './keys';
import { ReloadConfigDialog } from './ReloadConfigDialog';
import { useWorkerSelection } from './useWorkerSelection';

/** The fleet census poll cadence; react-query pauses the interval on a hidden tab. */
const FLEET_POLL_MS = 5000;

/** The admin-fenced reload route the reload control gates on (projection ⊆ gate). */
const FLEET_RELOAD_ROUTE = apiRoutes.post_api_fleet_reload_config.path;

/** The newest landed reload, whose per-worker report the card keeps once its dialog closes. */
interface LandedReload {
  readonly reply: FleetReloadResult;
  readonly targets: string[] | null;
}

/** The open reload confirm, holding the workers it was opened for, `null` for all. */
interface ReloadConfirm {
  readonly kind: 'reload';
  readonly targets: string[] | null;
}

export function WorkersCard(): ReactNode {
  const api = useApi();
  const workers = useQuery({
    queryKey: fleetWorkersKey,
    queryFn: ({ signal }) => api.listFleetWorkers(signal),
    refetchInterval: FLEET_POLL_MS,
  });
  useRegisterRefreshableRead(workers);

  const { state } = useCapabilities();
  const canReloadFleet = useCanWrite(FLEET_RELOAD_ROUTE, 'POST');
  const hideReload = state.status === 'ready' && !canReloadFleet;

  const dialogs = useOpenDialog<ReloadConfirm>();
  const { dialog } = dialogs;
  const { ends, line: refusalLine } = useWriteLine(null);
  const [landed, setLanded] = useState<LandedReload | null>(null);

  const rows = workers.data?.workers ?? [];
  const selection = useWorkerSelection(rows);

  let body: ReactNode;
  if (workers.isPending) {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
        <Skeleton height={32} />
        <Skeleton height={32} />
        <Skeleton height={32} />
      </div>
    );
  } else if (workers.isLoadingError) {
    body = (
      <ErrorState message={errorMessage(workers.error)} onRetry={() => void workers.refetch()} />
    );
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        title="No live workers"
        description="No workers are currently registered in the fleet census."
      />
    );
  } else {
    body = (
      <FleetWorkersTable
        workers={rows}
        selected={selection.selected}
        allSelected={selection.allSelected}
        onToggle={selection.toggle}
        onToggleAll={selection.toggleAll}
      />
    );
  }

  return (
    <Card>
      <div style={cardHeaderStyle}>
        <h2 className="tai-card-title">Workers{workers.data ? ` (${String(rows.length)})` : ''}</h2>
        <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
          <Button
            onClick={() => void workers.refetch()}
            disabled={workers.isFetching}
            aria-label="Refresh workers"
          >
            {workers.isFetching ? <Spinner label="Refreshing workers" /> : null}
            Refresh
          </Button>
          {hideReload ? null : (
            <Button
              variant="primary"
              disabled={!canReloadFleet}
              onClick={() => {
                // Starting a fresh reload clears any prior outcome before the clean dialog mounts.
                ends.opened();
                setLanded(null);
                dialogs.open({ kind: 'reload', targets: selection.targets });
              }}
            >
              {selection.reloadLabel}
            </Button>
          )}
        </div>
      </div>

      {hideReload ? (
        <p
          role="status"
          data-testid="reload-read-only-note"
          style={{ ...readOnlyNoteStyle, marginBottom: 'var(--tai-space-4)' }}
        >
          Reloading worker config is an admin action.
        </p>
      ) : null}

      {landed === null ? null : (
        <div style={{ marginBottom: 'var(--tai-space-4)' }}>
          <FleetReloadReport
            summary={summarizeFleetReload(landed.reply, landed.targets)}
            recycle={landed.reply.recycle}
            scope="reload"
          />
        </div>
      )}
      {refusalLine === null ? null : (
        <div style={{ marginBottom: 'var(--tai-space-4)' }}>
          <WriteFailure {...refusalLine} />
        </div>
      )}

      {body}

      {dialog !== null ? (
        <ReloadConfigDialog
          key={dialogs.key}
          targets={dialog.targets}
          onReloaded={(reply, targets) => {
            setLanded({ reply, targets });
            dialogs.close(dialog);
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
