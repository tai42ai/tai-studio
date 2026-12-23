/** A session's acts over a stub client: the header, its lines, the dialogs and two rows' controls. */
import { type MeProjection, type ParsedSessionEvent, schemas } from '@tai42/api-client';
import { agentVersionsQuery, errorMessage, useApi } from '@tai42/studio-sdk';
import { unheldLineEnds } from '@tai42/test-support';
import { useQuery } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { type Mock, vi } from 'vitest';

import { sessionDetailKey } from '../../keys';
import {
  agentVersion,
  makeSession,
  renderWithProviders,
  sessionsProjection,
} from '../../test-utils';
import { EMPTY_TIMELINE, foldSessionEvents, replayedTimeline, type Timeline } from '../fold';
import { StateLine } from '../state/StateLine';
import { usePendingActs } from '../state/use-pending-acts';
import { useSessionGrants } from '../use-session-grants';
import { ActDialogs, HeaderActLines, HeaderActs, useSessionActs } from './index';
import type { RowActs } from './use-row-acts';

/** The position of the row the harness closes by force at. */
export const REFUSED_ROW = 5;

type Writes =
  | 'stopSession'
  | 'forkSession'
  | 'moveSessionAgentVersion'
  | 'rewindSession'
  | 'closeSession'
  | 'listAgentVersions'
  | 'getSession';

export type ActsApi = Record<Writes, Mock>;

/** Every act taken, the agent's versions 1 to 3 with 3 the active one. */
export function actsApi(): ActsApi {
  return {
    stopSession: vi.fn(() => Promise.resolve({ turn: 2 })),
    forkSession: vi.fn(() => Promise.resolve(makeSession({ id: 'ses-9', state: 'opening' }))),
    moveSessionAgentVersion: vi.fn(() => Promise.resolve(makeSession())),
    rewindSession: vi.fn(() => Promise.resolve(makeSession())),
    closeSession: vi.fn(() => Promise.resolve(makeSession({ state: 'closing' }))),
    getSession: vi.fn(() => Promise.resolve(makeSession())),
    listAgentVersions: vi.fn(() =>
      Promise.resolve([agentVersion(1), agentVersion(2), agentVersion(3, { active: true })]),
    ),
  };
}

interface ActsProps {
  readonly session: schemas.Session;
  readonly timeline: Timeline;
  readonly onRows: (rows: RowActs) => void;
}

function Acts({ session, timeline, onRows }: ActsProps): ReactNode {
  const api = useApi();
  const versions = useQuery(agentVersionsQuery(api, session.agent));
  useQuery({
    queryKey: sessionDetailKey(session.id),
    queryFn: () => api.getSession(session.id),
  });
  const pendingActs = usePendingActs(timeline);
  const acts = useSessionActs({
    sessionId: session.id,
    session,
    granted: useSessionGrants(),
    versions,
    pendingActs,
    replays: timeline.replays,
    lineEnds: unheldLineEnds,
  });
  const { forkFrom, rewindTo, rewindPending, forceClose, closePending } = acts.rowControls;
  const rowAct = acts.rowActs.get(REFUSED_ROW);
  onRows({ rowControls: acts.rowControls, rowActs: acts.rowActs });
  return (
    <>
      <div data-testid="header">
        <HeaderActs acts={acts} />
      </div>
      <div data-testid="lines">
        <HeaderActLines acts={acts} />
      </div>
      {forkFrom === undefined ? null : (
        <button
          onClick={() => {
            forkFrom(2);
          }}
        >
          Fork from here
        </button>
      )}
      {rewindTo === undefined ? null : (
        <button
          disabled={rewindPending}
          onClick={() => {
            rewindTo(2);
          }}
        >
          Rewind to here
        </button>
      )}
      {forceClose === undefined ? null : (
        <button
          disabled={closePending}
          onClick={() => {
            forceClose(REFUSED_ROW);
          }}
        >
          Force at the row
        </button>
      )}
      <p data-testid="row">
        {rowAct?.state === 'refused' ? errorMessage(rowAct.error) : rowAct?.state}
      </p>
      <StateLine
        session={session}
        timeline={timeline}
        pending={pendingActs.pending}
        uploading={false}
      />
      <ActDialogs session={session} versions={versions} acts={acts} />
    </>
  );
}

export interface ActsView {
  readonly user: ReturnType<typeof userEvent.setup>;
  readonly navigate: Mock;
  /** What the rows were given at every render, in order. */
  readonly rows: readonly RowActs[];
  readonly receive: (...events: ParsedSessionEvent[]) => void;
  /** The history is read again from its start. */
  readonly replay: () => void;
  readonly become: (overrides: Partial<schemas.Session>) => void;
}

export function renderActs({
  api,
  session = {},
  projection = { ...sessionsProjection(), admin: true },
}: {
  readonly api: ActsApi;
  readonly session?: Partial<schemas.Session>;
  readonly projection?: MeProjection;
}): ActsView {
  const rows: RowActs[] = [];
  const listSessions = vi.fn(() => Promise.resolve({ items: [], total: 0 }));
  let props: ActsProps = {
    session: makeSession(session),
    timeline: EMPTY_TIMELINE,
    onRows: (next) => rows.push(next),
  };
  const view = renderWithProviders(<Acts {...props} />, {
    client: { ...api, listSessions },
    projection,
  });
  const show = (changed: Partial<ActsProps>): void => {
    props = { ...props, ...changed };
    act(() => {
      view.rerender(<Acts {...props} />);
    });
  };
  return {
    user: userEvent.setup(),
    navigate: view.navigate,
    rows,
    receive: (...events: ParsedSessionEvent[]) => {
      show({ timeline: foldSessionEvents(props.timeline, events) });
    },
    replay: () => {
      show({ timeline: replayedTimeline(props.timeline) });
    },
    become: (overrides: Partial<schemas.Session>) => {
      show({ session: makeSession(overrides) });
    },
  };
}
