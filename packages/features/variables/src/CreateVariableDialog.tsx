/** The dialog that adds a variable: its name, its value as typed, and whether it is secret. */
import { refusedFieldFromError } from '@tai42/api-client';
import {
  Checkbox,
  errorMessage,
  Field,
  FormDialog,
  readAgain,
  Textarea,
  TextInput,
  useApi,
  variablesKey,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useId, useState } from 'react';

const SCOPE = 'create variable';
const NAME_HELP =
  'Upper-case letters, digits and underscores, a letter first: API_KEY. It never changes.';
const SECRET_HELP = 'Encrypted. Never shown again — not to you.';

const refusesName = (error: unknown): boolean => refusedFieldFromError(error) === 'name';

export interface CreateVariableDialogProps {
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function CreateVariableDialog({ onFailed, onClose }: CreateVariableDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const secretHelpId = useId();
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [secret, setSecret] = useState(false);
  const [refused, setRefused] = useState<unknown>(null);

  const create = async (): Promise<void> => {
    setRefused(null);
    try {
      await api.createVariable({ name, value, secret });
    } catch (error) {
      setRefused(error);
      onFailed({ error, scope: SCOPE, about: `${SCOPE} ${name}` });
      throw error;
    }
    void readAgain(queryClient, variablesKey);
  };

  return (
    <FormDialog
      title="Add variable"
      submitLabel="Create"
      pendingLabel="Creating"
      submitDisabled={name === ''}
      errorScope={SCOPE}
      failureShownInBody={refusesName}
      onSubmit={create}
      onClose={onClose}
    >
      <div className="tai-stack">
        <Field
          label="Name"
          description={NAME_HELP}
          error={refusesName(refused) ? errorMessage(refused) : undefined}
        >
          <TextInput
            value={name}
            className="tai-mono"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </Field>
        <Field label="Value">
          <Textarea
            value={value}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setValue(event.target.value);
            }}
          />
        </Field>
        <div className="tai-stack tai-stack-2">
          <Checkbox
            label="Secret"
            checked={secret}
            onCheckedChange={setSecret}
            aria-describedby={secretHelpId}
          />
          <p id={secretHelpId} className="tai-field-hint" style={{ margin: 0 }}>
            {SECRET_HELP}
          </p>
        </div>
      </div>
    </FormDialog>
  );
}
