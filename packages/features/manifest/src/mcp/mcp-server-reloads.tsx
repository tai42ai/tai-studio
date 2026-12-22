/**
 * One MCP server's reload: the write its row's button runs, and its verdict — a refused
 * request, or a broadcast that did not converge — held by server name above both tables, so it
 * is still said where the server has left the table it was reloaded from. A new reload of the
 * server clears it.
 */
import {
  type FleetReportSummary,
  isFleetReportFailure,
  summarizeFleetResult,
} from '@tai42/api-client';
import { errorMessage, ErrorState, FleetReport, TD, TR, useApi } from '@tai42/studio-sdk';
import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';

import { invalidateMcpStatus } from './mcp-status-refresh';

/** The table whose row sent a reload. */
export type McpServerTable = 'bound' | 'unbound';

type ReloadVerdict = { readonly table: McpServerTable } & (
  | { readonly kind: 'refused'; readonly error: unknown }
  | { readonly kind: 'unconverged'; readonly summary: FleetReportSummary }
);

export interface ReloadVerdicts {
  readonly byTitle: ReadonlyMap<string, ReloadVerdict>;
  /** Sets the server's verdict; `null` clears it. */
  readonly set: (title: string, verdict: ReloadVerdict | null) => void;
}

/** The newest reload verdict of each server that has one. */
export function useReloadVerdicts(): ReloadVerdicts {
  const [byTitle, setByTitle] = useState<ReadonlyMap<string, ReloadVerdict>>(new Map());
  return useMemo(
    () => ({
      byTitle,
      set: (title, verdict) => {
        setByTitle((current) => {
          const next = new Map(current);
          if (verdict === null) next.delete(title);
          else next.set(title, verdict);
          return next;
        });
      },
    }),
    [byTitle],
  );
}

/** The reload of `title`, sent from its row in `table`. */
export function useServerReload(
  title: string,
  table: McpServerTable,
  verdicts: ReloadVerdicts,
): UseMutationResult<unknown, Error, void> {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.reloadMcp(title),
    onMutate: () => {
      verdicts.set(title, null);
    },
    onSuccess: (result) => {
      const summary = summarizeFleetResult(result);
      if (isFleetReportFailure(summary)) {
        verdicts.set(title, { table, kind: 'unconverged', summary });
      }
      return invalidateMcpStatus(queryClient);
    },
    onError: (error) => {
      verdicts.set(title, { table, kind: 'refused', error });
    },
  });
}

/** The full-width row under a server's row carrying the verdict of the reload that row's table
 *  sent, or no row while there is none. */
export function ReloadVerdictRow({
  title,
  table,
  verdicts,
  colSpan,
}: {
  readonly title: string;
  readonly table: McpServerTable;
  readonly verdicts: ReloadVerdicts;
  readonly colSpan: number;
}): ReactNode {
  const verdict = verdicts.byTitle.get(title);
  if (verdict?.table !== table) return null;
  return (
    <TR>
      <TD colSpan={colSpan}>
        {verdict.kind === 'refused' ? (
          <ErrorState message={errorMessage(verdict.error)} />
        ) : (
          <FleetReport summary={verdict.summary} action="reload" scope={`reload ${table} server`} />
        )}
      </TD>
    </TR>
  );
}

/** The servers with a verdict of a reload `table` sent that are no longer among its `titles`. */
export function departedServers(
  verdicts: ReloadVerdicts,
  table: McpServerTable,
  titles: readonly string[],
): readonly string[] {
  return [...verdicts.byTitle]
    .filter(([title, verdict]) => verdict.table === table && !titles.includes(title))
    .map(([title]) => title);
}

/** The verdicts of servers that left the table they were reloaded from, each naming its server. */
export function DepartedVerdicts({
  titles,
  verdicts,
}: {
  readonly titles: readonly string[];
  readonly verdicts: ReloadVerdicts;
}): ReactNode {
  return titles.map((title) => {
    const verdict = verdicts.byTitle.get(title);
    if (verdict === undefined) return null;
    return verdict.kind === 'refused' ? (
      <ErrorState
        key={title}
        message={`Could not reload ${title}: ${errorMessage(verdict.error)}`}
      />
    ) : (
      <FleetReport
        key={title}
        summary={verdict.summary}
        action="reload"
        scope={`reload ${title}`}
      />
    );
  });
}

/** The table's last row, carrying the verdicts of the servers that left it. */
export function DepartedVerdictsRow({
  titles,
  verdicts,
  colSpan,
}: {
  readonly titles: readonly string[];
  readonly verdicts: ReloadVerdicts;
  readonly colSpan: number;
}): ReactNode {
  if (titles.length === 0) return null;
  return (
    <TR>
      <TD colSpan={colSpan}>
        <div className="tai-stack tai-stack-3">
          <DepartedVerdicts titles={titles} verdicts={verdicts} />
        </div>
      </TD>
    </TR>
  );
}
