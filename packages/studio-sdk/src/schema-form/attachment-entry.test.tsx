import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ATTACHMENT_ENTRY_REFUSAL } from './attachment-entry';
import { png, renderAttachmentForm } from './test-attachment-form';

const REFUSAL = "Type an image's http or https link or its data: URI, or a stored file's id.";
const HELP =
  "Add an image by its link, which the model's provider opens, or a stored file by its id. Press Enter to add it.";

const entryInput = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Image URL or stored file' });

const chipTexts = (): string[] => screen.queryAllByRole('listitem').map((chip) => chip.textContent);

describe('the typed attachment entry', () => {
  it('is labelled, with its placeholder and its help line tied to it', () => {
    renderAttachmentForm();
    const input = entryInput();
    expect(input).toHaveAttribute('placeholder', 'https://example.com/image.png');
    expect(input).toHaveAccessibleDescription(HELP);
    expect(screen.getByText(HELP)).toHaveClass('tai-field-hint');
  });

  it('adds an image URL and a stored file id on Enter, keeping the focus and starting no submit', async () => {
    const user = userEvent.setup();
    const { value, submit } = renderAttachmentForm();
    const input = entryInput();
    await user.type(input, '  https://example.com/a.png  {Enter}');
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    await user.type(input, 'res-42{Enter}');

    expect(submit).not.toHaveBeenCalled();
    expect(value()).toEqual({
      attachments: [{ url: 'https://example.com/a.png' }, { file: 'res-42' }],
    });
    expect(chipTexts()).toEqual(['https://example.com/a.pngImage URL', 'res-42Stored file']);
  });

  it('adds an image URL and a stored file id on leaving the input', async () => {
    const user = userEvent.setup();
    const { value } = renderAttachmentForm();
    await user.type(entryInput(), 'https://example.com/b.png');
    await user.tab();
    await user.type(entryInput(), 'res-7');
    await user.tab();

    expect(value()).toEqual({
      attachments: [{ url: 'https://example.com/b.png' }, { file: 'res-7' }],
    });
    expect(entryInput()).toHaveValue('');
  });

  it('adds nothing for an empty input', async () => {
    const user = userEvent.setup();
    const { value, submit } = renderAttachmentForm();
    await user.type(entryInput(), '   {Enter}');
    await user.click(entryInput());
    await user.tab();
    expect(value()).toEqual({ attachments: [] });
    expect(submit).not.toHaveBeenCalled();
  });

  it('adds an http link as an https one is', async () => {
    const user = userEvent.setup();
    const { value } = renderAttachmentForm();
    await user.type(entryInput(), 'http://example.com/c.png{Enter}');
    expect(value()).toEqual({ attachments: [{ url: 'http://example.com/c.png' }] });
    expect(chipTexts()).toEqual(['http://example.com/c.pngImage URL']);
  });

  it('shows an image\'s data: URI as "Inline image" and its text nowhere', async () => {
    const user = userEvent.setup();
    const uri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg';
    const { value } = renderAttachmentForm();
    await user.type(entryInput(), `${uri}{Enter}`);

    expect(value()).toEqual({ attachments: [{ url: uri }] });
    expect(chipTexts()).toEqual(['Inline image']);
    expect(screen.getByTitle('Inline image')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Inline image' })).toBeInTheDocument();
    const shown = document.body.innerHTML.replace(screen.getByTestId('value').outerHTML, '');
    expect(shown).not.toContain('iVBORw0KGgo');
  });

  it.each([
    ['another scheme', 'ftp://example.com/a.png'],
    ['a link with no host', 'https:///a.png'],
    ['a data: URI of no image', 'data:text/plain;base64,aGk='],
  ])('refuses %s in place, holding the form not ready until the text changes', async (_, text) => {
    const user = userEvent.setup();
    const { value, ready } = renderAttachmentForm();
    const input = entryInput();
    await user.type(input, `${text}{Enter}`);

    expect(ATTACHMENT_ENTRY_REFUSAL).toBe(REFUSAL);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(REFUSAL);
    expect(alert).toHaveClass('tai-field-error');
    expect(input).toHaveValue(text);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(`${HELP} ${REFUSAL}`);
    expect(input).toHaveAttribute('aria-errormessage', alert.id);
    expect(value()).toEqual({ attachments: [] });
    expect(ready()).toBe('not ready');

    await user.type(input, 'x');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(ready()).toBe('ready');
  });

  it("moves the focus to the next chip's Remove, else into the input", async () => {
    const user = userEvent.setup();
    const { value } = renderAttachmentForm();
    const input = entryInput();
    await user.type(input, 'res-1{Enter}');
    await user.type(input, 'res-2{Enter}');
    await user.type(input, 'res-1{Enter}');

    const [firstRemove] = screen.getAllByRole('button', { name: 'Remove res-1' });
    if (firstRemove === undefined) throw new Error('no chip for res-1');
    await user.click(firstRemove);
    expect(value()).toEqual({ attachments: [{ file: 'res-2' }, { file: 'res-1' }] });
    expect(screen.getByRole('button', { name: 'Remove res-2' })).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove res-1' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(value()).toEqual({ attachments: [] });
    expect(entryInput()).toHaveFocus();
  });

  it('tabs through Attach, each Remove in order, the entry, then the next field', async () => {
    const user = userEvent.setup();
    const { fileInput, at } = renderAttachmentForm();
    await user.upload(fileInput, [png('a.png')]);
    await at(0).accept({ media_id: 'm-a', kind: 'image', mime: 'image/png' });
    await user.type(entryInput(), 'res-1{Enter}');

    const attach = screen.getByRole('button', { name: 'Attach' });
    attach.focus();
    const order = [
      screen.getByRole('button', { name: 'Remove a.png' }),
      screen.getByRole('button', { name: 'Remove res-1' }),
      entryInput(),
      screen.getByRole('textbox', { name: 'Caption' }),
    ];
    for (const next of order) {
      await user.tab();
      expect(next).toHaveFocus();
    }
  });

  it('paints only through the design tokens, so both themes hold', async () => {
    const user = userEvent.setup();
    renderAttachmentForm();
    const input = entryInput();
    expect(input).toHaveClass('tai-input');
    await user.type(input, 'ftp://example.com{Enter}');
    for (const element of [input, screen.getByRole('alert'), screen.getByText(HELP)]) {
      expect(element.getAttribute('style') ?? '').not.toMatch(/color|background/);
    }
  });
});
