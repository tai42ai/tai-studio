import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { FormReadyHost } from '../testing';
import { SchemaForm } from './SchemaForm';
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

  it('draws every item of a list another owner loads', () => {
    const tags: JsonSchema = {
      type: 'object',
      properties: { tags: { type: 'array', title: 'Tags', items: { type: 'string' } } },
    };
    const onChange = (): void => undefined;
    const view = render(
      <FormReadyHost>
        <SchemaForm schema={tags} value={{ tags: ['a'] }} onChange={onChange} />
      </FormReadyHost>,
    );
    view.rerender(
      <FormReadyHost>
        <SchemaForm schema={tags} value={{ tags: ['a', 'b', 'c'] }} onChange={onChange} />
      </FormReadyHost>,
    );
    expect(screen.getAllByRole('button', { name: /^Remove Item/ })).toHaveLength(3);
    expect(screen.getAllByRole('textbox').map((box) => (box as HTMLInputElement).value)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it.each([
    ["the author's words", { points: { itemLabel: 'Stop {n}' } }, ['Stop 1', 'Stop 2']],
    ['the built-in words', undefined, ['Item 1', 'Item 2']],
  ])('heads each item of a titled model with its number, in %s', (_, fieldWording, headings) => {
    const points: JsonSchema = {
      type: 'object',
      properties: {
        points: { type: 'array', title: 'Points', items: { $ref: '#/$defs/Point' } },
      },
      $defs: {
        Point: {
          type: 'object',
          title: 'Point',
          properties: { x: { type: 'string', title: 'X' } },
        },
      },
    };
    render(
      <FormReadyHost>
        <SchemaForm
          schema={points}
          value={{ points: [{ x: 'a' }, { x: 'b' }] }}
          onChange={() => undefined}
          fieldWording={fieldWording}
        />
      </FormReadyHost>,
    );
    for (const heading of headings) {
      expect(screen.getByRole('group', { name: heading })).toBeInTheDocument();
    }
    expect(screen.queryByText('Point')).not.toBeInTheDocument();
  });
});
