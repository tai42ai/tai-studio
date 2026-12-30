import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { TextareaProps } from '../index';
import { FormReadyScope, useFormReadiness } from '../schema-form/form-readiness';
import { FormReadyHost } from '../testing';
import { Field } from './field';
import { NumberInput, Textarea, TextInput } from './inputs';

describe('TextInput', () => {
  it('renders a textbox and typing updates its value', async () => {
    const user = userEvent.setup();
    render(<TextInput aria-label="name" />);
    const input = screen.getByRole('textbox', { name: 'name' });
    await user.type(input, 'hello');
    expect(input).toHaveValue('hello');
  });

  it("wears the shared control class and appends the caller's", () => {
    render(<TextInput aria-label="name" className="tai-input-mono" />);
    expect(screen.getByRole('textbox', { name: 'name' })).toHaveAttribute(
      'class',
      'tai-input tai-input-mono',
    );
  });
});

describe('Textarea', () => {
  it('renders a multiline textbox and accepts input', async () => {
    const user = userEvent.setup();
    render(<Textarea aria-label="notes" />);
    const area = screen.getByRole('textbox', { name: 'notes' });
    await user.type(area, 'line');
    expect(area).toHaveValue('line');
    expect(area).toHaveClass('tai-textarea');
  });

  it('is disabled when it says so', () => {
    render(<Textarea aria-label="notes" disabled />);
    expect(screen.getByRole('textbox', { name: 'notes' })).toBeDisabled();
  });

  it.each(['', 'one', 'one\ntwo\n'])(
    'grows with its text between rows and maxRows by an unseen copy in its own class and cell: %j',
    (value) => {
      const ref = createRef<HTMLTextAreaElement>();
      render(
        <Textarea
          ref={ref}
          aria-label="notes"
          className="tai-textarea-mono"
          rows={2}
          maxRows={8}
          value={value}
          onChange={vi.fn()}
        />,
      );
      const area = screen.getByRole('textbox', { name: 'notes' });
      expect(ref.current).toBe(area);
      expect(area).toHaveAttribute('rows', '2');
      expect(area).not.toHaveAttribute('maxrows');
      const copy = area.previousElementSibling as HTMLElement;
      expect(copy.textContent).toBe(`${value}\n`);
      expect(copy).toHaveAttribute('aria-hidden', 'true');
      expect(copy).not.toBeVisible();
      for (const box of [copy, area]) {
        expect(box).toHaveAttribute('class', 'tai-textarea tai-textarea-grows tai-textarea-mono');
        expect(box.style.gridArea).toBe('1 / 1');
        expect(box.style.getPropertyValue('--textarea-rows')).toBe('2');
        expect(box.style.getPropertyValue('--textarea-max-rows')).toBe('8');
      }
    },
  );

  it('is its rows tall without maxRows', () => {
    const { container } = render(<Textarea aria-label="notes" rows={2} />);
    const area = screen.getByRole('textbox', { name: 'notes' });
    expect(area).toHaveAttribute('rows', '2');
    expect(area).toHaveAttribute('class', 'tai-textarea');
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toBe(area);
  });
});

/** A plugin extends the published props, a `maxRows` of its own included: no union, no such member. */
interface PluginTextareaProps extends TextareaProps {
  readonly maxRows: 'few' | 'many';
}

describe('TextareaProps', () => {
  it('is extended by a plugin and handed to Textarea', () => {
    const plugin: PluginTextareaProps = { maxRows: 'few', rows: 3 };
    const { maxRows, ...own } = plugin;
    const props: TextareaProps = own;
    render(<Textarea aria-label={maxRows} {...props} />);
    expect(screen.getByRole('textbox', { name: 'few' })).toHaveAttribute('rows', '3');
  });
});

