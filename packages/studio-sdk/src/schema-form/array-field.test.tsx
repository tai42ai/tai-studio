import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ATTACHMENT_FORM_SCHEMA, png, renderAttachmentForm } from './test-attachment-form';
import type { JsonSchema } from './types';

/** A list whose items each hold an attachments field: state the value does not carry. */
const LINES_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    lines: { type: 'array', title: 'Lines', items: { $ref: '#/$defs/Line' } },
  },
  $defs: {
    ...ATTACHMENT_FORM_SCHEMA.$defs,
    Line: {
      type: 'object',
      properties: {
        role: { type: 'string', title: 'Role' },
        attachments: {
          type: 'array',
          title: 'Attachments',
          items: { $ref: '#/$defs/Attachment' },
        },
      },
    },
  },
};

const fileInputs = (): HTMLInputElement[] => [
  ...document.querySelectorAll<HTMLInputElement>('input[type="file"]'),
];

describe('SchemaForm — an array field', () => {
  it("keeps each item's own state with it when an earlier item is removed", async () => {
    const user = userEvent.setup();
    const { at, value } = renderAttachmentForm(
      {
        lines: [
          { role: 'user', attachments: [] },
          { role: 'assistant', attachments: [] },
        ],
      },
      LINES_SCHEMA,
    );
    const [first, second] = fileInputs();
    if (first === undefined || second === undefined) throw new Error('two file inputs expected');
    await user.upload(first, [png('first.png')]);
    await user.upload(second, [png('second.png')]);

    await user.click(screen.getByRole('button', { name: 'Remove Item 1' }));
    expect(value()).toEqual({ lines: [{ role: 'assistant', attachments: [] }] });
    const remaining = screen.getByRole('group', { name: 'Attachments' });
    expect(within(remaining).getByRole('listitem')).toHaveTextContent('second.png');

    await at(0).accept({ media_id: 'm-first', kind: 'image', mime: 'image/png' });
    expect(value()).toEqual({ lines: [{ role: 'assistant', attachments: [] }] });
    await at(1).accept({ media_id: 'm-second', kind: 'image', mime: 'image/png' });
    expect(value()).toEqual({ lines: [{ role: 'assistant', attachments: ['m-second'] }] });
  });
});
