/**
 * The dialog that edits a custom connector: the server step filled from the record, its type behind
 * it, read-only. A save that ends connections or renames the tools is confirmed first, by what
 * stands. The record is read once per opening, so nothing typed is overwritten.
 */
import type {
  ConnectionView,
  ConnectorEdited,
  ConnectorsResponse,
  ConnectorTypeView,
  ConnectorView,
} from '@tai42/api-client';
import {
  ConfirmDialog,
  connectionsKey,
  connectorsKey,
  countedNoun,
  Dialog,
  errorMessage,
  ErrorState,
  myThingsKey,
  othersNote,
  readAgain,
  type RefreshableRead,
  Spinner,
  standingConnectionsOf,
  Stepper,
  toolsListKey,
  useApi,
  useCapabilities,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { editBodyOf, editReachOf } from './custom-connector-body';
import {
  type FilledDraft,
  type ServerDraft,
  signInUrl,
  type StoredConnector,
  storedDraft,
} from './custom-connector-draft';
import { RefusalLines, StepForm } from './custom-connector-form';
import { type LookUp, useSignInLookUps } from './custom-connector-look-up';
import { filledFrom, serverSays, useServerPresses } from './custom-connector-server-form';
import { ServerStep } from './custom-connector-server-step';
import { TypeStep } from './custom-connector-type-step';
import { connectorEditKey } from './keys';
import { stepperSteps } from './stepper-steps';

/** The line a saved edit leaves: how many connections it ended, where it ended any. */
export function savedLine({ connector, revoked_connections: revoked }: ConnectorEdited): string {
  return revoked === 0 ? 'Saved.' : `Saved. Revoked ${countedNoun(revoked, connector.noun)}.`;
}

/** The connector `id` as its owner declared it. */
function useStoredConnector(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: connectorEditKey(id),
    queryFn: async ({ signal }): Promise<StoredConnector> => {
      const read = await api.getConnector(id, signal);
      if (!('connectable' in read)) {
        const { source, definition, credential } = read;
        if (source.kind === 'custom' && definition !== null && credential !== null) {
          return { ...read, source, definition, credential };
        }
      }
      throw new Error(`${read.display_name} is not a connector of yours to edit.`);
    },
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** The record's own sign-in, the answer its address has before anything is looked up. */
function knownSignIn(
  type: ConnectorTypeView,
  stored: StoredConnector,
): ReadonlyMap<string, LookUp> {
  const { credential, ways } = stored;
  if (credential.kind !== 'oauth') return new Map();
  const automatic = ways.find((way) => way.kind === 'oauth')?.automatic_client ?? 'none';
  const signIn = { issuer: credential.issuer, automatic_client: automatic };
  return new Map([
    [
      signInUrl(type, storedDraft(type, stored)),
      { status: 'found', found: { signIn, nameHint: '' } },
    ],
  ]);
}

/** What a save is confirmed over: the connections it ends, `null` for none, and a rename. */
interface Confirmed {
  readonly ends: { readonly total: number; readonly others: number } | null;
  readonly renames: boolean;
}

/** The line of a save that ends connections: how many, how many of other people, and what follows. */
function endsLine(
  { total, others }: NonNullable<Confirmed['ends']>,
  { noun }: ConnectorView,
): string {
  const [were, follows] =
    total === 1
      ? ['was', 'It is revoked, and its owner connects again.']
      : ['were', 'They are revoked, and their owners connect again.'];
  return `This changes the server ${countedNoun(total, noun)} ${were} made for${othersNote(others)}. ${follows}`;
}

function SaveConfirm({
  connector,
  ends,
  renames,
  pending,
  onConfirm,
  onClose,
}: Confirmed & {
  readonly connector: ConnectorView;
  readonly pending: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <ConfirmDialog
      title={`Save ${connector.display_name}?`}
      confirmLabel={ends === null ? 'Save' : 'Save and revoke'}
      pendingLabel="Saving"
      isPending={pending}
      cancelDisabled={pending}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      {ends !== null ? <p style={{ margin: 0 }}>{endsLine(ends, connector)}</p> : null}
      {renames ? <p style={{ margin: 0 }}>Its tools are renamed.</p> : null}
    </ConfirmDialog>
  );
}

type EditStep = 'type' | 'server';

const STEP_LABEL: Record<EditStep, string> = { type: 'Type', server: 'Server' };

function EditSteps({
  type,
  stored,
  offered,
  connections,
  pending,
  onPending,
  onSaved,
  onClose,
}: {
  readonly type: ConnectorTypeView;
  readonly stored: StoredConnector;
  readonly offered: ConnectorsResponse;
  readonly connections: readonly ConnectionView[];
  readonly pending: boolean;
  readonly onPending: (pending: boolean) => void;
  readonly onSaved: (answer: ConnectorEdited) => void;
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const [step, setStep] = useState<EditStep>('server');
  const [held, setHeld] = useState<ServerDraft>(() => storedDraft(type, stored));
  const [known] = useState(() => knownSignIn(type, stored));
  const lookUps = useSignInLookUps(known);
  const [confirm, setConfirm] = useState<Confirmed | null>(null);
  const { presses, passes, refuse } = useServerPresses();

  // Nothing found fills a record's own names or moves its credential.
  const fill = (draft: ServerDraft): FilledDraft => filledFrom(type, draft, () => null);
  const before = fill(storedDraft(type, stored));
  const draft = fill(held);
  const reach = editReachOf(type, before, draft);
  const { texts, unplaced } = serverSays(type, draft, presses);

  const save = async (): Promise<void> => {
    onPending(true);
    try {
      onSaved(await api.editConnector(stored.id, editBodyOf(type, before, draft)));
    } catch (error) {
      refuse(error, type, draft);
    } finally {
      setConfirm(null);
      onPending(false);
    }
  };
  const press = (): void => {
    if (!passes(type, draft)) return;
    const standing = standingConnectionsOf(state, stored, connections);
    const ends = reach.endsConnections && standing.total > 0 ? standing : null;
    if (ends !== null || reach.renames) setConfirm({ ends, renames: reach.renames });
    else void save();
  };

  return (
    <>
      <Stepper
        steps={stepperSteps(['type', 'server'], STEP_LABEL, step)}
        aria-label="Edit custom connector steps"
        onStepSelect={
          pending
            ? undefined
            : () => {
                setStep('type');
              }
        }
      />
      <StepForm
        step={STEP_LABEL[step]}
        faults={presses.faults}
        refusal={
          step === 'server' && unplaced !== null ? (
            <RefusalLines refusal={unplaced} scope="edit connector" />
          ) : null
        }
        action={
          step === 'type'
            ? {
                label: 'Next',
                onPress: () => {
                  setStep('server');
                },
              }
            : { label: 'Save', pendingLabel: 'Saving', pending, onPress: press }
        }
        line={pending && reach.starts ? `Starting ${draft.displayName.trim()}…` : null}
        onCancel={onClose}
      >
        {step === 'type' ? (
          <TypeStep types={offered.types} value={type.id} />
        ) : (
          <ServerStep
            type={type}
            draft={draft}
            stored={stored}
            offered={offered}
            lookUps={lookUps}
            texts={texts}
            submitted={presses.submitted}
            onChange={(change) => {
              setHeld({ ...held, ...change });
            }}
          />
        )}
      </StepForm>
      {confirm !== null ? (
        <SaveConfirm
          connector={stored}
          {...confirm}
          pending={pending}
          onConfirm={() => {
            void save();
          }}
          onClose={() => {
            if (!pending) setConfirm(null);
          }}
        />
      ) : null}
    </>
  );
}

export function EditCustomConnectorDialog({
  connector,
  offered,
  servicesRead,
  connections,
  onSaved,
  onClose,
}: {
  /** The custom connector, its owner's to edit. */
  readonly connector: ConnectorView;
  /** The connectors' read: the types, the categories, the callback URLs and what a server may be given. */
  readonly offered: ConnectorsResponse;
  /** That read, whose failed re-read is the dialog's line. */
  readonly servicesRead: RefreshableRead;
  /** The connections the caller reads: their own of the connector are counted in the confirm. */
  readonly connections: readonly ConnectionView[];
  /** The edit is saved: the caller closes the dialog and leaves {@link savedLine}. */
  readonly onSaved: (answer: ConnectorEdited) => void;
  /** The dialog is left without a save. */
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const read = useStoredConnector(connector.id);
  const [pending, setPending] = useState(false);
  const { source } = connector;
  const type =
    source.kind === 'custom' ? offered.types.find(({ id }) => id === source.type) : undefined;
  // A refused save shows here, so the dialog stays until the answer.
  const close = (): void => {
    if (!pending) onClose();
  };
  return (
    <Dialog
      title={`Edit ${connector.display_name}`}
      refreshNoun={connector.display_name}
      refreshReads={[servicesRead]}
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      {type === undefined ? (
        <ErrorState message="This deployment does not have the connector's type." />
      ) : read.isLoadingError ? (
        <ErrorState
          message={errorMessage(read.error)}
          onRetry={() => {
            void read.refetch();
          }}
        />
      ) : read.data === undefined ? (
        <Spinner label={`Loading ${connector.display_name}…`} />
      ) : (
        <EditSteps
          type={type}
          stored={read.data}
          offered={offered}
          connections={connections}
          pending={pending}
          onPending={setPending}
          onSaved={(answer) => {
            for (const key of [connectorsKey, connectionsKey, myThingsKey, toolsListKey]) {
              void readAgain(queryClient, key);
            }
            onSaved(answer);
          }}
          onClose={close}
        />
      )}
    </Dialog>
  );
}
