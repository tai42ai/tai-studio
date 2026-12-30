/** The deregister of one MCP server: its confirm, and how it can fall short. */
import {
  type FleetReportSummary,
  isFleetReportFailure,
  summarizeFleetResult,
} from '@tai42/api-client';
import { ConfirmDialog, FleetReport, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { invalidateMcpStatus } from './mcp-status-refresh';

/** A deregister that fell short: refused, or landed on a fleet that did not converge on it. */
export type DeregisterShortfall =
  | { readonly kind: 'refused'; readonly error: unknown }
  | { readonly kind: 'unconverged'; readonly report: FleetReportSummary };

/** The deregister confirm: a destructive detach behind the house confirm. On a
 *  non-converged fan-out the honest report stays IN the dialog so the operator sees
 *  the stranded worker in context and closes explicitly; a converged detach closes it. */
export function DeregisterConfirmDialog({
  target,
  onFellShort,
  onLanded,
  onClose,
}: {
  readonly target: string;
  /** Told each shortfall, for the section's seat once the dialog is gone. */
  readonly onFellShort: (shortfall: DeregisterShortfall) => void;
  /** Told once the server accepted the deregister, whether or not the fleet converged on it. */
  readonly onLanded: () => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [report, setReport] = useState<FleetReportSummary | null>(null);
  const deregister = useMutation({
    mutationFn: () => api.deregisterMcp(target),
    onSuccess: async (result) => {
      onLanded();
      await invalidateMcpStatus(queryClient);
      const summary = summarizeFleetResult(result);
      if (!isFleetReportFailure(summary)) {
        onClose();
        return;
      }
      setReport(summary);
      onFellShort({ kind: 'unconverged', report: summary });
    },
    onError: (error) => {
      onFellShort({ kind: 'refused', error });
    },
  });
  return (
    <ConfirmDialog
      title="Deregister MCP server"
      confirmLabel="Deregister"
      pendingLabel={`Deregistering ${target}`}
      onConfirm={() => {
        deregister.mutate();
      }}
      onClose={onClose}
      isPending={deregister.isPending}
      failure={{ error: deregister.error, scope: 'deregister' }}
    >
      <p style={{ margin: 0 }}>
        Detach <strong style={{ fontFamily: 'var(--tai-font-mono)' }}>{target}</strong> and its
        tools from the live registry? The entry stays in the manifest: once the server is healthy,
        Reload configuration on the Settings page attaches it again.
      </p>
      {report !== null ? (
        <div style={{ marginTop: 'var(--tai-space-3)' }}>
          <FleetReport summary={report} action="deregister" scope="deregister" />
        </div>
      ) : null}
    </ConfirmDialog>
  );
}
