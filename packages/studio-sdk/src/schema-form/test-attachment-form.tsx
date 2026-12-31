/**
 * A form of a neutral schema holding an attachments field, for the field's and the
 * typed entry's tests: the attachment type is referenced through `$defs`, as a
 * served input schema carries it, and a text field follows it. The form has a submit
 * button, so Enter in a text box submits it unless the box stops the key.
 */
import type { ApiClient } from '@tai42/api-client';
import { act, render, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { type SyntheticEvent, useState } from 'react';
import { type Mock, vi } from 'vitest';

import { ApiProvider } from '../hooks/useApi';
import type { FormErrorWords } from './error-words';
import { FormReadyScope, useFormReadiness } from './form-readiness';
import { SchemaForm } from './SchemaForm';
import type { JsonSchema } from './types';

export const ATTACHMENT_FORM_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    attachments: {
      type: 'array',
      title: 'Attachments',
      items: { $ref: '#/$defs/Attachment' },
    },
    caption: { type: 'string', title: 'Caption' },
  },
  $defs: {
    Attachment: {
      title: 'Attachment',
      'x-tai42-attachment': true,
      anyOf: [
        { type: 'string', minLength: 1 },
        { $ref: '#/$defs/StoredFile' },
        { $ref: '#/$defs/ImageUrl' },
      ],
    },
    StoredFile: {
      type: 'object',
      properties: { file: { type: 'string' } },
      required: ['file'],
    },
    ImageUrl: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url'],
    },
  },
};

type MediaAccepted = Awaited<ReturnType<ApiClient['uploadMedia']>>;

/** One upload the test settles by hand. */
export interface HeldUpload {
  readonly file: File;
  readonly accept: (media: MediaAccepted) => Promise<void>;
  readonly refuse: (error: Error) => Promise<void>;
  /** Accept outside `act`, for a test that settles it in one batch with other changes. */
  readonly resolve: (media: MediaAccepted) => void;
}

function heldUploads() {
  const uploads: HeldUpload[] = [];
  const uploadMedia = vi.fn(
    (file: File, signal: AbortSignal) =>
      new Promise<MediaAccepted>((resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('The operation was aborted.'));
        });
        uploads.push({
          file,
          accept: (media) =>
            act(async () => {
              resolve(media);
              await Promise.resolve();
            }),
          refuse: (error) =>
            act(async () => {
              reject(error);
              await Promise.resolve();
            }),
          resolve,
        });
      }),
  );
  const at = (index: number): HeldUpload => {
    const upload = uploads[index];
    if (upload === undefined) throw new Error(`no upload ${String(index)}`);
    return upload;
  };
  return { client: { uploadMedia } as unknown as ApiClient, at };
}

function Harness({
  schema,
  initial,
  errorWords,
  onSubmit,
}: {
  readonly schema: JsonSchema;
  readonly initial: unknown;
  readonly errorWords: FormErrorWords | undefined;
  readonly onSubmit: () => void;
}) {
  const [value, setValue] = useState<unknown>(initial);
  const readiness = useFormReadiness();
  return (
    <form
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <FormReadyScope value={readiness.hold}>
        <SchemaForm schema={schema} value={value} onChange={setValue} errorWords={errorWords} />
      </FormReadyScope>
      <button type="submit">Submit</button>
      <output data-testid="value">{JSON.stringify(value)}</output>
      <output data-testid="ready">{readiness.ready ? 'ready' : 'not ready'}</output>
    </form>
  );
}

/** The rendered form, its uploads held for the test to settle. */
export interface AttachmentForm {
  readonly at: (index: number) => HeldUpload;
  /** The form's own submit, which no key of the field may reach. */
  readonly submit: Mock;
  readonly fileInput: HTMLInputElement;
  readonly value: () => unknown;
  /** What the form's readiness scope reads: `ready` or `not ready`. */
  readonly ready: () => string;
}

/** Render the form of `schema` around `initial`, its uploads held, its errors told in `errorWords`. */
export function renderAttachmentForm(
  initial: unknown = { attachments: [] },
  schema: JsonSchema = ATTACHMENT_FORM_SCHEMA,
  errorWords?: FormErrorWords,
): AttachmentForm {
  const held = heldUploads();
  const submit = vi.fn();
  const { container } = render(
    <ApiProvider value={held.client}>
      <Harness schema={schema} initial={initial} errorWords={errorWords} onSubmit={submit} />
    </ApiProvider>,
  );
  const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (fileInput === null) throw new Error('no file input');
  return {
    at: held.at,
    submit,
    fileInput,
    value: (): unknown => JSON.parse(screen.getByTestId('value').textContent),
    ready: (): string => screen.getByTestId('ready').textContent,
  };
}

export const png = (name: string): File => new File(['12345'], name, { type: 'image/png' });

/** A schema of one attachments field, for a host's test of its submit. */
export const ATTACHMENTS_ONLY_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    files: { type: 'array', title: 'Files', items: { 'x-tai42-attachment': true, type: 'string' } },
  },
};

/**
 * Hold the enclosing form not ready: its typed entry refuses a link of another scheme.
 * Returns the entry's input, whose clearing releases the hold.
 */
export async function refuseTypedEntry(user: UserEvent): Promise<HTMLElement> {
  const input = screen.getByRole('textbox', { name: 'Image URL or stored file' });
  await user.type(input, 'ftp://example.com/a.png{Enter}');
  return input;
}
