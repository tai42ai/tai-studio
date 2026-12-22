/**
 * A list of attachments where no API client is provided: there is nothing to upload
 * through, so the form draws the plain list of the items' own schema.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ATTACHMENT_FORM_SCHEMA } from './test-attachment-form';
import { besideText, renderOverJsonText } from './test-json-text-host';

const INLINE = besideText({
  type: 'array',
  items: { type: 'string', 'x-tai42-attachment': true },
});
const REFERENCED = {
  ...besideText({ type: 'array', items: { $ref: '#/$defs/Attachment' } }),
  $defs: ATTACHMENT_FORM_SCHEMA.$defs,
};

describe('SchemaForm — a list of attachments with no API client', () => {
  it('draws items marked inline as text boxes and adds one', async () => {
    const value = renderOverJsonText(INLINE, ['m-1']);
    expect(screen.getByRole('textbox', { name: /^Item 1/ })).toHaveValue('m-1');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add item' }));
    expect(screen.getByRole('textbox', { name: /^Item 2/ })).toHaveValue('');
    expect(value()).toEqual(['m-1', '']);
  });

  it('draws items of a referenced attachment type and adds one', async () => {
    renderOverJsonText(REFERENCED, ['m-1', { url: 'https://example.com/a.png' }]);
    expect(screen.getByDisplayValue('m-1')).toBeInTheDocument();
    expect(screen.getByDisplayValue('https://example.com/a.png')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add item' }));
    expect(screen.getAllByRole('button', { name: /^Remove/ })).toHaveLength(3);
  });
});
