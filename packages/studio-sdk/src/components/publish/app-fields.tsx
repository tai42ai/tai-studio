/** An app version's start command and port, an existing app's filled from its live version. */
import type { Publication } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { errorMessage } from '../../errors';
import { useFormReadyHold } from '../../schema-form/form-readiness';
import { useRegisterRefreshableRead } from '../failed-refresh-notice';
import { Field } from '../field';
import { NumberInput, TextInput } from '../inputs';
import { ErrorState, Skeleton } from '../primitives';
import type { PublishDialogProps } from './publish-dialog-props';
import type { PublishDraft, PublishTarget } from './publish-draft';

const APP_LINE =
  "The app gets this agent's image and declared packages, and the folder at the same path as here; packages installed by hand in this session are not carried. The folder is replaced at every new version: an app keeps its data outside it, in /workspace/data or in its home, and nothing it keeps there is in a backup.";

type LiveCommand = Pick<Publication['live']['body'], 'start' | 'port'>;

const NO_COMMAND: LiveCommand = { start: null, port: null };

interface CommandFieldsProps {
  readonly draft: PublishDraft;
  readonly onChange: (changes: Partial<PublishDraft>) => void;
  readonly live: LiveCommand;
}

function CommandFields({ draft, onChange, live }: CommandFieldsProps): ReactNode {
  const start = draft.start ?? live.start ?? '';
  const port = draft.port ?? (live.port === null ? '' : String(live.port));
  useFormReadyHold(start.trim() !== '' && port !== '');
  return (
    <>
      <Field label="Start command" description="One shell line, run in the folder.">
        <TextInput
          value={start}
          onChange={(event) => {
            onChange({ start: event.target.value });
          }}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <Field label="Port">
        <NumberInput
          value={port}
          min={1}
          max={65_535}
          onChange={(event) => {
            onChange({ port: event.target.value });
          }}
        />
      </Field>
    </>
  );
}

function ExistingAppFields({
  name,
  usePublication,
  ...fields
}: Omit<CommandFieldsProps, 'live'> &
  Pick<PublishDialogProps, 'usePublication'> & { readonly name: string }): ReactNode {
  const read = usePublication(name);
  useRegisterRefreshableRead(read);
  useFormReadyHold(read.data !== undefined);
  if (read.data !== undefined) return <CommandFields {...fields} live={read.data.live.body} />;
  if (read.isPending) return <Skeleton height={120} />;
  return <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />;
}

export interface AppFieldsProps
  extends Omit<CommandFieldsProps, 'live'>, Pick<PublishDialogProps, 'usePublication'> {
  readonly target: PublishTarget;
}

export function AppFields({ target, usePublication, ...fields }: AppFieldsProps): ReactNode {
  return (
    <>
      {target.exists ? (
        <ExistingAppFields
          key={target.name}
          {...fields}
          name={target.name}
          usePublication={usePublication}
        />
      ) : (
        <CommandFields {...fields} live={NO_COMMAND} />
      )}
      <p style={{ margin: 0 }}>{APP_LINE}</p>
    </>
  );
}