describe('NumberInput', () => {
  it('renders a spinbutton and accepts a number', async () => {
    const user = userEvent.setup();
    render(<NumberInput aria-label="count" />, { wrapper: FormReadyHost });
    const input = screen.getByRole('spinbutton', { name: 'count' });
    await user.type(input, '42');
    expect(input).toHaveValue(42);
    expect(input).toHaveClass('tai-input');
  });

  /**
   * Types `text` as a browser reads it: one that is no number is read as empty, and is told so
   * until a value is written into the box.
   */
  function type(box: HTMLElement, text: string): void {
    const number = text === '' || !Number.isNaN(Number(text));
    const validity = { badInput: !number };
    Object.defineProperty(box, 'validity', { configurable: true, value: validity });
    const written = Object.getOwnPropertyDescriptor(box, 'value');
    if (written === undefined) throw new Error('React watches no value of the box');
    Object.defineProperty(box, 'value', {
      ...written,
      set(next: string) {
        validity.badInput = false;
        written.set?.call(box, next);
      },
    });
    fireEvent.input(box, { target: { value: number ? text : '' } });
  }

  function Held({ stored }: { readonly stored: string }) {
    const [days, setDays] = useState(stored);
    const readiness = useFormReadiness();
    return (
      <FormReadyScope value={readiness.hold}>
        <Field label="Days" description="How many." error={days === '9' ? 'Too many' : undefined}>
          <NumberInput
            value={days}
            onChange={(event) => {
              setDays(event.target.value);
            }}
          />
        </Field>
        {['', '7'].map((next) => (
          <button
            key={next}
            onClick={() => {
              setDays(next);
            }}
          >
            {`Set to "${next}"`}
          </button>
        ))}
        <output>{`${days} ${readiness.ready ? 'ready' : 'held'}`}</output>
      </FormReadyScope>
    );
  }

  it.each([
    ['is left', fireEvent.blur],
    ['is submitted by Enter', (box: HTMLElement) => fireEvent.keyDown(box, { key: 'Enter' })],
  ])(
    'keeps its value under a text that is no number, holds the form at once and says so once it %s',
    (_when, end) => {
      render(<Held stored="30" />);
      const box = screen.getByRole('spinbutton', { name: 'Days' });
      type(box, '1e');
      expect(box).toHaveValue(null);
      expect(screen.getByRole('status')).toHaveTextContent('30 held');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      end(box);
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a number');
      expect(box).toHaveAccessibleDescription('How many. Enter a number');
      expect(box).toBeInvalid();
      expect(screen.getByRole('status')).toHaveTextContent('30 held');
      type(box, '1e1');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('1e1 ready');
    },
  );

  it('holds the form at once for a text that is no number typed into an empty box', () => {
    render(<Held stored="" />);
    const box = screen.getByRole('spinbutton', { name: 'Days' });
    type(box, '-');
    expect(screen.getByRole('status')).toHaveTextContent(/^held$/);
    type(box, '');
    expect(screen.getByRole('status')).toHaveTextContent(/^ready$/);
  });

  it('hands on the empty value once a text that is no number is taken away', () => {
    render(<Held stored="30" />);
    const box = screen.getByRole('spinbutton', { name: 'Days' });
    type(box, '1e');
    fireEvent.blur(box);
    type(box, '');
    fireEvent.keyUp(box);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/^ready$/);
  });

  it.each([
    ['', null, /^ready$/],
    ['7', 7, /^7 ready$/],
  ])(
    'shows the value "%s" set from outside in place of a text that is no number',
    (next, shown, status) => {
      render(<Held stored="30" />);
      const box = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Days' });
      type(box, '1e');
      fireEvent.blur(box);
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a number');
      fireEvent.click(screen.getByRole('button', { name: `Set to "${next}"` }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(status);
      expect(box).toHaveValue(shown);
      expect(box.validity.badInput).toBe(false);
    },
  );

  it('says its own fault before the one its field was given, which returns after it', () => {
    render(<Held stored="9" />);
    const box = screen.getByRole('spinbutton', { name: 'Days' });
    expect(screen.getByRole('alert')).toHaveTextContent('Too many');
    type(box, '-');
    fireEvent.blur(box);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number');
    type(box, '9');
    expect(screen.getByRole('alert')).toHaveTextContent('Too many');
  });

  it('throws outside every scope', () => {
    // React reports the throw to the console too.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<NumberInput aria-label="count" />)).toThrow(
      /outside every FormReadyScope/,
    );
    consoleError.mockRestore();
  });
});

