/** The field that names the tool's argument that gets the link to the file. */
import { ErrorState, Field, Select, TextInput } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { FileInput } from './useFileInput';

const LABEL = 'Input for the file';
const HELP = "Which of the tool's inputs gets the link to the file.";
const TYPED_NOTE =
  "This session cannot read the tool's inputs. Where the tool has several, type the name of the one that gets the link to the file.";

/** Whether the field holds a control the argument is picked or typed in. */
export function asksFileArgument(input: FileInput): boolean {
  return input.kind === 'typed' || (input.kind === 'read' && input.names.length > 1);
}

export interface FileInputFieldProps {
  readonly input: FileInput;
  readonly value: string;
  readonly onChange: (name: string) => void;
  readonly error: string | undefined;
}

/** Drawn where the argument is asked for, or where the read that would say so failed. */
export function FileInputField({ input, value, onChange, error }: FileInputFieldProps): ReactNode {
  if (input.kind === 'failed') {
    return (
      <Field label={LABEL} group>
        <ErrorState message={input.message} onRetry={input.retry} />
      </Field>
    );
  }
  if (!asksFileArgument(input)) return null;
  return (
    <Field label={LABEL} description={input.kind === 'read' ? HELP : TYPED_NOTE} error={error}>
      {input.kind === 'read' ? (
        <Select
          value={value}
          onValueChange={onChange}
          options={input.names.map((name) => ({ value: name, label: name }))}
        />
      ) : (
        <TextInput
          value={value}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </Field>
  );
}
