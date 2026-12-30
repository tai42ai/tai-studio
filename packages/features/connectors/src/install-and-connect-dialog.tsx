/**
 * Install and connect, an administrator's, for an uninstalled listing: one dialog of its
 * steps — Install (the marketplace's install form), Client credentials (their form, only
 * where nobody can sign in to the installed connector without them), Who uses it ("Only me"
 * or "Everyone in this deployment (shared fallback)", refused, saying why, where the session
 * may not share with everyone), Connect (the connect dialog's body, Reconnect over the
 * caller's own record where a service's Connect opens one, with that record's state badge
 * and its text, its line following that choice). The server sees two acts, the install and
 * the connect (or reconnect), then the share act where "Everyone" was chosen, owed across a
 * redirected sign-in; for a `one` connector that share replaces the shared connection the
 * deployment holds, so where the screen lists one the "Everyone" choice carries the share
 * confirmation's line. The connection is told as it is made; the finish once the share is
 * through. While that share runs, and where the server refused it, the step shows the share
 * alone, to be made again on the connection already made. The report of an install whose
 * reload did not reach every worker stands over the steps after it. The Connect step speaks
 * in the connector's words, so the agent kinds are read again once the installed connector
 * is listed.
 */
import type {
  ConnectionView,
  ListedConnector,
  MarketplaceInstallResult,
  MarketplaceSearchRow,
} from '@tai42/api-client';
import {
  agentKindsKey,
  Button,
  connectorNounOf,
  Dialog,
  errorMessage,
  ErrorState,
  FleetOutcomeReport,
  RadioGroup,
  readAgain,
  Spinner,
  Stepper,
  type StepperStep,
  useCapabilities,
  useEveryoneRefusal,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import { ClientCredentialsForm, useVendorAppRead } from './client-credentials-dialog';
import { ConnectBody } from './connect-body';
import { subjectLine, SubjectState } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { BECOMES_SHARED_LINE, replaceSharedLine } from './connection-text';
import type { ConnectionWords } from './connection-words';
import type { CredentialsSaveEnd } from './credentials-save';
import { type PendingAct, useFinishFlow } from './finish-flow';
import { InstallStep } from './install-step';
import type { OAuthNotice } from './oauth';
import { reloadOutcome, type ReloadShort, unsettledReload } from './reload-outcome';
import { connectSubjectOf, listingName, reconnectTargetOf, replacedSharedOf } from './services';
import { stepperSteps } from './stepper-steps';
import type { ConnectRefusal } from './use-connect-flow';
import type { ConnectionActFailure, InstallRefusal } from './use-connection-acts';
import { takesClientCredentials } from './use-connector-offers';

export const WHO_LABEL = 'Who uses it';
export const ONLY_ME = 'Only me';
export const EVERYONE = 'Everyone in this deployment (shared fallback)';
const INSTALL_ONLY = 'Install only';

type Reload = MarketplaceInstallResult['reload'];

type Who = 'me' | 'everyone';

type Step =
  | { readonly kind: 'install' }
  | { readonly kind: 'client'; readonly connector: ListedConnector }
  | { readonly kind: 'who'; readonly connector: ListedConnector }
  | { readonly kind: 'connect'; readonly connector: ListedConnector; readonly who: Who };

const STEP_LABEL: Readonly<Record<Step['kind'], string>> = {
  install: 'Install',
  client: 'Client credentials',
  who: WHO_LABEL,
  connect: 'Connect',
};

/** The steps, `Client credentials` among them once the connector is known to need one set. */
function installSteps(step: Step, clientOwed: boolean): StepperStep[] {
  const order: Step['kind'][] = clientOwed
    ? ['install', 'client', 'who', 'connect']
    : ['install', 'who', 'connect'];
  // The sign-in is looked up under the install.
  const current = step.kind === 'client' && !clientOwed ? 'install' : step.kind;
  return stepperSteps(order, STEP_LABEL, current);
}

/**
 * The client nobody can sign in without: the connector's sign-in is looked up, and where it
 * needs one set the form stands here; where it does not, the step passes by itself.
 */
function ClientStep({
  connector,
  owed,
  saving,
  onSaving,
  onOwed,
  onDone,
  onFailed,
  onInstallOnly,
}: {
  readonly connector: ListedConnector;
  readonly owed: boolean;
  readonly saving: boolean;
  readonly onSaving: (saving: boolean) => void;
  /** The connector needs a client set. */
  readonly onOwed: () => void;
  /** The connector's sign-in has what it needs. */
  readonly onDone: () => void;
  readonly onFailed: CredentialsSaveEnd['onFailed'];
  readonly onInstallOnly: () => void;
}): ReactNode {
  const read = useVendorAppRead(connector);
  const discovery = read.data?.discovery;
  useEffect(() => {
    if (owed || discovery === undefined) return;
    if (discovery.automatic_client === 'none' && !discovery.client_set) onOwed();
    else onDone();
  }, [owed, discovery, onOwed, onDone]);
  if (owed) {
    return (
      <div className="tai-stack">
        <p style={{ margin: 0 }}>
          No one can sign in until an administrator sets client credentials.
        </p>
        <ClientCredentialsForm
          connector={connector}
          saving={saving}
          onSaving={onSaving}
          end={{ onDone: () => undefined, onFailed }}
          cancelLabel={INSTALL_ONLY}
          onSaved={onDone}
          onCancel={onInstallOnly}
        />
      </div>
    );
  }
  return (
    <div className="tai-stack">
      {read.isLoadingError ? (
        <ErrorState
          message={errorMessage(read.error)}
          onRetry={() => {
            void read.refetch();
          }}
        />
      ) : (
        <Spinner label="Looking up the sign-in…" />
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button onClick={onInstallOnly}>{INSTALL_ONLY}</Button>
      </div>
    </div>
  );
}

function WhoStep({
  connector,
  replaced,
  everyoneRefusal,
  onContinue,
  onCancel,
}: {
  readonly connector: ListedConnector;
  readonly replaced: ConnectionView | null;
  /** Why the session may not share with everyone: that choice is refused, saying so. */
  readonly everyoneRefusal: string | undefined;
  readonly onContinue: (who: Who) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const [picked, setPicked] = useState<Who>('me');
  const who = everyoneRefusal === undefined ? picked : 'me';
  return (
    <div className="tai-stack">
      <RadioGroup
        label={WHO_LABEL}
        options={[
          { value: 'me', label: ONLY_ME },
          { value: 'everyone', label: EVERYONE, refusal: everyoneRefusal },
        ]}
        value={who}
        onValueChange={(value) => {
          setPicked(value === 'everyone' ? 'everyone' : 'me');
        }}
      />
      {replaced !== null ? (
        <p className="tai-status" style={{ margin: 0 }}>
          {replaceSharedLine(connectorNounOf(connector), replaced)}
        </p>
      ) : null}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="primary"
          onClick={() => {
            onContinue(who);
          }}
        >
          Continue
        </Button>
      </div>
    </div>
  );
}

/** The share the connection made still owes: running, or refused and to be made again. */
function ShareStep({
  pending,
  error,
  onShare,
  onCancel,
}: {
  readonly pending: boolean;
  readonly error: unknown;
  readonly onShare: () => void;
  readonly onCancel: () => void;
}): ReactNode {
  return (
    <div className="tai-stack">
      <p style={{ margin: 0 }}>{BECOMES_SHARED_LINE}</p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={onShare} pending={pending} pendingLabel="Sharing">
          Share with everyone
        </Button>
      </div>
      {error !== null ? <WriteFailure error={error} scope="share" /> : null}
    </div>
  );
}

function ConnectStep({
  connector,
  who,
  words,
  connections,
  onConnected,
  onFinished,
  onShareFailed,
  onConnectFailed,
  onNotConnected,
  onCancel,
}: {
  readonly connector: ListedConnector;
  readonly who: Who;
  /** The words of the connector. */
  readonly words: ConnectionWords;
  readonly connections: readonly ConnectionView[];
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  readonly onFinished: (answer: FlowAnswer, connectorId: string) => void;
  readonly onShareFailed: (failure: ConnectionActFailure) => void;
  readonly onConnectFailed: (refusal: ConnectRefusal) => void;
  readonly onNotConnected: (notice: OAuthNotice) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const finishing = useFinishFlow(onFinished, onShareFailed);
  const { state } = useCapabilities();
  const subject = connectSubjectOf(state, connector, connections);
  // A record its owner already shares owes no share.
  const shared = subject.mode === 'reconnect' && subject.connection.visibility === 'shared';
  const pendingAct: PendingAct | null = who === 'everyone' && !shared ? { kind: 'share' } : null;
  if (finishing.owed !== null) {
    return (
      <ShareStep
        pending={finishing.pending}
        error={finishing.error}
        onShare={finishing.owed}
        onCancel={onCancel}
      />
    );
  }
  return (
    <>
      <SubjectState subject={subject} words={words} />
      <p style={{ margin: 0 }}>
        {pendingAct !== null ? BECOMES_SHARED_LINE : subjectLine(subject)}
      </p>
      <ConnectBody
        subject={subject}
        words={words}
        connectLine={null}
        ask={null}
        pendingAct={pendingAct}
        ends={{
          onConnected: (answer) => {
            onConnected(answer, connector.id);
            finishing.finish(answer, connector.id, pendingAct);
          },
          onConnectFailed,
          onNotConnected,
        }}
        cancelLabel={INSTALL_ONLY}
        onCancel={onCancel}
      />
    </>
  );
}

export function InstallAndConnectDialog({
  listing,
  wordsOf,
  connections,
  shared,
  onConnected,
  onFinished,
  onShareFailed,
  onConnectFailed,
  onNotConnected,
  onInstallDone,
  onInstallFailed,
  onInstallReloadShort,
  onCredentialsFailed,
  onClose,
}: {
  readonly listing: MarketplaceSearchRow;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  /** Every connection the screen lists. */
  readonly connections: readonly ConnectionView[];
  /** Every connection shared with the deployment. */
  readonly shared: readonly ConnectionView[];
  /** The Connect step's connection is made: told at the flow's answer, before the share. */
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  /**
   * The flow's answer and the connector it was made on, once the connection is made and,
   * where "Everyone" was chosen, shared.
   */
  readonly onFinished: (answer: FlowAnswer, connectorId: string) => void;
  /** The share's refusal; this dialog shows it itself while it is open. */
  readonly onShareFailed: (failure: ConnectionActFailure) => void;
  /** The connect's refusal; this dialog shows it itself while it is open. */
  readonly onConnectFailed: (refusal: ConnectRefusal) => void;
  /** A sign-in that ended without a connection; this dialog shows it itself while it is open. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
  /** The install went through, whatever became of this dialog. */
  readonly onInstallDone: () => void;
  /** The install's refusal; this dialog shows it itself while it is open. */
  readonly onInstallFailed: (refusal: InstallRefusal) => void;
  /** The install's reload that fell short; this dialog reports it itself while it is open. */
  readonly onInstallReloadShort: (short: ReloadShort) => void;
  /** The refusal of the client credentials; this dialog shows it itself while it is open. */
  readonly onCredentialsFailed: CredentialsSaveEnd['onFailed'];
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const { state } = useCapabilities();
  // Read as the dialog opens, so the choice of who uses it knows it.
  const everyoneRefusal = useEveryoneRefusal();
  const [step, setStep] = useState<Step>({ kind: 'install' });
  // Whether the installed connector was found to need a client set.
  const [clientOwed, setClientOwed] = useState(false);
  const [savingClient, setSavingClient] = useState(false);
  // The install's reload where it leaves something to say.
  const [short, setShort] = useState<Reload | null>(null);
  const onReady = useCallback(
    (connector: ListedConnector, reload: Reload) => {
      setShort(unsettledReload(reload));
      void readAgain(queryClient, agentKindsKey);
      setStep(
        takesClientCredentials(connector)
          ? { kind: 'client', connector }
          : { kind: 'who', connector },
      );
    },
    [queryClient],
  );
  // A refused save shows in its form, so the dialog stays until the answer.
  const close = (): void => {
    if (!savingClient) onClose();
  };

  let body: ReactNode;
  switch (step.kind) {
    case 'install':
      body = (
        <InstallStep
          listing={listing}
          onReady={onReady}
          onDone={onInstallDone}
          onFailed={onInstallFailed}
          onReloadShort={onInstallReloadShort}
          onClose={onClose}
        />
      );
      break;
    case 'client': {
      const { connector } = step;
      body = (
        <ClientStep
          connector={connector}
          owed={clientOwed}
          saving={savingClient}
          onSaving={setSavingClient}
          onOwed={() => {
            setClientOwed(true);
          }}
          onDone={() => {
            setStep({ kind: 'who', connector });
          }}
          onFailed={onCredentialsFailed}
          onInstallOnly={close}
        />
      );
      break;
    }
    case 'who':
      body = (
        <WhoStep
          connector={step.connector}
          replaced={replacedSharedOf(
            step.connector,
            shared,
            reconnectTargetOf(state, step.connector, connections)?.connection_id ?? null,
          )}
          everyoneRefusal={everyoneRefusal}
          onContinue={(who) => {
            setStep({ kind: 'connect', connector: step.connector, who });
          }}
          onCancel={onClose}
        />
      );
      break;
    case 'connect':
      body = (
        <ConnectStep
          connector={step.connector}
          who={step.who}
          words={wordsOf(step.connector.id)}
          connections={connections}
          onConnected={onConnected}
          onFinished={onFinished}
          onShareFailed={onShareFailed}
          onConnectFailed={onConnectFailed}
          onNotConnected={onNotConnected}
          onCancel={onClose}
        />
      );
      break;
  }

  return (
    <Dialog
      title={`Install and connect ${listingName(listing)}`}
      refreshNoun={listingName(listing)}
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Stepper steps={installSteps(step, clientOwed)} aria-label="Install and connect steps" />
      {short !== null ? (
        <FleetOutcomeReport
          summary={reloadOutcome(short).summary}
          recycle={short.recycle}
          scope="install"
        />
      ) : null}
      {body}
    </Dialog>
  );
}
