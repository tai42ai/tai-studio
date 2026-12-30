/**
 * The dialog that adds a custom connector: its type, its server, whom it is for, then the connect
 * dialog's body for the connector it made. The connector is created by one request at the third
 * step; a refusal of the server's fields goes back to them, one of the sharing or of the server's
 * start stays.
 */
import type {
  ConnectorsResponse,
  ConnectorTypeView,
  ConnectorView,
  ListedConnector,
} from '@tai42/api-client';
import {
  connectorsKey,
  Dialog,
  myThingsKey,
  readAgain,
  type RefreshableRead,
  Stepper,
  toolsListKey,
  useApi,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { ConnectBody } from './connect-body';
import { subjectLine } from './connect-dialog';
import type { FlowAnswer } from './connect-outcome';
import { GENERIC_WORDS } from './connection-words';
import { createBodyOf } from './custom-connector-body';
import { newDraft, retyped, type ServerDraft } from './custom-connector-draft';
import { RefusalLines, StepForm } from './custom-connector-form';
import { foundOf, type LookUp, type LookUps, useSignInLookUps } from './custom-connector-look-up';
import type { Refusal } from './custom-connector-refusal';
import { filledFrom, serverSays, useServerPresses } from './custom-connector-server-form';
import { ServerStep } from './custom-connector-server-step';
import {
  audienceOf,
  PRIVATE,
  SHARING_LABEL,
  sharingChosen,
  type SharingDraft,
  SharingStep,
} from './custom-connector-sharing-step';
import { firstOffered, TypeStep } from './custom-connector-type-step';
import type { OAuthNotice } from './oauth';
import { connectLineOf, mayOffer } from './services';
import { stepperSteps } from './stepper-steps';
import type { ConnectRefusal, ConnectSubject } from './use-connect-flow';

const STEP_LABEL = {
  type: 'Type',
  server: 'Server',
  sharing: SHARING_LABEL,
  connect: 'Connect',
} as const;

type StepId = keyof typeof STEP_LABEL;

const STEP_ORDER: readonly StepId[] = ['type', 'server', 'sharing', 'connect'];

/** The type chosen and what is filled of it. */
interface Chosen {
  readonly type: ConnectorTypeView;
  readonly draft: ServerDraft;
}

/** What the dialog tells of a connection made at its last step, as the connect dialog does. */
export interface CreatedConnectEnds {
  /** The connection is made: the caller closes the dialog and leaves the answer's line. */
  readonly onConnected: (answer: FlowAnswer, connectorId: string) => void;
  /** The server refused the connect, whatever became of the dialog. */
  readonly onConnectFailed: (refusal: ConnectRefusal) => void;
  /** A sign-in that ended without a connection, whatever became of the dialog. */
  readonly onNotConnected: (notice: OAuthNotice) => void;
}

function ConnectStep({
  connector,
  types,
  ends,
  onClose,
}: {
  readonly connector: ListedConnector;
  readonly types: readonly ConnectorTypeView[];
  readonly ends: CreatedConnectEnds;
  readonly onClose: () => void;
}): ReactNode {
  const [subject] = useState<ConnectSubject>({ mode: 'connect', connector });
  return (
    <>
      <p style={{ margin: 0 }}>{subjectLine(subject)}</p>
      <ConnectBody
        subject={subject}
        words={GENERIC_WORDS}
        connectLine={connectLineOf(connector, types)}
        ask={null}
        ends={{
          onConnected: (answer) => {
            ends.onConnected(answer, connector.id);
          },
          onConnectFailed: ends.onConnectFailed,
          onNotConnected: ends.onNotConnected,
        }}
        cancelLabel="Skip for now"
        onCancel={onClose}
      />
    </>
  );
}

type MakingStep = Exclude<StepId, 'connect'>;

/** The refusal `step` says over its actions; the sharing's own is under its control. */
function saidAt(step: MakingStep, refusal: Refusal | null): ReactNode {
  if (refusal === null || refusal.at === 'sharing') return null;
  if ((refusal.at === 'start') !== (step === 'sharing')) return null;
  return <RefusalLines refusal={refusal} scope="create connector" />;
}

/** The steps before the connector is there, in one form. */
function MakingSteps({
  offered,
  lookUps,
  step,
  onStep,
  pending,
  onPending,
  onCreated,
  onClose,
}: {
  readonly offered: ConnectorsResponse;
  readonly lookUps: LookUps;
  readonly step: MakingStep;
  readonly onStep: (step: MakingStep) => void;
  /** The create is in flight. */
  readonly pending: boolean;
  readonly onPending: (pending: boolean) => void;
  readonly onCreated: (connector: ConnectorView) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const [chosen, setChosen] = useState<Chosen | null>(() => {
    const type = firstOffered(offered.types);
    return type === null ? null : { type, draft: newDraft(type) };
  });
  const [sharing, setSharing] = useState<SharingDraft>(PRIVATE);
  const { presses, passes, refuse } = useServerPresses();

  if (step === 'type' || chosen === null) {
    return (
      <StepForm
        step={STEP_LABEL.type}
        faults={0}
        refusal={null}
        action={{
          label: 'Next',
          disabled: chosen === null,
          onPress: () => {
            onStep('server');
          },
        }}
        onCancel={onClose}
      >
        <TypeStep
          types={offered.types}
          value={chosen?.type.id ?? ''}
          onChange={(type) => {
            setChosen({
              type,
              draft: chosen === null ? newDraft(type) : retyped(chosen.draft, type),
            });
          }}
        />
      </StepForm>
    );
  }

  const { type } = chosen;
  const draft = filledFrom(type, chosen.draft, (url) => foundOf(lookUps.of(url)));
  const { texts, unplaced } = serverSays(type, draft, presses);

  const create = async (): Promise<void> => {
    if (!passes(type, draft)) {
      onStep('server');
      return;
    }
    onPending(true);
    try {
      const connector = await api.createConnector(createBodyOf(type, draft, audienceOf(sharing)));
      onCreated(connector);
    } catch (error) {
      const { at } = refuse(error, type, draft);
      if (at === 'control' || at === 'form') onStep('server');
    } finally {
      onPending(false);
    }
  };

  if (step === 'server') {
    return (
      <StepForm
        step={STEP_LABEL.server}
        faults={presses.faults}
        refusal={saidAt(step, unplaced)}
        action={{
          label: 'Next',
          onPress: () => {
            if (passes(type, draft)) onStep('sharing');
          },
        }}
        onCancel={onClose}
      >
        <ServerStep
          key={type.id}
          type={type}
          draft={draft}
          stored={null}
          offered={offered}
          lookUps={lookUps}
          texts={texts}
          submitted={presses.submitted}
          onChange={(change) => {
            setChosen({ type, draft: { ...chosen.draft, ...change } });
          }}
        />
      </StepForm>
    );
  }
  return (
    <StepForm
      step={STEP_LABEL.sharing}
      faults={presses.faults}
      refusal={saidAt(step, unplaced)}
      action={{
        label: 'Create',
        pendingLabel: 'Creating',
        pending,
        disabled: !sharingChosen(sharing),
        onPress: () => {
          void create();
        },
      }}
      line={pending && type.listing === 'write' ? `Starting ${draft.displayName.trim()}…` : null}
      onCancel={onClose}
    >
      <SharingStep
        draft={sharing}
        error={unplaced?.at === 'sharing' ? unplaced.text : undefined}
        disabled={pending}
        onChange={setSharing}
      />
    </StepForm>
  );
}

const NOTHING_KNOWN: ReadonlyMap<string, LookUp> = new Map();

export function AddCustomConnectorDialog({
  offered,
  servicesRead,
  onCreated,
  onConnected,
  onConnectFailed,
  onNotConnected,
  onClose,
}: CreatedConnectEnds & {
  /** The connectors' read: the types, the categories, the callback URLs and what a server may be given. */
  readonly offered: ConnectorsResponse;
  /** That read, whose failed re-read is the dialog's line. */
  readonly servicesRead: RefreshableRead;
  /** The connector is there, connected or not; the dialog goes on to connect it. */
  readonly onCreated: (connector: ConnectorView) => void;
  /** The dialog is left. */
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const { state } = useCapabilities();
  const lookUps = useSignInLookUps(NOTHING_KNOWN);
  const [step, setStep] = useState<MakingStep>('type');
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<ConnectorView | null>(null);
  // A refused create shows here, so the dialog stays until the answer.
  const close = (): void => {
    if (!pending) onClose();
  };
  return (
    <Dialog
      title="Add custom connector"
      refreshReads={[servicesRead]}
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Stepper
        steps={stepperSteps(STEP_ORDER, STEP_LABEL, created === null ? step : 'connect')}
        aria-label="Add custom connector steps"
        onStepSelect={
          created !== null || pending
            ? undefined
            : (id) => {
                setStep(id === 'type' ? 'type' : 'server');
              }
        }
      />
      {created !== null ? (
        <ConnectStep
          connector={created}
          types={offered.types}
          ends={{ onConnected, onConnectFailed, onNotConnected }}
          onClose={close}
        />
      ) : (
        <MakingSteps
          offered={offered}
          lookUps={lookUps}
          step={step}
          onStep={setStep}
          pending={pending}
          onPending={setPending}
          onCreated={(connector) => {
            for (const key of [connectorsKey, myThingsKey, toolsListKey]) {
              void readAgain(queryClient, key);
            }
            onCreated(connector);
            if (mayOffer(state, { mode: 'connect', connector })) setCreated(connector);
            else onClose();
          }}
          onClose={close}
        />
      )}
    </Dialog>
  );
}
