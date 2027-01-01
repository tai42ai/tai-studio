/**
 * The dialog that makes a publication with nothing published yet: its name, its kind and, for a
 * page kind, its target.
 */
import { type PublishingFacts, refusedFieldFromError } from '@tai42/api-client';
import {
  CONTENT_KIND_HELP,
  DialogForm,
  Field,
  placeRefusal,
  publicationKindChoices,
  publicationKindLabel,
  publicationNameHelp,
  readAgainAfterPublicationWrite,
  refusalUnder,
  Select,
  TextInput,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { PublishingFormDialog } from './PublishingFormDialog';

const SCOPE = 'create publication';

export interface NewPublicationDialogProps {
  /** The kind it makes, shown and not chosen; absent, every kind the deployment has is offered. */
  readonly kind?: 'app';
  /** Told the new publication's name, before the dialog closes. */
  readonly onCreated: (name: string) => void;
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

const refusedAmong = (error: unknown, onScreen: readonly string[]) =>
  placeRefusal(error, refusedFieldFromError(error), onScreen);

function NewPublicationForm({
  kind: fixedKind,
  publishing,
  onCreated,
  onFailed,
  onClose,
}: NewPublicationDialogProps & { readonly publishing: PublishingFacts }): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const [typedName, setTypedName] = useState('');
  const name = typedName.trim();
  const [kind, setKind] = useState<string>(fixedKind ?? 'files');
  const [target, setTarget] = useState('');
  const [refused, setRefused] = useState<unknown>(null);
  const pageKind = publishing.kinds.find((offered) => offered.name === kind);
  const onScreen = pageKind === undefined ? ['name', 'kind'] : ['name', 'kind', 'target'];
  const placed = refusedAmong(refused, onScreen);

  const create = async (): Promise<void> => {
    setRefused(null);
    try {
      await api.createPublication(
        pageKind === undefined ? { name, kind } : { name, kind, target: target.trim() },
      );
    } catch (error) {
      setRefused(error);
      onFailed({ error, scope: SCOPE, about: `${SCOPE} ${name}` });
      throw error;
    }
    void readAgainAfterPublicationWrite(queryClient, name);
    onCreated(name);
  };

  return (
    <DialogForm
      submitLabel="Create"
      pendingLabel="Creating"
      submitDisabled={name === '' || (pageKind !== undefined && target.trim() === '')}
      errorScope={SCOPE}
      failureShownInBody={(error) => refusedAmong(error, onScreen)?.member != null}
      onSubmit={create}
      onClose={onClose}
    >
      <div className="tai-stack">
        <Field
          label="Name"
          description={publicationNameHelp(publishing.domain)}
          error={refusalUnder(placed, 'name')}
        >
          <TextInput
            value={typedName}
            className="tai-mono"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setTypedName(event.target.value);
            }}
          />
        </Field>
        <Field
          label="Kind"
          description={pageKind === undefined ? CONTENT_KIND_HELP : undefined}
          error={refusalUnder(placed, 'kind')}
          group={fixedKind !== undefined}
        >
          {fixedKind === undefined ? (
            <Select
              value={kind}
              onValueChange={setKind}
              options={publicationKindChoices(publishing.kinds)}
            />
          ) : (
            <span>{publicationKindLabel(fixedKind, publishing.kinds)}</span>
          )}
        </Field>
        {pageKind === undefined ? null : (
          <Field
            label="Target"
            description={pageKind.target_help}
            error={refusalUnder(placed, 'target')}
          >
            <TextInput
              value={target}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setTarget(event.target.value);
              }}
            />
          </Field>
        )}
      </div>
    </DialogForm>
  );
}

export function NewPublicationDialog({ onClose, ...form }: NewPublicationDialogProps): ReactNode {
  return (
    <PublishingFormDialog title="New publication" onClose={onClose}>
      {(facts, close) => <NewPublicationForm {...form} publishing={facts} onClose={close} />}
    </PublishingFormDialog>
  );
}
