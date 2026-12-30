import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { FormReadyHost } from '../testing';
import { schemaWithRangeFloors } from './range-floor';
import { SchemaForm } from './SchemaForm';
import type { JsonSchema } from './types';
import { validateAgainstSchema } from './validate';

const DATE: JsonSchema = { type: 'string', format: 'date' };

/** START and END drawn as two fields: END's visibility differs from START's, so no merge. */
const SPLIT: JsonSchema = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['one', 'two'] },
    start: { ...DATE, title: 'Start' },
    end: {
      ...DATE,
      title: 'End',
      rangeStart: 'start',
      minDate: '2026-01-05',
      visibleWhen: { field: 'kind', equals: 'two' },
    },
  },
};

function endOf(schema: JsonSchema): JsonSchema | undefined {
  return schema.properties?.end;
}

describe('schemaWithRangeFloors', () => {
  it("raises the END's minDate to a later START date", () => {
    const bounded = schemaWithRangeFloors(SPLIT, { kind: 'two', start: '2026-01-10' });
    expect(endOf(bounded)?.minDate).toBe('2026-01-10');
  });

  it("keeps the END's own minDate when it is later than the START date", () => {
    const bounded = schemaWithRangeFloors(SPLIT, { kind: 'two', start: '2026-01-02' });
    expect(endOf(bounded)).toBe(endOf(SPLIT));
  });

  it('takes no bound from an empty or unreadable START', () => {
    expect(endOf(schemaWithRangeFloors(SPLIT, { kind: 'two' }))).toBe(endOf(SPLIT));
    expect(endOf(schemaWithRangeFloors(SPLIT, { kind: 'two', start: '2026-1' }))).toBe(
      endOf(SPLIT),
    );
  });

  it('takes no bound from a hidden START', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['one', 'two'] },
        start: { ...DATE, visibleWhen: { field: 'kind', equals: 'one' } },
        end: { ...DATE, rangeStart: 'start' },
      },
    };
    const values = { start: '2026-01-10' };
    expect(endOf(schemaWithRangeFloors(schema, { ...values, kind: 'two' }))?.minDate).toBe(
      undefined,
    );
    expect(endOf(schemaWithRangeFloors(schema, { ...values, kind: 'one' }))?.minDate).toBe(
      '2026-01-10',
    );
  });

  it('takes no bound from a START hidden with the field that shows it', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        kind: { type: 'string' },
        by: { type: 'string', visibleWhen: { field: 'kind', equals: 'one' } },
        start: { ...DATE, visibleWhen: { field: 'by', equals: 'x' } },
        end: { ...DATE, rangeStart: 'start' },
      },
    };
    const values = { by: 'x', start: '2026-01-10' };
    const minDate = (kind: string): unknown =>
      endOf(schemaWithRangeFloors(schema, { ...values, kind }))?.minDate;
    expect(minDate('two')).toBe(undefined);
    expect(minDate('one')).toBe('2026-01-10');
  });

  it('bounds only a date END by a date START', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        start: { type: 'string', format: 'date-time' },
        end: { ...DATE, rangeStart: 'start' },
      },
    };
    const bounded = schemaWithRangeFloors(schema, { start: '2026-01-10T09:00:00Z' });
    expect(endOf(bounded)?.minDate).toBe(undefined);
  });

  it('leaves the validator reading the declared bound', () => {
    const value = { kind: 'two', start: '2026-01-10', end: '2026-01-08' };
    expect(validateAgainstSchema(SPLIT, value).end).toMatch(/on or after the start date/);
  });
});

function Harness({ schema, initial }: { schema: JsonSchema; initial: unknown }) {
  const [value, setValue] = useState<unknown>(initial);
  return (
    <FormReadyHost>
      <SchemaForm schema={schema} value={value} onChange={setValue} />
    </FormReadyHost>
  );
}

describe('SchemaForm — a range END bounded by its START', () => {
  it("draws the END control's min from the START as it changes", () => {
    render(<Harness schema={SPLIT} initial={{ kind: 'two' }} />);
    const end = screen.getByLabelText('End');
    expect(end).toHaveAttribute('min', '2026-01-05');
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2026-01-12' } });
    expect(screen.getByLabelText('End')).toHaveAttribute('min', '2026-01-12');
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2026-01-03' } });
    expect(screen.getByLabelText('End')).toHaveAttribute('min', '2026-01-05');
  });

  it('bounds the END of a range drawn as one control', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        start: { ...DATE, title: 'Start' },
        end: { ...DATE, title: 'End', rangeStart: 'start' },
      },
    };
    render(<Harness schema={schema} initial={{ start: '2026-01-12' }} />);
    expect(screen.getByRole('group')).toBeInTheDocument();
    expect(screen.getByLabelText('End')).toHaveAttribute('min', '2026-01-12');
  });
});
