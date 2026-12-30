/**
 * The record panel: what the session's record says of it, a row per fact, over the reads that
 * word its kind and its sign-in.
 *
 * SAFETY: ids, names, keys and details are server-supplied strings, rendered as ESCAPED text
 * through the DS components, never an HTML sink.
 */
import type { SessionDetail } from '@tai42/api-client';
import { AppLink, Badge, CopyField, formatTimestamp, sandboxLimitsLine } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { sessionComputeWord, sessionStateVariant, sessionStateWord } from '../../session-words';
import type { DetailReads } from '../reads/use-detail-reads';
import { ForkedFrom } from './ForkedFrom';
import { OpeningFailure, PanelCard, PanelRow } from './PanelCard';
import { SignInRow } from './SignInRow';

export interface RecordPanelProps extends Pick<DetailReads, 'kinds' | 'connections'> {
  readonly session: SessionDetail;
  /** The words of an expired session's state line, said after its State; `null` in any other state. */
  readonly expiredLine: string | null;
}

function Compute({ session }: { readonly session: SessionDetail }): ReactNode {
  const word = sessionComputeWord(session.compute);
  if (session.compute_cause !== 'recovered') return word;
  const found = session.compute_detail === null ? '' : `: ${session.compute_detail}`;
  return (
    <>
      {word}
      <span className="tai-muted">{` · put to sleep by a recovery${found}`}</span>
    </>
  );
}

function Origin({ origin }: { readonly origin: NonNullable<SessionDetail['origin']> }): ReactNode {
  const { key, record } = origin;
  const name = <span className="tai-mono">{record.name}</span>;
  if (key === record.name) {
    return (
      <>
        {record.kind} {name}
      </>
    );
  }
  return (
    <>
      <span className="tai-mono">{key}</span> via {record.kind} {name}
    </>
  );
}

function OpenedAs({ sessionKey }: { readonly sessionKey: string | null }): ReactNode {
  if (sessionKey === null) return 'Your account';
  return (
    <>
      Key <span className="tai-mono">{sessionKey}</span>
    </>
  );
}

/** The profile the session was opened from, with the limits it holds as the session took them. */
function SandboxProfileRow({ session }: { readonly session: SessionDetail }): ReactNode {
  const { sandbox_profile: name, network, cpu, memory_mb, disk_class, idle_seconds } = session;
  const diskClass = `${disk_class ?? 'default'} disk class`;
  return (
    <PanelRow label="Sandbox profile">
      <span className="tai-mono">{name}</span>
      {` — ${sandboxLimitsLine({ network, cpu, memory_mb, diskClass, idle_seconds })}`}
    </PanelRow>
  );
}

/** Who and what the session is: its state, its agent, where it came from and what it runs on. */
function IdentityRows({ session, kinds, connections, expiredLine }: RecordPanelProps): ReactNode {
  return (
    <>
      <PanelRow label="Id">
        <CopyField value={session.id} caption="Session id" idPrefix="session-id" />
      </PanelRow>
      <PanelRow label="State">
        <Badge variant={sessionStateVariant(session.state)}>
          {sessionStateWord(session.state)}
        </Badge>
        {expiredLine === null ? null : ` ${expiredLine}`}
      </PanelRow>
      <PanelRow label="Compute">
        <Compute session={session} />
      </PanelRow>
      <PanelRow label="Agent">
        <AppLink to="agents" search={{ agent: session.agent }} className="tai-link">
          {session.agent}
        </AppLink>{' '}
        {`v${String(session.agent_version)}`}
      </PanelRow>
      {session.origin === null ? null : (
        <PanelRow label="Origin">
          <Origin origin={session.origin} />
        </PanelRow>
      )}
      {session.forked_from === null ? null : (
        <PanelRow label="Forked from">
          <ForkedFrom source={session.forked_from} />
        </PanelRow>
      )}
      <PanelRow label="Kind">
        <span className="tai-mono">{session.kind}</span>
        <OpeningFailure read={kinds} />
      </PanelRow>
      <SignInRow kind={session.kind} kinds={kinds} connections={connections} />
      <SandboxProfileRow session={session} />
    </>
  );
}

/** The moment the session runs until; of one that has ended, when it ended. */
function runsUntil({ state, expires_at, closed_at }: SessionDetail): string {
  if (state === 'closed') return `Closed ${formatTimestamp(closed_at)}`;
  const expires = formatTimestamp(expires_at);
  return state === 'expired' ? `Expired ${expires}` : expires;
}

/** When the session ran and until when, and how it was opened. */
function LifeRows({ session }: Pick<RecordPanelProps, 'session'>): ReactNode {
  const openWork = Object.keys(session.open_work).length;
  return (
    <>
      <PanelRow label="Opened">{formatTimestamp(session.opened_at)}</PanelRow>
      <PanelRow label="Last turn">
        {session.last_turn_at === null ? 'No turn yet' : formatTimestamp(session.last_turn_at)}
      </PanelRow>
      <PanelRow label="Runs until">{runsUntil(session)}</PanelRow>
      <PanelRow label="Keep running">{session.keep_running ? 'On' : 'Off'}</PanelRow>
      <PanelRow label="Opened as">
        <OpenedAs sessionKey={session.key} />
      </PanelRow>
      <PanelRow label="Open work">{openWork === 0 ? 'None' : openWork}</PanelRow>
    </>
  );
}

export function RecordPanel(props: RecordPanelProps): ReactNode {
  return (
    <PanelCard title="Session">
      <IdentityRows {...props} />
      <LifeRows session={props.session} />
    </PanelCard>
  );
}
