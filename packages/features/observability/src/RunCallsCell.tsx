/**
 * The Calls cell of a run: a disclosure counting the tool calls nested in it, over a
 * small table of them. A call of a shape this studio cannot read shows as it was served.
 */
import type { Run, RunCall } from '@tai42/api-client';
import {
  EMPTY_PLACEHOLDER,
  formatCost,
  JsonTree,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { settingText } from './RunConnectionsCell';

function CallConnection({ connection }: { readonly connection: RunCall['connection'] }): ReactNode {
  if (connection === null) return EMPTY_PLACEHOLDER;
  if ('setting' in connection) return settingText(connection.setting);
  return (
    <>
      <span className="tai-mono">{connection.connection_id}</span>
      {connection.shared ? ' shared' : null}
    </>
  );
}

function CallRow({ call }: { readonly call: NonNullable<Run['calls']>[number] }): ReactNode {
  if (!call.known) {
    return (
      <TR>
        <TD colSpan={4}>
          <JsonTree data={call.raw} defaultExpanded={false} label="Call" />
        </TD>
      </TR>
    );
  }
  const { name, attempts, cost_usd: costUsd, connection, principal } = call.entry;
  return (
    <TR>
      <TD>
        <div className="tai-mono">{name}</div>
        {principal == null ? null : <div className="tai-muted">{`as ${principal}`}</div>}
      </TD>
      <TD numeric>{attempts.length}</TD>
      <TD numeric>{formatCost(costUsd)}</TD>
      <TD style={{ whiteSpace: 'nowrap' }}>
        <CallConnection connection={connection} />
      </TD>
    </TR>
  );
}

export function RunCallsCell({ calls }: { readonly calls: Run['calls'] }): ReactNode {
  if (calls === null || calls.length === 0) return <TD>{EMPTY_PLACEHOLDER}</TD>;
  return (
    <TD>
      <details style={{ cursor: 'auto' }}>
        <summary style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
          {calls.length === 1 ? '1 call' : `${String(calls.length)} calls`}
        </summary>
        <Table>
          <THead>
            <TR>
              <TH>Name</TH>
              <TH numeric>Attempts</TH>
              <TH numeric>Cost</TH>
              <TH>Connection</TH>
            </TR>
          </THead>
          <TBody>
            {calls.map((call, index) => (
              <CallRow key={index} call={call} />
            ))}
          </TBody>
        </Table>
      </details>
    </TD>
  );
}
