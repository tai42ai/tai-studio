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
  sessionSearch,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  useAppNavigate,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { ForkedFrom } from './detail/record/ForkedFrom';
import type { SessionsFilter } from './keys';
import { sessionLabel } from './session-label';
import { sessionComputeWord, sessionStateVariant, sessionStateWord } from './session-words';

const COLUMNS = ['Label', 'Agent', 'Forked from', 'State', 'Compute', 'Opened', 'Last turn'];

interface SessionRowProps {
  readonly session: schemas.Session;
  readonly filter: SessionsFilter;
}

function SessionRow({ session, filter }: SessionRowProps): ReactNode {
  const navigate = useAppNavigate();
  const { id, state } = session;
  const label = sessionLabel(session);
  const search = { ...filter, ...sessionSearch(id) };
  return (
    <TR
      {...openTargetProps({
        onOpen: () => {
          navigate('agents', search);
        },
      })}
    >
      <TD>
        <AppLink
          to="agents"
          search={search}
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
        {session.forked_from === null ? (
          EMPTY_PLACEHOLDER
        ) : (
          <ForkedFrom source={session.forked_from} filter={filter} />
        )}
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
  filter,
}: {
  readonly sessions: readonly schemas.Session[];
  /** The list's filters, which every link of a row keeps in the address. */
  readonly filter: SessionsFilter;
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
              <SessionRow key={session.id} session={session} filter={filter} />
            ))}
          </TBody>
        </Table>
      </ScrollRegion>
    </Card>
  );
}
