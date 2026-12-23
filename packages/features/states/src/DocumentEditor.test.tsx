import type { JsonSchema } from '@tai42/studio-sdk';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DocumentEditor } from './DocumentEditor';
import { renderWithProviders } from './test-utils';

const FILES_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    files: { type: 'array', title: 'Files', items: { 'x-tai42-attachment': true } },
  },
};

describe('DocumentEditor', () => {
  it('saves nothing while a field of the document holds a refused attachment link', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    renderWithProviders(
      <DocumentEditor
        schema={FILES_SCHEMA}
        initial={undefined}
        pending={false}
        error={null}
        onCancel={vi.fn()}
        onSubmitStart={vi.fn()}
        onSave={onSave}
      />,
      { client: {} },
    );
    const entry = screen.getByRole('textbox', { name: 'Image URL or stored file' });
    await user.type(entry, 'ftp://example.com/a.png{Enter}');
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).not.toHaveAttribute('disabled');
    await user.click(save);
    expect(onSave).not.toHaveBeenCalled();

    await user.clear(entry);
    await user.click(save);
    expect(onSave).toHaveBeenCalledWith({});
  });
});
