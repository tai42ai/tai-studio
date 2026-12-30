/**
 * The dialog that replaces a variable's value. A plain value opens as it is held; a secret's is
 * never shown, so its field opens empty, and only once asked for.
 */
import type { Variable } from '@tai42/api-client';
import {
  Button,
  Checkbox,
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
import { type ReactNode, useEffect, useRef, useState } from 'react';

const SCOPE = 'save variable';

export interface EditVariableDialogProps {
  readonly variable: Variable;
  /** Told that the value was saved. */
  readonly onSaved: WriteLineEnds['noted'];
  /** Told each refusal, for the host's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function EditVariableDialog({
  variable,
  onSaved,
  onFailed,
  onClose,
}: EditVariableDialogProps): ReactNode {
  const { name, secret } = variable;
  const api = useApi();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(variable.value ?? '');
  const [asked, setAsked] = useState(false);
  const shown = !secret || asked;
  const valueRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (asked) valueRef.current?.focus();
  }, [asked]);

  const save = async (): Promise<void> => {
    try {
      await api.replaceVariable(name, value);
    } catch (error) {
      onFailed({ error, scope: SCOPE, about: `${SCOPE} ${name}` });
      throw error;
    }
    void readAgain(queryClient, variablesKey);
    onSaved({ lines: ['Saved.'], scope: SCOPE });
  };

  return (
    <FormDialog
      title={`Edit ${name}`}
      submitLabel="Save"
      pendingLabel="Saving"
      submitDisabled={!shown}
      errorScope={SCOPE}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="tai-stack">
        <Field label="Name">
          <TextInput value={name} readOnly className="tai-mono" />
        </Field>
        {shown ? (
          <Field label="Value">
            <Textarea
              ref={valueRef}
              value={value}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setValue(event.target.value);
              }}
            />
          </Field>
        ) : (
          <Field label="Value" group>
            <div>
              <Button
                type="button"
                onClick={() => {
                  setAsked(true);
                }}
              >
                {variable.has_value ? 'Replace…' : 'Enter value…'}
              </Button>
            </div>
          </Field>
        )}
        <Checkbox label="Secret" checked={secret} disabled />
      </div>
    </FormDialog>
  );
}
