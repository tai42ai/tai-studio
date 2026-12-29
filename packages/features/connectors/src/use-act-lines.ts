/**
 * The line the last finished act leaves on the Connectors screen, and how each act leaves it: on
 * the view the person is on when it ends, or the one its ending moves them to, until they leave
 * that view, dismiss it, or finish another act. A view is one connector's detail, by its id, or
 * the list, `null`.
 *
 * A refusal names its act and what it was made on. A share, an unshare or a save of settings
 * that goes through leaves no line; a delete leads from its connector's detail to the list, where
 * the person is still on it; a disconnect leaves them where they are.
 */
import { countedNoun, shareRefusalLine, useLandedOn } from '@tai42/studio-sdk';

import type { ActLine } from './act-line';
import type { FlowAnswer } from './connect-outcome';
import { connectionNamesOf } from './connection-names';
import { type ConnectionWords, connectionWordsOf } from './connection-words';
import { savedLine } from './custom-connector-edit-dialog';
import type { ConnectionAct, ConnectionActEnds, ConnectionActFailure } from './use-connection-acts';
import type { ConnectionsReads } from './use-connections-reads';
import type { ViewActEnds } from './use-connector-acts';
import type { ViewLines } from './use-view-dialogs';

type ActWords = Readonly<Record<Exclude<ConnectionAct, 'disconnect'>, (service: string) => string>>;

/** Each act on a connection as its refusal names it. */
const ABOUT: ActWords = {
  share: (service) => `share ${service}`,
  unshare: (service) => `unshare ${service}`,
  'list tools': (service) => `list the tools of ${service}`,
  'sub-services': (service) => `save the sub-services of ${service}`,
  settings: (service) => `save the settings of ${service}`,
};

export interface ActLines extends ViewLines {
  readonly land: (line: ActLine | null) => void;
  readonly connected: (answer: FlowAnswer, connectorId: string | null) => void;
  /** A connection's act the server refused. */
  readonly failed: (act: ConnectionAct) => (failure: ConnectionActFailure) => void;
}

type Land = (line: ActLine | null) => void;
type Failed = ActLines['failed'];

const done = (land: Land, message: string) => (): void => {
  land({ kind: 'done', message });
};

/** The ends of the acts on connections, and of the connects that make them. */
function connectionEnds(
  land: Land,
  failed: Failed,
  wordsOf: (connectorId: string) => ConnectionWords,
): ConnectionActEnds {
  const ended = (): void => {
    land(null);
  };
  return {
    share: { onDone: ended, onFailed: failed('share') },
    unshare: { onDone: ended, onFailed: failed('unshare') },
    listTools: { onDone: ended, onFailed: failed('list tools') },
    subServices: {
      onDone: (result) => {
        land(
          result.consent_required && result.authorize_url === null
            ? { kind: 'consent-required', connectionId: result.connection_id }
            : null,
        );
      },
      onFailed: failed('sub-services'),
    },
    settings: { onDone: ended, onFailed: failed('settings') },
    disconnect: {
      onDone: (result) => {
        land(result.vendor_revocation === 'failed' ? { kind: 'vendor-grant-live' } : null);
      },
      onFailed: failed('disconnect'),
    },
    connect: {
      onFailed: ({ subject: { mode, connector }, error }) => {
        const about = wordsOf(connector.id)[mode].failedOn(connector.display_name);
        land({ kind: 'write-failed', scope: mode, about, error });
      },
    },
    signIn: {
      onFailed: (notice) => {
        land({ kind: 'not-connected', notice, connector: null });
      },
    },
    install: {
      act: {
        onDone: ended,
        onFailed: ({ name, error }) => {
          land({ kind: 'write-failed', scope: 'install', about: `install ${name}`, error });
        },
      },
      reload: { onFailed: land },
    },
  };
}

/** The ends of the acts on connectors; `deleted` lands a delete's line where it leads. */
function connectorEnds(
  land: Land,
  deleted: (connectorId: string, line: ActLine) => void,
): Omit<ViewActEnds, keyof ConnectionActEnds> {
  return {
    credentials: { onDone: done(land, 'Saved.'), onFailed: land },
    credentialsRemoved: {
      onDone: done(land, 'Removed.'),
      onFailed: ({ connector, error }) => {
        const about = `remove the client credentials of ${connector.display_name}`;
        land({ kind: 'write-failed', scope: 'remove client credentials', about, error });
      },
    },
    connectorShare: {
      onFailed: ({ connector, refusal }) => {
        land({
          kind: 'write-failed',
          ...shareRefusalLine(refusal, connector.display_name),
          scope: refusal.write,
        });
      },
    },
    edited: (answer) => {
      land({ kind: 'done', message: savedLine(answer) });
    },
    deleted: {
      onDone: ({ connector, revoked }) => {
        const went = revoked > 0 ? ` Revoked ${countedNoun(revoked, connector.noun)}.` : '';
        deleted(connector.id, { kind: 'done', message: `Deleted.${went}` });
      },
      onFailed: ({ connector, error }) => {
        const about = `delete ${connector.display_name}`;
        land({ kind: 'write-failed', scope: 'delete', about, error });
      },
    },
  };
}

export function useActLines({
  view,
  reads,
  leaveDetail,
}: {
  readonly view: string | null;
  readonly reads: ConnectionsReads;
  /** Leave the detail of a connector for the list, where the person is still on it; whether they were. */
  readonly leaveDetail: (connectorId: string) => boolean;
}): ActLines {
  const { on, land, landOn } = useLandedOn<string | null, ActLine>(view);
  const names = connectionNamesOf(reads);
  const connected = (answer: FlowAnswer, connectorId: string | null): void => {
    land({ kind: 'connected', answer, connectorId });
  };
  const failed: Failed =
    (act) =>
    ({ id, error }) => {
      const service = names.serviceOf(id);
      const about =
        act === 'disconnect' ? names.wordsOf(id).disconnect.failedOn(service) : ABOUT[act](service);
      land({ kind: 'write-failed', scope: act, about, error });
    };
  const deleted = (connectorId: string, line: ActLine): void => {
    if (leaveDetail(connectorId)) landOn(null, line);
    else land(line);
  };
  return {
    line: on,
    ended: () => {
      land(null);
    },
    finished: connected,
    connected,
    land,
    failed,
    ends: {
      ...connectionEnds(land, failed, connectionWordsOf(reads.signInKinds)),
      ...connectorEnds(land, deleted),
    },
  };
}
