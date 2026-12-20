/**
 * A container (object, array, record) folds every child's change into the newest
 * value it knows, so changes landing in one batch, before the form renders again,
 * all reach the value. An upload settles after the render that started it, so its
 * change can share a batch with another field's.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ATTACHMENT_FORM_SCHEMA, png, renderAttachmentForm } from './test-attachment-form';
import type { JsonSchema } from './types';

const attachments = (title: string): JsonSchema => ({
  type: 'array',
  title,
  items: { $ref: '#/$defs/Attachment' },
});

/** Attachments at the top and in each item of a list. */
const LINES_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    attachments: attachments('Attachments'),
    lines: { type: 'array', title: 'Lines', items: { $ref: '#/$defs/Line' } },
  },
  $defs: {
    ...ATTACHMENT_FORM_SCHEMA.$defs,
    Line: {
      type: 'object',
      properties: { role: { type: 'string', title: 'Role' }, attachments: attachments('Files') },
    },
  },
};

/** Attachments in each entry of a map. */
const MAP_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    folders: { type: 'object', title: 'Folders', additionalProperties: attachments('Files') },
  },
  $defs: ATTACHMENT_FORM_SCHEMA.$defs,
};

const media = (id: string) => ({ media_id: id, kind: 'image', mime: 'image/png' }) as const;

const fileInputs = (): HTMLInputElement[] => [
  ...document.querySelectorAll<HTMLInputElement>('input[type="file"]'),
];

const fileInput = (index: number): HTMLInputElement => {
  const input = fileInputs()[index];
  if (input === undefined) throw new Error(`no file input ${String(index)}`);
  return input;
};

/** Run `steps` in one batch: each upload settles in it, with no render between. */
async function inOneBatch(steps: () => void, then: () => void = () => undefined): Promise<void> {
  await act(async () => {
    steps();
    await Promise.resolve();
    await Promise.resolve();
    then();
  });
}

describe('SchemaForm — a container folds changes landing before one render', () => {
  it('keeps both uploads of a top field and a list item settling in one batch', async () => {
    const { at, value } = renderAttachmentForm(
      { attachments: [], lines: [{ role: 'user', attachments: [] }] },
      LINES_SCHEMA,
    );
    const user = userEvent.setup();
    await user.upload(fileInput(0), [png('a.png')]);
    await user.upload(fileInput(1), [png('b.png')]);

    await inOneBatch(() => {
      at(0).resolve(media('m-a'));
      at(1).resolve(media('m-b'));
    });

    expect(value()).toEqual({
      attachments: ['m-a'],
      lines: [{ role: 'user', attachments: ['m-b'] }],
    });
  });

  it('keeps both uploads of two list items settling in one batch', async () => {
    const { at, value } = renderAttachmentForm(
      {
        attachments: [],
        lines: [
          { role: 'user', attachments: [] },
          { role: 'assistant', attachments: [] },
        ],
      },
      LINES_SCHEMA,
    );
    const user = userEvent.setup();
    await user.upload(fileInput(1), [png('a.png')]);
    await user.upload(fileInput(2), [png('b.png')]);

    await inOneBatch(() => {
      at(0).resolve(media('m-a'));
      at(1).resolve(media('m-b'));
    });

    expect(value()).toEqual({
      attachments: [],
      lines: [
        { role: 'user', attachments: ['m-a'] },
        { role: 'assistant', attachments: ['m-b'] },
      ],
    });
  });

  it('keeps both uploads of two map entries settling in one batch', async () => {
    const { at, value } = renderAttachmentForm({ folders: { one: [], two: [] } }, MAP_SCHEMA);
    const user = userEvent.setup();
    await user.upload(fileInput(0), [png('a.png')]);
    await user.upload(fileInput(1), [png('b.png')]);

    await inOneBatch(() => {
      at(0).resolve(media('m-a'));
      at(1).resolve(media('m-b'));
    });

    expect(value()).toEqual({ folders: { one: ['m-a'], two: ['m-b'] } });
  });

  it('keeps a settled upload when another field is typed in the same batch', async () => {
    const { at, value } = renderAttachmentForm();
    await userEvent.setup().upload(fileInput(0), [png('a.png')]);

    await inOneBatch(
      () => {
        at(0).resolve(media('m-a'));
      },
      () => {
        fireEvent.change(screen.getByRole('textbox', { name: 'Caption' }), {
          target: { value: 'hi' },
        });
      },
    );

    expect(value()).toEqual({ attachments: ['m-a'], caption: 'hi' });
  });

  it("keeps a later item's settled upload when an earlier item is removed in the same batch", async () => {
    const { at, value } = renderAttachmentForm(
      {
        lines: [
          { role: 'user', attachments: [] },
          { role: 'assistant', attachments: [] },
        ],
      },
      LINES_SCHEMA,
    );
    await userEvent.setup().upload(fileInput(2), [png('b.png')]);
    const removeFirst = screen.getByRole('button', { name: 'Remove Item 1' });

    await inOneBatch(
      () => {
        at(0).resolve(media('m-b'));
      },
      () => {
        fireEvent.click(removeFirst);
      },
    );

    expect(value()).toEqual({ lines: [{ role: 'assistant', attachments: ['m-b'] }] });
  });
});
