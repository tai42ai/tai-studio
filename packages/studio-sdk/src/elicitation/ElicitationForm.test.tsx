import type { ApiClient } from '@tai42/api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiProvider } from '../hooks/useApi';
import { ATTACHMENTS_ONLY_SCHEMA, refuseTypedEntry } from '../schema-form/test-attachment-form';
import type { JsonSchema } from '../schema-form/types';
import { ElicitationForm } from './ElicitationForm';

const schema: JsonSchema = {
  type: 'object',
  properties: { city: { type: 'string', title: 'City' } },
  required: ['city'],
};

describe('ElicitationForm', () => {
  it('renders the message and returns the typed answer on submit (round-trip)', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ElicitationForm message="Where to?" schema={schema} onSubmit={onSubmit} />);

    expect(screen.getByText('Where to?')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'City' }), 'London');
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).toHaveBeenCalledWith({ city: 'London' });
  });

  it('blocks submit and surfaces errors when the answer is invalid', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ElicitationForm message="Where to?" schema={schema} onSubmit={onSubmit} />);

    // Required `city` left empty -> submit is blocked and nothing is emitted.
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('takes a required text typed and removed again for no answer', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ElicitationForm message="Where to?" schema={schema} onSubmit={onSubmit} />);
    const city = screen.getByRole('textbox', { name: 'City' });
    await user.type(city, 'x');
    await user.clear(city);

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByText('"city" is required')).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.type(city, 'London');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onSubmit).toHaveBeenCalledWith({ city: 'London' });
  });

  it('refuses a number at its exclusive minimum beside the field, and takes the next one', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const steps: JsonSchema = {
      type: 'object',
      properties: { steps: { type: 'integer', title: 'Steps', exclusiveMinimum: 0 } },
    };
    render(<ElicitationForm message="How many?" schema={steps} onSubmit={onSubmit} />);
    const box = screen.getByRole('spinbutton', { name: 'Steps' });

    await user.type(box, '0');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(box).toHaveAccessibleDescription('must be greater than 0');
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(box);
    await user.type(box, '1');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onSubmit).toHaveBeenCalledWith({ steps: 1 });
  });

  it('shows a cancel affordance only when onCancel is provided', () => {
    const { rerender } = render(<ElicitationForm message="m" schema={schema} onSubmit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    rerender(<ElicitationForm message="m" schema={schema} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('lays the widget out on the design-system stack, prose and row classes', () => {
    render(
      <ElicitationForm message="Where to?" schema={schema} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );

    const root = screen.getByTestId('elicitation-form');
    expect(root).toHaveClass('tai-stack');
    // The measure rule targets a paragraph INSIDE `.tai-prose`, so the class is
    // on the wrapper and the message is the paragraph it applies to.
    const message = screen.getByText('Where to?');
    expect(message.tagName).toBe('P');
    expect(message.parentElement).toHaveClass('tai-prose');

    const actions = root.querySelector('.tai-row');
    expect(actions).not.toBeNull();
    expect(within(actions as HTMLElement).getByRole('button', { name: 'Submit' })).toBeVisible();
    expect(within(actions as HTMLElement).getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('keeps the focus on Submit while an answer is in flight, and submits once', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const form = (busy: boolean) => (
      <ElicitationForm
        message="Where to?"
        schema={schema}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        busy={busy}
      />
    );
    const { rerender } = render(form(false));
    await user.type(screen.getByRole('textbox', { name: 'City' }), 'London');
    const submit = screen.getByRole('button', { name: 'Submit' });
    submit.focus();
    await user.keyboard('{Enter}');
    rerender(form(true));

    expect(submit).not.toHaveAttribute('disabled');
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).toHaveAccessibleName('Submitting…');
    expect(submit).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('renders the message, the field and the submit action', () => {
    render(<ElicitationForm message="Where to?" schema={schema} onSubmit={vi.fn()} />);

    expect(screen.getByTestId('elicitation-form')).toHaveClass('tai-stack');
    expect(screen.getByText('Where to?')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'City' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Submit' })).toHaveAccessibleName('Submit');
  });

  it('holds its submit while a field of the answer is not ready', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <ApiProvider value={{} as ApiClient}>
        <ElicitationForm message="m" schema={ATTACHMENTS_ONLY_SCHEMA} onSubmit={onSubmit} />
      </ApiProvider>,
    );
    const entry = await refuseTypedEntry(user);
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).not.toHaveAttribute('disabled');
    await user.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(entry);
    await user.click(submit);
    expect(onSubmit).toHaveBeenCalledWith({});
  });
});
