import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { png, renderAttachmentForm } from './test-attachment-form';

const chipTexts = (): string[] => screen.queryAllByRole('listitem').map((chip) => chip.textContent);

describe('SchemaForm — an attachments field', () => {
  it('draws the attach control and the typed entry, with no text box or Add per item', () => {
    renderAttachmentForm();
    const group = screen.getByRole('group', { name: 'Attachments' });
    expect(within(group).getByRole('button', { name: 'Attach' })).toBeInTheDocument();
    expect(within(group).getAllByRole('textbox')).toHaveLength(1);
    expect(
      within(group).getByRole('textbox', { name: 'Image URL or stored file' }),
    ).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: 'Add item' })).toBeNull();
  });

  it("holds each attached file's media id, in the order chosen, whatever order they land in", async () => {
    const { fileInput, at, value } = renderAttachmentForm();
    await userEvent.setup().upload(fileInput, [png('a.png'), png('b.png')]);
    expect(value()).toEqual({ attachments: [] });

    await at(1).accept({ media_id: 'm-b', kind: 'image', mime: 'image/png' });
    expect(value()).toEqual({ attachments: ['m-b'] });
    await at(0).accept({ media_id: 'm-a', kind: 'image', mime: 'image/png' });
    expect(value()).toEqual({ attachments: ['m-a', 'm-b'] });
    expect(chipTexts()).toEqual(['a.png5 Bimage', 'b.png5 Bimage']);
  });

  it('reports the form not ready while an upload is in flight or failed, ready once it is not', async () => {
    const user = userEvent.setup();
    const { fileInput, at, ready, value } = renderAttachmentForm();
    expect(ready()).toBe('ready');

    await user.upload(fileInput, [png('a.png'), png('b.png')]);
    expect(ready()).toBe('not ready');
    await at(0).accept({ media_id: 'm-a', kind: 'image', mime: 'image/png' });
    expect(ready()).toBe('not ready');
    await at(1).refuse(new Error('too large'));
    expect(ready()).toBe('not ready');
    expect(screen.getByRole('alert')).toHaveTextContent('too large');

    await user.click(screen.getByRole('button', { name: 'Remove b.png' }));
    expect(ready()).toBe('ready');
    expect(value()).toEqual({ attachments: ['m-a'] });
  });

  it('drops a removed file from the value', async () => {
    const user = userEvent.setup();
    const { fileInput, at, value } = renderAttachmentForm();
    await user.upload(fileInput, [png('a.png'), png('b.png')]);
    await at(0).accept({ media_id: 'm-a', kind: 'image', mime: 'image/png' });
    await at(1).accept({ media_id: 'm-b', kind: 'image', mime: 'image/png' });

    await user.click(screen.getByRole('button', { name: 'Remove a.png' }));
    expect(value()).toEqual({ attachments: ['m-b'] });
  });

  it('puts the typed entries after the media ids, as `{url}` and `{file}`', async () => {
    const user = userEvent.setup();
    const { fileInput, at, value } = renderAttachmentForm();
    const entry = screen.getByRole('textbox', { name: 'Image URL or stored file' });
    await user.type(entry, 'https://example.com/a.png{Enter}');
    await user.type(entry, 'res-42{Enter}');
    await user.upload(fileInput, [png('c.png')]);
    await at(0).accept({ media_id: 'm-c', kind: 'image', mime: 'image/png' });

    expect(value()).toEqual({
      attachments: ['m-c', { url: 'https://example.com/a.png' }, { file: 'res-42' }],
    });
    expect(chipTexts()).toEqual([
      'c.png5 Bimage',
      'https://example.com/a.pngImage URL',
      'res-42Stored file',
    ]);
  });

  it('shows a value it was given: its media ids and its typed entries', () => {
    renderAttachmentForm({ attachments: ['m-0', { file: 'res-1' }] });
    expect(chipTexts()).toEqual(['m-0', 'res-1Stored file']);
  });

  it('tells no attachments from a field not set, where it may be left unset', async () => {
    const user = userEvent.setup();
    const { value } = renderAttachmentForm(
      {},
      {
        type: 'object',
        properties: {
          files: {
            anyOf: [
              { type: 'array', items: { 'x-tai42-attachment': true, type: 'string' } },
              { type: 'null' },
            ],
            title: 'Files',
          },
        },
      },
    );
    const notSet = screen.getByRole('checkbox', { name: 'Not set' });
    expect(notSet).toBeChecked();

    await user.type(
      screen.getByRole('textbox', { name: 'Image URL or stored file' }),
      'res-1{Enter}',
    );
    expect(value()).toEqual({ files: [{ file: 'res-1' }] });
    expect(notSet).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Remove res-1' }));
    expect(value()).toEqual({ files: [] });
    expect(notSet).not.toBeChecked();

    await user.click(notSet);
    expect(value()).toEqual({});
    expect(notSet).toBeChecked();
  });
});