describe('control refs', () => {
  it('forwards a consumer ref to the native control each wrapper renders', () => {
    // A ref a wrapper accepts and drops is worse than one it refuses: React 19
    // warns about neither, so the consumer's focus call silently does nothing.
    const text = createRef<HTMLInputElement>();
    const area = createRef<HTMLTextAreaElement>();
    const number = createRef<HTMLInputElement>();

    render(
      <>
        <TextInput ref={text} aria-label="Name" />
        <Textarea ref={area} aria-label="Notes" />
        <NumberInput ref={number} aria-label="Count" />
      </>,
      { wrapper: FormReadyHost },
    );

    expect(text.current).toBe(screen.getByRole('textbox', { name: 'Name' }));
    expect(area.current).toBe(screen.getByRole('textbox', { name: 'Notes' }));
    expect(number.current).toBe(screen.getByRole('spinbutton', { name: 'Count' }));
  });
});

describe('Field', () => {
  it('associates the label, control, description, and error', () => {
    render(
      <Field label="Email" description="work address" error="required">
        <TextInput />
      </Field>,
    );

    // The label's htmlFor targets the control (accessible name = label).
    const input = screen.getByRole('textbox', { name: 'Email' });

    // aria-invalid is set because an error is present.
    expect(input).toHaveAttribute('aria-invalid', 'true');

    // aria-describedby links BOTH the description and the error text.
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const ids = (describedBy ?? '').split(' ');
    expect(ids).toHaveLength(2);
    for (const id of ids) {
      expect(document.getElementById(id)).not.toBeNull();
    }

    // The error text is exposed as an alert.
    expect(screen.getByRole('alert')).toHaveTextContent('required');
    expect(screen.getByText('work address')).toBeInTheDocument();
  });

  it('renders the description adjacent to its label, before the control', () => {
    // The description glosses the LABEL, so it sits between the label and the
    // control. Placed after the control it drifts: a group Field can wrap an
    // arbitrarily tall surface (a whole schema form), and a hint below that
    // surface reads as a footnote to nothing.
    render(
      <Field label="Params" description="what the tool accepts" group>
        <TextInput aria-label="inner" />
      </Field>,
    );

    const description = screen.getByText('what the tool accepts');
    const surface = screen.getByRole('group', { name: 'Params' });
    expect(
      description.compareDocumentPosition(surface) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByText('Params').compareDocumentPosition(description) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("keeps the field's description IDREFs when the caller adds one of its own", () => {
    // The `aria-describedby` IDREF list is shared: a caller's own `aria-describedby`
    // merges with the field's description and error IDREFs rather than replacing
    // them, so neither side's wiring silently vanishes. Both sides keep their entries.
    render(
      <>
        <span id="own-hint">no spaces allowed</span>
        <Field label="Email" description="work address" error="required">
          <TextInput aria-describedby="own-hint" />
        </Field>
      </>,
    );

    const input = screen.getByRole('textbox', { name: 'Email' });
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    expect(ids).toHaveLength(3);
    expect(ids[0]).toBe('own-hint');
    for (const id of ids) expect(document.getElementById(id)).not.toBeNull();
    expect(input).toHaveAccessibleDescription('no spaces allowed work address required');
  });

  it("lets the caller's own id and aria-invalid win over the field's", () => {
    // `id` and `aria-invalid` are single-valued, so there is nothing to merge and
    // an explicit prop is a decision: a Field hosting more than one control has
    // to be able to give the second one an id of its own, and a control that
    // knows itself invalid must be able to say so under a Field that does not.
    render(
      <Field label="Email" description="work address">
        <TextInput id="my-own-id" aria-invalid="true" />
      </Field>,
    );

    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('id', 'my-own-id');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    // The description IDREF the Field owns is untouched by either.
    expect(input).toHaveAccessibleDescription('work address');
  });

  it('omits aria-invalid and error wiring when there is no error', () => {
    render(
      <Field label="Email" description="work address">
        <TextInput />
      </Field>,
    );
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).not.toHaveAttribute('aria-invalid');
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    expect(ids).toHaveLength(1);
  });

  it('carries the design-system classes and pairs the error with an icon', () => {
    const { container } = render(
      <Field label="Email" description="work address" error="required">
        <TextInput />
      </Field>,
    );

    expect(container.querySelector('.tai-field')).not.toBeNull();
    expect(screen.getByText('Email')).toHaveClass('tai-field-label');
    expect(screen.getByText('work address')).toHaveClass('tai-field-hint');

    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass('tai-field-error');
    // The invalid state is an icon plus the message, never the color alone.
    expect(alert.querySelector('svg')).not.toBeNull();
  });
});
