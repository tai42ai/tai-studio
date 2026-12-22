/**
 * The verdicts of the MCP servers' reloads, held above both tables, and the reload one server's
 * row runs. A verdict is a refused request or a broadcast that did not converge.
 *
 * A server's is held by its name. A refusal is said under its row alone; an unconverged reload
 * also where the server has left the table it was reloaded from. A new reload of the server, a
 * reload of every unbound server that lists it, and its deregister each end it. The reload of
 * every unbound server has one of its own, a refused one ended by any new reload or by a
 * deregister's opening, an unconverged one by a new reload of them all.
 */
import {
  type FleetReportSummary,
  isFleetReportFailure,
  summarizeFleetResult,
} from '@tai42/api-client';
import { FleetReport, TD, TR, useApi, WriteFailure } from '@tai42/studio-sdk';
import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';

import { invalidateMcpStatus } from './mcp-status-refresh';

/** The table whose row sent a reload. */
export type McpServerTable = 'bound' | 'unbound';

type ReloadVerdict =
  | { readonly kind: 'refused'; readonly error: unknown }
  | { readonly kind: 'unconverged'; readonly summary: FleetReportSummary };

type ServerReloadVerdict = ReloadVerdict & { readonly table: McpServerTable };

export interface ReloadVerdicts {
  readonly byTitle: ReadonlyMap<string, ServerReloadVerdict>;
  readonly set: (title: string, verdict: ServerReloadVerdict) => void;
  /** Ends the verdicts of the named servers. */
  readonly forget: (titles: readonly string[]) => void;
  /** The verdict of the reload of every unbound server. */
  readonly all: ReloadVerdict | null;
  readonly setAll: (verdict: ReloadVerdict | null) => void;
  /** Ends `all` where it is a refusal. */
  readonly endRefusedAll: () => void;
}

/** The newest reload verdict of each server that has one, and that of the reload of them all. */
export function useReloadVerdicts(): ReloadVerdicts {
  const [byTitle, setByTitle] = useState<ReadonlyMap<string, ServerReloadVerdict>>(new Map());
  const [all, setAll] = useState<ReloadVerdict | null>(null);
  return useMemo(
    () => ({
      byTitle,
      set: (title, verdict) => {
        setByTitle((current) => new Map(current).set(title, verdict));
      },
      forget: (titles) => {
        setByTitle((current) => new Map([...current].filter(([title]) => !titles.includes(title))));
      },
      all,
      setAll,
      endRefusedAll: () => {
        setAll((current) => (current?.kind === 'refused' ? null : current));
      },
    }),
    [byTitle, all],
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
      verdicts.forget([title]);
      verdicts.endRefusedAll();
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
          <WriteFailure error={verdict.error} scope={`reload ${title}`} />
        ) : (
          <FleetReport summary={verdict.summary} action="reload" scope={`reload ${table} server`} />
        )}
      </TD>
    </TR>
  );
}

/** The servers whose reload `table` sent did not converge and that left its `titles`. */
export function departedServers(
  verdicts: ReloadVerdicts,
  table: McpServerTable,
  titles: readonly string[],
): readonly string[] {
  return [...verdicts.byTitle]
    .filter(
      ([title, verdict]) =>
        verdict.kind === 'unconverged' && verdict.table === table && !titles.includes(title),
    )
    .map(([title]) => title);
}

/** The reports of servers that left the table they were reloaded from, each naming its server. */
export function DepartedVerdicts({
  titles,
  verdicts,
}: {
  readonly titles: readonly string[];
  readonly verdicts: ReloadVerdicts;
}): ReactNode {
  return titles.map((title) => {
    const verdict = verdicts.byTitle.get(title);
    if (verdict?.kind !== 'unconverged') return null;
    return (
      <FleetReport
        key={title}
        summary={verdict.summary}
        action="reload"
        scope={`reload ${title}`}
      />
    );
  });
}

/** The table's last row, carrying the reports of the servers that left it. */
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
