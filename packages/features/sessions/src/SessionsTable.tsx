/**
 * The caller's sessions as one table, in the server's order. Each row's label is the link that
 * opens it; a pointer click anywhere else on the row opens it too.
 *
 * SAFETY: ids, names and keys are server-supplied strings, rendered as ESCAPED text through the
 * DS components, never an HTML sink.
 */
import type { schemas } from '@tai42/api-client';
import {
  AppLink,
  Badge,
  Card,
  EMPTY_PLACEHOLDER,
  formatTimestamp,
  openTargetProps,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useAppNavigate,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { sessionLabel } from './session-label';
import { sessionComputeWord, sessionStateVariant, sessionStateWord } from './session-words';

const COLUMNS = ['Label', 'Agent', 'Forked from', 'State', 'Compute', 'Opened', 'Last turn'];

function ForkedFrom({ source }: { readonly source: schemas.Session['forked_from'] }): ReactNode {
  if (source === null) return EMPTY_PLACEHOLDER;
  return (
    <>
      <AppLink to="sessions" search={{ session: source.session }} className="tai-link tai-mono">
        {source.session}
      </AppLink>{' '}
      <span className="tai-muted" style={{ whiteSpace: 'nowrap' }}>
        {source.turn === null ? 'as it stood' : `before turn ${String(source.turn)}`}
      </span>
    </>
  );
}

function SessionRow({ session }: { readonly session: schemas.Session }): ReactNode {
  const navigate = useAppNavigate();
  const { id, state } = session;
  const label = sessionLabel(session);
  return (
    <TR
      {...openTargetProps({
        onOpen: () => {
          navigate('sessions', { session: id });
        },
      })}
    >
      <TD>
        <AppLink
          to="sessions"
          search={{ session: id }}
          className="tai-link tai-mono"
          aria-label={`Open session ${id}, ${label}`}
        >
          {label}
        </AppLink>
        <div className="tai-muted tai-mono">{id}</div>
      </TD>
      <TD>
        <div className="tai-row" style={{ flexWrap: 'nowrap' }}>
          {session.agent}
          <Badge>{`v${String(session.agent_version)}`}</Badge>
        </div>
      </TD>
      <TD>
        <ForkedFrom source={session.forked_from} />
      </TD>
      <TD>
        <Badge variant={sessionStateVariant(state)}>{sessionStateWord(state)}</Badge>
      </TD>
      <TD>
        <span className="tai-muted">{sessionComputeWord(session.compute)}</span>
      </TD>
      <TD>{formatTimestamp(session.opened_at)}</TD>
      <TD>{formatTimestamp(session.last_turn_at)}</TD>
    </TR>
  );
}

export function SessionsTable({
  sessions,
}: {
  readonly sessions: readonly schemas.Session[];
}): ReactNode {
  return (
    <Card>
      <ScrollRegion label="Sessions">
        <Table>
          <THead>
            <TR>
              {COLUMNS.map((column) => (
                <TH key={column}>{column}</TH>
              ))}
            </TR>
          </THead>
          <TBody>
            {sessions.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </TBody>
        </Table>
      </ScrollRegion>
    </Card>
  );
}
