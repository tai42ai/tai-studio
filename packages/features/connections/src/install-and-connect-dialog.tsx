/**
 * Install and connect, an administrator's, for an uninstalled listing: one dialog of
 * three steps — Install (the marketplace's install form), Who uses it ("Only me" or
 * "Everyone in this deployment (shared fallback)"), Connect (the connect dialog's
 * body, Reconnect over the caller's own record where a service's Connect opens one,
 * with that record's state badge and its text, its line following that choice). The
 * server sees two acts, the install and the connect (or reconnect), then the share act
 * where "Everyone" was chosen, owed across a redirected sign-in; for a `one` connector
 * that share replaces the shared connection the deployment holds, so where the screen
 * lists one the "Everyone" choice carries the share confirmation's line. The connection is
 * told as it is made; the finish once the share is through. The report of an
 * install whose reload did not reach every worker stands over the steps after it. The
 * Connect step speaks in the connector's words, so the agent kinds are read again once the
 * installed connector is listed.
 */
import type {
  ConnectionView,
  ConnectorView,
  MarketplaceInstallResult,
  MarketplaceSearchRow,
} from '@tai42/api-client';
import {
  agentKindsKey,
  Button,
  Dialog,
  FleetOutcomeReport,
  RadioGroup,
  readAgain,
  Stepper,
  type StepperStep,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useState } from 'react';

import { ConnectBody } from './connect-body';
import { SubjectState } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { BECOMES_SHARED_LINE, PRIVATE_LINE, replaceSharedLine } from './connection-text';
import type { ConnectionWords } from './connection-words';
import { type PendingAct, useFinishFlow } from './finish-flow';
import { InstallStep } from './install-step';
import type { OAuthNotice } from './oauth';
import { reloadOutcome, type ReloadShort, unsettledReload } from './reload-outcome';
import { connectSubjectOf, replacedSharedOf } from './services';
import { listingName } from './services-panel';
import type { ConnectRefusal } from './use-connect-flow';
import type { ConnectionActFailure, InstallRefusal } from './use-connection-acts';

export const WHO_LABEL = 'Who uses it';
export const ONLY_ME = 'Only me';
export const EVERYONE = 'Everyone in this deployment (shared fallback)';

type Reload = MarketplaceInstallResult['reload'];

type Who = 'me' | 'everyone';

type Step =
  | { readonly kind: 'install' }
  | { readonly kind: 'who'; readonly connector: ConnectorView }
  | { readonly kind: 'connect'; readonly connector: ConnectorView; readonly who: Who };

const STEP_ORDER = ['install', 'who', 'connect'] as const;

function stepperSteps(current: Step['kind']): StepperStep[] {
  const labels = { install: 'Install', who: WHO_LABEL, connect: 'Connect' } as const;
  const index = STEP_ORDER.indexOf(current);
  return STEP_ORDER.map((id, position) => ({
    id,
    label: labels[id],
    status: position < index ? 'done' : position === index ? 'current' : 'upcoming',
  }));
}

function WhoStep({
  connector,
  replaced,
  onContinue,
  onCancel,
}: {
  readonly connector: ConnectorView;
  readonly replaced: ConnectionView | null;
  readonly onContinue: (who: Who) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const [who, setWho] = useState<Who>('me');
  return (
    <div className="tai-stack">
      <RadioGroup
        label={WHO_LABEL}
        options={[
          { value: 'me', label: ONLY_ME },
          { value: 'everyone', label: EVERYONE },
        ]}
        value={who}
        onValueChange={(value) => {
          setWho(value === 'everyone' ? 'everyone' : 'me');
        }}
      />
      {replaced !== null ? (
        <p className="tai-status" style={{ margin: 0 }}>
          {replaceSharedLine(connector.display_name, replaced)}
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

function ConnectStep({
  connector,
  who,
  ask,
  words,
  yours,
  onConnected,
  onFinished,
  onShareFailed,
  onConnectFailed,
  onNotConnected,
  onCancel,
}: {
  readonly connector: ConnectorView;
  readonly who: Who;
  readonly ask: string | null;
  /** The words of the connector. */
  readonly words: ConnectionWords;
  readonly yours: readonly ConnectionView[];
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  readonly onFinished: (answer: FlowAnswer, connectorId: string) => void;
  readonly onShareFailed: (failure: ConnectionActFailure) => void;
  readonly onConnectFailed: (refusal: ConnectRefusal) => void;
  readonly onNotConnected: (notice: OAuthNotice) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const finishing = useFinishFlow(onFinished, onShareFailed);
  const subject = connectSubjectOf(connector, yours);
  const pendingAct: PendingAct | null = who === 'everyone' ? { kind: 'share' } : null;
  return (
    <>
      <SubjectState subject={subject} words={words} />
      <p style={{ margin: 0 }}>{who === 'everyone' ? BECOMES_SHARED_LINE : PRIVATE_LINE}</p>
      {finishing.error !== null ? <WriteFailure error={finishing.error} scope="share" /> : null}
      <ConnectBody
        subject={subject}
        words={words}
        ask={ask}
        pendingAct={pendingAct}
        finishing={finishing.pending}
        ends={{
          onConnected: (answer) => {
            onConnected(answer, connector.id);
            finishing.finish(answer, connector.id, pendingAct);
          },
          onConnectFailed,
          onNotConnected,
        }}
        onCancel={onCancel}
      />
    </>
  );
}

export function InstallAndConnectDialog({
  listing,
  ask,
  wordsOf,
  yours,
  shared,
  onConnected,
  onFinished,
  onShareFailed,
  onConnectFailed,
  onNotConnected,
  onInstallDone,
  onInstallFailed,
  onInstallReloadShort,
  onClose,
}: {
  readonly listing: MarketplaceSearchRow;
  /** The session ask the Connect step completes. */
  readonly ask: string | null;
  /** Each connector id's words. */
  readonly wordsOf: (connectorId: string) => ConnectionWords;
  /** The Your connections part's rows. */
  readonly yours: readonly ConnectionView[];
  /** The Shared connections part's rows. */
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
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: 'install' });
  // The install's reload where it leaves something to say.
  const [short, setShort] = useState<Reload | null>(null);
  const onReady = useCallback(
    (connector: ConnectorView, reload: Reload) => {
      setShort(unsettledReload(reload));
      void readAgain(queryClient, agentKindsKey);
      setStep({ kind: 'who', connector });
    },
    [queryClient],
  );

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
    case 'who':
      body = (
        <WhoStep
          connector={step.connector}
          replaced={replacedSharedOf(step.connector, shared, null)}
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
          ask={ask}
          words={wordsOf(step.connector.id)}
          yours={yours}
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
        if (!open) onClose();
      }}
    >
      <Stepper steps={stepperSteps(step.kind)} aria-label="Install and connect steps" />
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
