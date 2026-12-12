/**
 * Install and connect, an administrator's, for an uninstalled listing: one dialog of
 * three steps — Install (the marketplace's install form), Who uses it ("Only me" or
 * "Everyone in this deployment (shared fallback)"), Connect (the connect dialog's
 * body, Reconnect over the caller's own record where a service's Connect opens one,
 * with that record's state badge and its text, its line following that choice). The
 * server sees two acts, the install and the connect (or reconnect), then the share act
 * where "Everyone" was chosen, owed across a redirected sign-in; for a `one` connector
 * that share replaces the shared connection the deployment holds, so where the screen
 * lists one the "Everyone" choice carries the share confirmation's line.
 */
import type { ConnectionView, ConnectorView, MarketplaceSearchRow } from '@tai42/api-client';
import {
  Button,
  Dialog,
  RadioGroup,
  Stepper,
  type StepperStep,
  WriteFailure,
} from '@tai42/studio-sdk';
import { type ReactNode, useCallback, useState } from 'react';

import { ConnectBody } from './connect-body';
import { SubjectState } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { BECOMES_SHARED_LINE, PRIVATE_LINE, replaceSharedLine } from './connection-text';
import { type PendingAct, useFinishFlow } from './finish-flow';
import { InstallStep } from './install-step';
import type { OAuthNotice } from './oauth';
import { connectSubjectOf, replacedSharedOf } from './services';
import { listingName } from './services-panel';
import type { ConnectionActFailure } from './use-connection-acts';

export const WHO_LABEL = 'Who uses it';
export const ONLY_ME = 'Only me';
export const EVERYONE = 'Everyone in this deployment (shared fallback)';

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

export function InstallAndConnectDialog({
  listing,
  yours,
  shared,
  onConnected,
  onShareFailed,
  onNotConnected,
  onInstallFailed,
  onClose,
}: {
  readonly listing: MarketplaceSearchRow;
  /** The Your connections part's rows. */
  readonly yours: readonly ConnectionView[];
  /** The Shared connections part's rows. */
  readonly shared: readonly ConnectionView[];
  /** The flow's answer, once the connection is made (and shared, where "Everyone" was chosen). */
  readonly onConnected: (answer: FlowAnswer) => void;
  /** The share's refusal; this dialog shows it itself while it is open. */
  readonly onShareFailed: (failure: ConnectionActFailure) => void;
  /** A sign-in that ended without a connection; this dialog shows it itself while it is open. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
  /** The install's refusal; this dialog shows it itself while it is open. */
  readonly onInstallFailed: (error: unknown) => void;
  readonly onClose: () => void;
}): ReactNode {
  const [step, setStep] = useState<Step>({ kind: 'install' });
  const finishing = useFinishFlow(onConnected, onShareFailed);
  const onReady = useCallback((connector: ConnectorView) => {
    setStep({ kind: 'who', connector });
  }, []);

  const pendingAct: PendingAct | null =
    step.kind === 'connect' && step.who === 'everyone' ? { kind: 'share' } : null;

  let body: ReactNode;
  switch (step.kind) {
    case 'install':
      body = (
        <InstallStep
          listing={listing}
          onReady={onReady}
          onFailed={onInstallFailed}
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
    case 'connect': {
      const subject = connectSubjectOf(step.connector, yours);
      body = (
        <>
          <SubjectState subject={subject} />
          <p style={{ margin: 0 }}>
            {step.who === 'everyone' ? BECOMES_SHARED_LINE : PRIVATE_LINE}
          </p>
          {finishing.error !== null ? <WriteFailure error={finishing.error} scope="share" /> : null}
          <ConnectBody
            subject={subject}
            ask={null}
            pendingAct={pendingAct}
            finishing={finishing.pending}
            onConnected={(answer) => {
              finishing.finish(answer, pendingAct);
            }}
            onNotConnected={onNotConnected}
            onCancel={onClose}
          />
        </>
      );
      break;
    }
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
      {body}
    </Dialog>
  );
}
