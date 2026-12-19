/**
 * A form of a neutral schema holding an attachments field, for the field's and the
 * typed entry's tests: the attachment type is referenced through `$defs`, as a
 * served input schema carries it, and a text field follows it.
 */
import type { ApiClient } from '@tai42/api-client';
import { act, render, screen } from '@testing-library/react';
import { type SyntheticEvent, useState } from 'react';
import { type Mock, vi } from 'vitest';

import { ApiProvider } from '../hooks/useApi';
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
  initial,
  onSubmit,
}: {
  readonly initial: unknown;
  readonly onSubmit: () => void;
}) {
  const [value, setValue] = useState<unknown>(initial);
  const [ready, setReady] = useState(true);
  return (
    <form
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <SchemaForm
        schema={ATTACHMENT_FORM_SCHEMA}
        value={value}
        onChange={setValue}
        onReadyChange={setReady}
      />
      <output data-testid="value">{JSON.stringify(value)}</output>
      <output data-testid="ready">{ready ? 'ready' : 'not ready'}</output>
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
  /** What the form last reported: `ready` or `not ready`. */
  readonly ready: () => string;
}

/** Render the form around `initial`, its uploads held. */
export function renderAttachmentForm(initial: unknown = { attachments: [] }): AttachmentForm {
  const held = heldUploads();
  const submit = vi.fn();
  const { container } = render(
    <ApiProvider value={held.client}>
      <Harness initial={initial} onSubmit={submit} />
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
