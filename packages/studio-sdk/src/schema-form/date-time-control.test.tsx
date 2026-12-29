import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FormReadyHost } from '../testing';
import { FormReadyScope, useFormReadiness } from './form-readiness';
import { SchemaForm } from './SchemaForm';
import type { FieldWords, JsonSchema } from './types';

const AT: JsonSchema = { type: 'string', format: 'date-time', title: 'At' };

function Harness({ at, initial }: { at: JsonSchema; initial: unknown }) {
  const [value, setValue] = useState<unknown>(initial);
  const schema: JsonSchema = { type: 'object', properties: { at } };
  return (
    <>
      <FormReadyHost>
        <SchemaForm schema={schema} value={value} onChange={setValue} />
      </FormReadyHost>
      <button
        onClick={() => {
          setValue(initial);
        }}
      >
        Restore
      </button>
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

function emitted(): string {
  return screen.getByTestId('value').textContent;
}

describe.each([
  ['Asia/Jerusalem', '+03:00', '2026-07-01T11:30'],
  ['America/New_York', '-04:00', '2026-07-01T04:30'],
  ['Asia/Kolkata', '+05:30', '2026-07-01T14:00'],
])('SchemaForm — a date and time in %s', (zone, offset, clock) => {
  beforeEach(() => {
    vi.stubEnv('TZ', zone);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows an instant on the browser's clock and leaves it as it was sent until it is changed", () => {
    render(<Harness at={AT} initial={{ at: '2026-07-01T08:30:00Z' }} />);
    const input = screen.getByLabelText('At');
    expect(input).toHaveAttribute('type', 'datetime-local');
    expect(input).toHaveValue(clock);
    expect(emitted()).toBe('{"at":"2026-07-01T08:30:00Z"}');
  });

  it("answers with the browser's offset on the picked day", () => {
    render(<Harness at={AT} initial={{}} />);
    const input = screen.getByLabelText('At');
    fireEvent.change(input, { target: { value: '2026-07-01T09:30' } });
    expect(emitted()).toBe(`{"at":"2026-07-01T09:30:00${offset}"}`);
    expect(input).toHaveValue('2026-07-01T09:30');
    fireEvent.change(input, { target: { value: '' } });
    expect(emitted()).toBe('{}');
  });

  it('holds what is typed, a year on its way included, and shows a value changed from outside', () => {
    render(<Harness at={AT} initial={{ at: '2026-07-01T08:30:00Z' }} />);
    const input = screen.getByLabelText('At');
    for (const year of ['0002', '0020', '0202', '2027']) {
      fireEvent.change(input, { target: { value: `${year}-07-01T09:30` } });
      expect(input).toHaveValue(`${year}-07-01T09:30`);
    }
    expect(emitted()).toBe(`{"at":"2027-07-01T09:30:00${offset}"}`);
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(input).toHaveValue(clock);
  });
});

describe('SchemaForm — a date and time', () => {
  it('reads a clock time the day skips back as the instant sent, once it is left', () => {
    vi.stubEnv('TZ', 'Europe/Berlin');
    render(<Harness at={AT} initial={{}} />);
    const input = screen.getByLabelText('At');
    fireEvent.change(input, { target: { value: '2026-03-29T02:30' } });
    expect(input).toHaveValue('2026-03-29T02:30');
    expect(emitted()).toBe('{"at":"2026-03-29T03:30:00+02:00"}');
    fireEvent.blur(input);
    expect(input).toHaveValue('2026-03-29T03:30');
    vi.unstubAllEnvs();
  });

  it('bounds the control by the whole days of its dates', () => {
    render(<Harness at={{ ...AT, minDate: '2026-07-01', maxDate: '2026-07-31' }} initial={{}} />);
    const input = screen.getByLabelText('At');
    expect(input).toHaveAttribute('min', '2026-07-01T00:00');
    expect(input).toHaveAttribute('max', '2026-07-31T23:59');
  });

  it('keeps the second of an instant that has one', () => {
    vi.stubEnv('TZ', 'UTC');
    render(<Harness at={AT} initial={{ at: '2026-07-01T08:30:15Z' }} />);
    const input = screen.getByLabelText('At');
    expect(input).toHaveDisplayValue(/^2026-07-01T08:30:15/);
    expect(input).toHaveAttribute('step', '1');
    // The second typed as 05 is 0 on its way.
    fireEvent.change(input, { target: { value: '2026-07-01T08:30' } });
    expect(input).toHaveAttribute('step', '1');
    vi.unstubAllEnvs();
  });
});

const HALF = 'Enter a date and a time';

/** The control as a browser reports a part of a clock: no value, and an input it cannot read. */
function hold(input: HTMLElement, partial: boolean): void {
  Object.defineProperty(input, 'validity', {
    configurable: true,
    value: { badInput: partial },
  });
}

function HeldHarness({
  schema,
  words,
}: {
  schema: JsonSchema;
  words?: Readonly<Record<string, FieldWords>>;
}) {
  const [value, setValue] = useState<unknown>({ show: true });
  const readiness = useFormReadiness();
  return (
    <FormReadyScope value={readiness.hold}>
      <SchemaForm schema={schema} value={value} onChange={setValue} fieldWording={words} />
      <button
        onClick={() => {
          setValue({ show: false });
        }}
      >
        Hide
      </button>
      <button
        onClick={() => {
          setValue({ show: true, at: '2026-07-07' });
        }}
      >
        Set
      </button>
      <output>{readiness.ready ? 'ready' : 'held'}</output>
    </FormReadyScope>
  );
}

const form = (at: JsonSchema): JsonSchema => ({ type: 'object', properties: { at } });
const state = (): string => screen.getByRole('status').textContent;

const DATE: JsonSchema = { type: 'string', format: 'date' };

describe.each<[string, JsonSchema, string, string]>([
  ['a date', { ...DATE, title: 'At' }, '2026-07-01', 'Enter a date'],
  ['a time', { type: 'string', format: 'time', title: 'At' }, '09:30', 'Enter a time'],
  ['a number', { type: 'number', title: 'At' }, '15', 'Enter a number'],
])('SchemaForm — %s typed in part', (_, at, whole, sentence) => {
  it('holds the form at once until it is whole or emptied, and says so once it is left', () => {
    render(<HeldHarness schema={form(at)} />);
    const input = screen.getByLabelText('At');
    hold(input, true);
    fireEvent.keyUp(input);
    expect(state()).toBe('held');
    expect(screen.queryByText(sentence)).not.toBeInTheDocument();
    fireEvent.blur(input);
    expect(screen.getByText(sentence)).toBeInTheDocument();
    expect(input).toBeInvalid();
    expect(state()).toBe('held');
    hold(input, false);
    fireEvent.change(input, { target: { value: whole } });
    expect(screen.queryByText(sentence)).not.toBeInTheDocument();
    expect(state()).toBe('ready');
    hold(input, true);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(state()).toBe('held');
    hold(input, false);
    fireEvent.keyUp(input);
    expect(screen.queryByText(sentence)).not.toBeInTheDocument();
    expect(state()).toBe('ready');
  });

  it("says the field's own sentence where the form carries one", () => {
    render(<HeldHarness schema={form(at)} words={{ at: { invalid: 'The whole, please' } }} />);
    const input = screen.getByLabelText('At');
    hold(input, true);
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toHaveTextContent('The whole, please');
  });
});

describe('SchemaForm — a date set from outside over a part of one', () => {
  it('shows the date set and lets the form go', () => {
    render(<HeldHarness schema={form({ ...DATE, title: 'At' })} />);
    const input = screen.getByLabelText('At');
    fireEvent.change(input, { target: { value: '2026-07-01' } });
    hold(input, true);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a date');
    expect(state()).toBe('held');
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(state()).toBe('ready');
    expect(input).toHaveValue('2026-07-07');
  });
});

describe('SchemaForm — the dates of a range typed in part', () => {
  const range: JsonSchema = {
    type: 'object',
    properties: {
      start: { ...DATE, title: 'Start' },
      end: { ...DATE, title: 'End', rangeStart: 'start' },
    },
  };

  it('says so at each and holds the form until both are whole', () => {
    render(<HeldHarness schema={range} words={{ end: { invalid: 'The whole, please' } }} />);
    const [start, end] = [screen.getByLabelText('Start'), screen.getByLabelText('End')];
    for (const input of [start, end]) {
      hold(input, true);
      fireEvent.blur(input);
    }
    expect(screen.getByText('Enter a date')).toBeInTheDocument();
    expect(screen.getByText('The whole, please')).toBeInTheDocument();
    fireEvent.change(start, { target: { value: '2026-07-01' } });
    expect(state()).toBe('held');
    fireEvent.change(end, { target: { value: '2026-07-02' } });
    expect(state()).toBe('ready');
  });
});

describe('SchemaForm — a date without its time', () => {
  it('holds the form at once until it is whole, and says so once it is left', () => {
    render(<HeldHarness schema={form(AT)} />);
    const input = screen.getByLabelText('At');
    hold(input, true);
    fireEvent.keyUp(input);
    expect(screen.queryByText(HALF)).not.toBeInTheDocument();
    fireEvent.blur(input);
    expect(screen.getByText(HALF)).toBeInTheDocument();
    expect(input).toBeInvalid();
    expect(state()).toBe('held');
    hold(input, false);
    fireEvent.change(input, { target: { value: '2026-07-01T09:30' } });
    expect(screen.queryByText(HALF)).not.toBeInTheDocument();
    expect(state()).toBe('ready');
  });

  it('lets the form go once it is emptied, and never holds an empty one', () => {
    render(<HeldHarness schema={form(AT)} />);
    const input = screen.getByLabelText('At');
    hold(input, false);
    fireEvent.blur(input);
    expect(state()).toBe('ready');
    hold(input, true);
    fireEvent.blur(input);
    expect(state()).toBe('held');
    hold(input, false);
    fireEvent.keyUp(input);
    expect(screen.queryByText(HALF)).not.toBeInTheDocument();
    expect(state()).toBe('ready');
  });

  it("says the field's own sentence where the form carries one", () => {
    render(<HeldHarness schema={form(AT)} words={{ at: { invalid: 'Both, please' } }} />);
    const input = screen.getByLabelText('At');
    hold(input, true);
    fireEvent.blur(input);
    expect(screen.getByText('Both, please')).toBeInTheDocument();
    expect(screen.queryByText(HALF)).not.toBeInTheDocument();
  });

  it('holds the form from inside an object, and holds nothing once it is hidden', () => {
    const slot: JsonSchema = {
      ...form(AT),
      title: 'Slot',
      visibleWhen: { field: 'show', equals: true },
    };
    render(
      <HeldHarness
        schema={{ type: 'object', properties: { show: { type: 'boolean', title: 'Show' }, slot } }}
      />,
    );
    const input = screen.getByLabelText('At');
    hold(input, true);
    fireEvent.blur(input);
    expect(screen.getByText(HALF)).toBeInTheDocument();
    expect(state()).toBe('held');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByLabelText('At')).not.toBeInTheDocument();
    expect(state()).toBe('ready');
  });
});
