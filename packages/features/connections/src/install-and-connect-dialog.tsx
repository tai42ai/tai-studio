/**
 * Install and connect, an administrator's, for an uninstalled listing: one dialog of
 * three steps — Install (the marketplace's install form), Who uses it ("Only me" or
 * "Everyone in this deployment (shared fallback)"), Connect (the connect dialog's
 * body, its line following that choice). The server sees two acts, the install and
 * the connect, then the share act where "Everyone" was chosen; for a `one`
 * connector that share replaces the shared connection the deployment holds, so where
 * the screen lists one the "Everyone" choice carries the share confirmation's line.
 */
import type { ConnectionView, ConnectorView, MarketplaceSearchRow } from '@tai42/api-client';
import {
  Button,
  Dialog,
  RadioGroup,
  Stepper,
  type StepperStep,
  useApi,
  WriteFailure,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useState } from 'react';

import { ConnectBody } from './connect-body';
import type { FlowAnswer } from './connect-outcome';
import { BECOMES_SHARED_LINE, PRIVATE_LINE, replaceSharedLine } from './connection-text';
import { InstallStep } from './install-step';
import { CONNECTIONS_KEY } from './keys';
import { replacedSharedOf } from './services';
import { listingName } from './services-panel';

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
  shared,
  onConnected,
  onClose,
}: {
  readonly listing: MarketplaceSearchRow;
  /** The Shared connections part's rows. */
  readonly shared: readonly ConnectionView[];
  /** The flow's answer, once the connection is made (and shared, where "Everyone" was chosen). */
  readonly onConnected: (answer: FlowAnswer) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: 'install' });
  const share = useMutation({
    mutationFn: (answer: FlowAnswer) => api.shareConnection(answer.connectionId),
    onSuccess: (_record, answer) => {
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      onConnected(answer);
    },
  });
  const onReady = useCallback((connector: ConnectorView) => {
    setStep({ kind: 'who', connector });
  }, []);

  const connected = (answer: FlowAnswer): void => {
    if (step.kind === 'connect' && step.who === 'everyone') share.mutate(answer);
    else onConnected(answer);
  };

  let body: ReactNode;
  switch (step.kind) {
    case 'install':
      body = <InstallStep listing={listing} onReady={onReady} onClose={onClose} />;
      break;
    case 'who':
      body = (
        <WhoStep
          connector={step.connector}
          replaced={replacedSharedOf(step.connector, step.connector.id, shared, null)}
          onContinue={(who) => {
            setStep({ kind: 'connect', connector: step.connector, who });
          }}
          onCancel={onClose}
        />
      );
      break;
    case 'connect':
      body = (
        <>
          <p style={{ margin: 0 }}>
            {step.who === 'everyone' ? BECOMES_SHARED_LINE : PRIVATE_LINE}
          </p>
          {share.isError ? <WriteFailure error={share.error} scope="share" /> : null}
          <ConnectBody
            subject={{ mode: 'connect', connector: step.connector }}
            ask={null}
            onConnected={connected}
            onCancel={onClose}
          />
        </>
      );
      break;
  }

  return (
    <Dialog
      title={`Install and connect ${listingName(listing)}`}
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
