/** A session's acts over a stub client: the header, its lines, the dialogs and two rows' controls. */
import { type MeProjection, type ParsedSessionEvent, schemas } from '@tai42/api-client';
import { agentVersionsQuery, errorMessage, useApi } from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { type Mock, vi } from 'vitest';

import {
  agentVersion,
  makeSession,
  renderWithProviders,
  sessionsProjection,
} from '../../test-utils';
import { EMPTY_TIMELINE, foldSessionEvents, type Timeline } from '../fold';
import { StateLine } from '../state/StateLine';
import { usePendingActs } from '../state/use-pending-acts';
import {
  ActDialogs,
  HeaderActLines,
  HeaderActs,
  type RowActControls,
  useSessionActs,
} from './index';

/** The position of the row the harness closes by force at. */
export const REFUSED_ROW = 5;

type Writes =
  | 'stopSession'
  | 'forkSession'
  | 'moveSessionAgentVersion'
  | 'rewindSession'
  | 'closeSession'
  | 'listAgentVersions';

export type ActsApi = Record<Writes, Mock>;

/** Every act taken, the agent's versions 1 to 3 with 3 the active one. */
export function actsApi(): ActsApi {
  return {
    stopSession: vi.fn(() => Promise.resolve({ turn: 2 })),
    forkSession: vi.fn(() => Promise.resolve(makeSession({ id: 'ses-9', state: 'opening' }))),
    moveSessionAgentVersion: vi.fn(() => Promise.resolve(makeSession())),
    rewindSession: vi.fn(() => Promise.resolve(makeSession())),
    closeSession: vi.fn(() => Promise.resolve(makeSession({ state: 'closing' }))),
    listAgentVersions: vi.fn(() =>
      Promise.resolve([agentVersion(1), agentVersion(2), agentVersion(3, { active: true })]),
    ),
  };
}

interface ActsProps {
  readonly session: schemas.Session;
  readonly timeline: Timeline;
  readonly onControls: (controls: RowActControls) => void;
}

function Acts({ session, timeline, onControls }: ActsProps): ReactNode {
  const versions = useQuery(agentVersionsQuery(useApi(), session.agent));
  const pendingActs = usePendingActs(timeline);
  const acts = useSessionActs({ session, versions, pendingActs });
  const { forkFrom, rewindTo, rewindPending, forceClose, closePending } = acts.rowControls;
  const rowAct = acts.rowActs.get(REFUSED_ROW);
  onControls(acts.rowControls);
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
  /** The rows' controls of every render, in order. */
  readonly controls: readonly RowActControls[];
  readonly receive: (...events: ParsedSessionEvent[]) => void;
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
  const controls: RowActControls[] = [];
  const listSessions = vi.fn(() => Promise.resolve({ items: [], total: 0 }));
  let props: ActsProps = {
    session: makeSession(session),
    timeline: EMPTY_TIMELINE,
    onControls: (next) => controls.push(next),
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
    controls,
    receive: (...events: ParsedSessionEvent[]) => {
      show({ timeline: foldSessionEvents(props.timeline, events) });
    },
    become: (overrides: Partial<schemas.Session>) => {
      show({ session: makeSession(overrides) });
    },
  };
}
