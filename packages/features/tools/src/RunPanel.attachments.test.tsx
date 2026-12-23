/**
 * The run panel's submit with an attachments field: the field's value is each attached
 * file's media id, then each typed entry; neither run door starts while an upload is in
 * flight or failed or the typed entry shows its refusal; the values stay after a run.
 */
import type { ApiClient } from '@tai42/api-client';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AutoFormRunPanel } from './RunPanel';
import { fullProjection, renderWithProviders, type StubApiClient } from './test-utils';

const ATTACHMENTS_SCHEMA = {
  type: 'object',
  properties: { input: { $ref: '#/$defs/Input' } },
  required: ['input'],
  $defs: {
    Input: {
      type: 'object',
      properties: {
        text: { type: 'string', title: 'Text' },
        attachments: { type: 'array', title: 'Attachments', items: { $ref: '#/$defs/Attachment' } },
      },
    },
    Attachment: {
      'x-tai42-attachment': true,
      anyOf: [
        { type: 'string', minLength: 1 },
        { $ref: '#/$defs/StoredFile' },
        { $ref: '#/$defs/ImageUrl' },
      ],
    },
    StoredFile: { type: 'object', properties: { file: { type: 'string' } }, required: ['file'] },
    ImageUrl: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
  },
} as const;

type MediaAccepted = Awaited<ReturnType<ApiClient['uploadMedia']>>;

/** Uploads the test settles by hand, in any order. */
function heldUploads() {
  const settles: {
    accept: (media: MediaAccepted) => Promise<void>;
    refuse: (error: Error) => Promise<void>;
  }[] = [];
  const uploadMedia = vi.fn(
    () =>
      new Promise<MediaAccepted>((resolve, reject) => {
        settles.push({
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
  const at = (index: number) => {
    const settle = settles[index];
    if (settle === undefined) throw new Error(`no upload ${String(index)}`);
    return settle;
  };
  return { uploadMedia, at };
}

const image = (media_id: string): MediaAccepted => ({ media_id, kind: 'image', mime: 'image/png' });
const png = (name: string): File => new File(['12345'], name, { type: 'image/png' });

function renderPanel() {
  const uploads = heldUploads();
  const runTool = vi.fn().mockResolvedValue({ kind: 'result', result: 'done' });
  const submitToolRun = vi.fn().mockResolvedValue({ run_id: 'bg1' });
  const client: StubApiClient = {
    runTool,
    submitToolRun,
    getToolRun: vi.fn().mockReturnValue(new Promise(() => undefined)),
    listToolRuns: vi.fn().mockResolvedValue([]),
    uploadMedia: uploads.uploadMedia,
  };
  const { container } = renderWithProviders(
    <AutoFormRunPanel toolName="model_call" schema={ATTACHMENTS_SCHEMA} />,
    { client, projection: fullProjection() },
  );
  const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (fileInput === null) throw new Error('no file input');
  return { ...uploads, runTool, submitToolRun, fileInput };
}

const runButton = (): HTMLElement => screen.getByRole('button', { name: 'Run' });
const backgroundButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Run in background' });
const entryInput = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Image URL or stored file' });

async function runDoorsOpen(): Promise<void> {
  await vi.waitFor(() => {
    for (const button of [runButton(), backgroundButton()]) {
      expect(button).toBeEnabled();
      expect(button).not.toHaveAttribute('aria-disabled');
    }
  });
}

/** Both buttons are held, not disabled, and pressed; the caller checks that nothing ran. */
async function pressHeldRunDoors(user: UserEvent): Promise<void> {
  for (const button of [runButton(), backgroundButton()]) {
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toHaveAttribute('disabled');
    await user.click(button);
  }
}

describe('AutoFormRunPanel — an attachments field', () => {
  it('sends the media ids, then the typed entries, and sends them again on a second Run', async () => {
    const user = userEvent.setup();
    const { fileInput, at, runTool } = renderPanel();
    await runDoorsOpen();

    await user.upload(fileInput, [png('a.png'), png('b.png')]);
    await at(1).accept(image('m-b'));
    await at(0).accept(image('m-a'));
    await user.type(entryInput(), 'https://example.com/c.png{Enter}');
    await user.type(entryInput(), 'res-42{Enter}');
    const sent = {
      input: {
        attachments: ['m-a', 'm-b', { url: 'https://example.com/c.png' }, { file: 'res-42' }],
      },
    };

    await user.click(runButton());
    expect(runTool).toHaveBeenCalledWith(
      { tool: 'model_call', kwargs: sent },
      expect.any(AbortSignal),
    );
    expect(await screen.findByText('Result')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Remove a.png' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove res-42' })).toBeInTheDocument();
    await user.click(runButton());
    expect(runTool).toHaveBeenCalledTimes(2);
    expect(runTool).toHaveBeenLastCalledWith(
      { tool: 'model_call', kwargs: sent },
      expect.any(AbortSignal),
    );
  });

  it('starts no run while an upload is in flight or failed', async () => {
    const user = userEvent.setup();
    const { fileInput, at, runTool, submitToolRun } = renderPanel();
    await runDoorsOpen();

    await user.upload(fileInput, [png('a.png')]);
    await pressHeldRunDoors(user);
    await user.type(screen.getByRole('textbox', { name: 'Text' }), 'hello{Enter}');
    expect(runTool).not.toHaveBeenCalled();

    await at(0).refuse(new Error('too large'));
    await pressHeldRunDoors(user);
    await user.type(screen.getByRole('textbox', { name: 'Text' }), '{Enter}');
    expect(runTool).not.toHaveBeenCalled();
    expect(submitToolRun).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Remove a.png' }));
    await runDoorsOpen();
    await user.click(backgroundButton());
    expect(submitToolRun).toHaveBeenCalledWith({
      tool_name: 'model_call',
      arguments: { input: { text: 'hello' } },
    });
    expect(runTool).not.toHaveBeenCalled();
  });

  it('starts no run while the typed entry shows its refusal', async () => {
    const user = userEvent.setup();
    const { runTool, submitToolRun } = renderPanel();
    await runDoorsOpen();

    await user.type(entryInput(), 'ftp://example.com/a.png{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Type an image's http or https link or its data: URI, or a stored file's id.",
    );
    await pressHeldRunDoors(user);
    await user.type(screen.getByRole('textbox', { name: 'Text' }), 'hi{Enter}');
    expect(runTool).not.toHaveBeenCalled();
    expect(submitToolRun).not.toHaveBeenCalled();

    await user.clear(entryInput());
    await runDoorsOpen();
  });

  it("starts no run from the form's own submit while the form is not ready", async () => {
    const user = userEvent.setup();
    const { runTool } = renderPanel();
    await runDoorsOpen();
    const form = runButton().closest('form');
    if (form === null) throw new Error('no form');

    await user.type(entryInput(), 'ftp://example.com/a.png{Enter}');
    fireEvent.submit(form);

    await user.clear(entryInput());
    await runDoorsOpen();
    expect(runTool).not.toHaveBeenCalled();
    fireEvent.submit(form);
    await vi.waitFor(() => {
      expect(runTool).toHaveBeenCalledTimes(1);
    });
  });
});
