import { describe, expect, it } from 'vitest';

import {
  displayBlocksOf,
  elementDrawingOrder,
  fieldDrawingOrder,
  type FieldElement,
  fieldNamesOf,
  pageElementRuns,
} from './page-elements';
import type { JsonSchema } from './types';

const DATE: JsonSchema = { type: 'string', format: 'date' };
const TIME: JsonSchema = { type: 'string', format: 'time' };
const TIMED: Readonly<Record<string, JsonSchema>> = {
  start: DATE,
  end: { ...DATE, rangeStart: 'start' },
  start_time: { ...TIME, timeOf: 'start' },
  end_time: { ...TIME, timeOf: 'end' },
  note: { type: 'string' },
};

interface HeadingElement {
  readonly kind: 'heading';
  readonly text: string;
}
type Element = FieldElement | HeadingElement;

const field = (name: string): FieldElement => ({ kind: 'field', name });
const heading = (text: string): HeadingElement => ({ kind: 'heading', text });

describe('elementDrawingOrder', () => {
  it('lands an element declared between a date and its time after the time', () => {
    const intro = heading('Intro');
    const elements: Element[] = [field('start'), intro, field('start_time'), field('note')];
    expect(elementDrawingOrder(elements, TIMED)).toEqual([
      field('start'),
      field('start_time'),
      intro,
      field('note'),
    ]);
  });

  it('moves a time declared before its date and keeps every other element in place', () => {
    const top = heading('Top');
    const bottom = heading('Bottom');
    const elements: Element[] = [top, field('end_time'), field('start'), field('end'), bottom];
    expect(elementDrawingOrder(elements, TIMED)).toEqual([
      top,
      field('start'),
      field('end'),
      field('end_time'),
      bottom,
    ]);
  });

  it('keeps leading, trailing and only-element pages unchanged', () => {
    const a = heading('A');
    const b = heading('B');
    expect(elementDrawingOrder([a, field('note')], TIMED)).toEqual([a, field('note')]);
    expect(elementDrawingOrder([field('note'), b], TIMED)).toEqual([field('note'), b]);
    expect(elementDrawingOrder([a, b], TIMED)).toEqual([a, b]);
    expect(elementDrawingOrder([], TIMED)).toEqual([]);
  });

  it('returns the given element objects untouched', () => {
    const intro = heading('Intro');
    const drawn = elementDrawingOrder<Element>([field('start_time'), intro, field('start')], TIMED);
    expect(drawn[0]).toBe(intro);
  });

  it('is idempotent', () => {
    const elements: Element[] = [
      field('end_time'),
      heading('A'),
      field('end'),
      field('start_time'),
      heading('B'),
      field('start'),
    ];
    const once = elementDrawingOrder(elements, TIMED);
    expect(once).toEqual([
      heading('A'),
      field('end'),
      field('end_time'),
      heading('B'),
      field('start'),
      field('start_time'),
    ]);
    expect(elementDrawingOrder(once, TIMED)).toEqual(once);
  });
});

describe('fieldDrawingOrder', () => {
  it('puts each time right after its date', () => {
    expect(fieldDrawingOrder(['start', 'end', 'start_time', 'end_time'], TIMED)).toEqual([
      'start',
      'start_time',
      'end',
      'end_time',
    ]);
  });

  it('moves a time declared before its date', () => {
    expect(fieldDrawingOrder(['end_time', 'start', 'end'], TIMED)).toEqual([
      'start',
      'end',
      'end_time',
    ]);
  });

  it('keeps a form without timeOf unchanged', () => {
    const properties = { b: DATE, a: { type: 'string' }, t: TIME } as const;
    expect(fieldDrawingOrder(['b', 'a', 't'], properties)).toEqual(['b', 'a', 't']);
  });

  it('keeps a time whose date is not listed in place', () => {
    expect(fieldDrawingOrder(['note', 'end_time', 'start'], TIMED)).toEqual([
      'note',
      'end_time',
      'start',
    ]);
  });

  it('is idempotent', () => {
    const once = fieldDrawingOrder(['end_time', 'end', 'start_time', 'start'], TIMED);
    expect(once).toEqual(['end', 'end_time', 'start', 'start_time']);
    expect(fieldDrawingOrder(once, TIMED)).toEqual(once);
  });

  const CHAIN: Readonly<Record<string, JsonSchema>> = {
    d: DATE,
    t1: { ...TIME, timeOf: 'd' },
    t2: { ...TIME, timeOf: 't1' },
  };
  const CYCLE: Readonly<Record<string, JsonSchema>> = {
    a: { ...TIME, timeOf: 'b' },
    b: { ...TIME, timeOf: 'a' },
    c: { type: 'string' },
  };

  it('keeps a time pointing at a moving name in place', () => {
    expect(fieldDrawingOrder(['d', 't1', 't2'], CHAIN)).toEqual(['d', 't1', 't2']);
    expect(fieldDrawingOrder(['t2', 't1', 'd'], CHAIN)).toEqual(['t2', 'd', 't1']);
  });

  it('keeps a timeOf cycle in place', () => {
    expect(fieldDrawingOrder(['a', 'b', 'c'], CYCLE)).toEqual(['a', 'b', 'c']);
    expect(fieldDrawingOrder(['c', 'b', 'a'], CYCLE)).toEqual(['c', 'b', 'a']);
  });

  it('is idempotent on a chain or a cycle', () => {
    for (const [names, properties] of [
      [['t2', 't1', 'd'], CHAIN],
      [['c', 'b', 'a'], CYCLE],
    ] as const) {
      const once = fieldDrawingOrder(names, properties);
      expect(fieldDrawingOrder(once, properties)).toEqual(once);
    }
  });
});

describe('pageElementRuns', () => {
  it('groups consecutive fields into one run and passes other elements through', () => {
    const top = heading('Top');
    const middle = heading('Middle');
    const elements: Element[] = [top, field('start'), field('note'), middle, field('end')];
    const runs = pageElementRuns(elements, TIMED);
    expect(runs).toEqual([
      { kind: 'element', element: top },
      { kind: 'fields', names: ['start', 'note'] },
      { kind: 'element', element: middle },
      { kind: 'fields', names: ['end'] },
    ]);
    expect(runs[0]).toEqual({ kind: 'element', element: top });
    expect(runs[0]?.kind === 'element' && runs[0].element).toBe(top);
  });

  it('groups the drawn order, so a time joins its date run', () => {
    const intro = heading('Intro');
    expect(pageElementRuns<Element>([field('start'), intro, field('start_time')], TIMED)).toEqual([
      { kind: 'fields', names: ['start', 'start_time'] },
      { kind: 'element', element: intro },
    ]);
  });

  it('draws leading, trailing and only-element pages', () => {
    const a = heading('A');
    const b = heading('B');
    expect(pageElementRuns<Element>([a, field('note')], TIMED)).toEqual([
      { kind: 'element', element: a },
      { kind: 'fields', names: ['note'] },
    ]);
    expect(pageElementRuns<Element>([field('note'), b], TIMED)).toEqual([
      { kind: 'fields', names: ['note'] },
      { kind: 'element', element: b },
    ]);
    expect(pageElementRuns<Element>([a, b], TIMED)).toEqual([
      { kind: 'element', element: a },
      { kind: 'element', element: b },
    ]);
    expect(pageElementRuns<Element>([field('start'), field('note')], TIMED)).toEqual([
      { kind: 'fields', names: ['start', 'note'] },
    ]);
    expect(pageElementRuns([], TIMED)).toEqual([]);
  });
});

describe('fieldNamesOf / displayBlocksOf', () => {
  const a = heading('A');
  const b = heading('B');
  const elements: Element[] = [a, field('end_time'), field('start'), b, field('end')];

  it('lists the field names in their declared order', () => {
    expect(fieldNamesOf(elements)).toEqual(['end_time', 'start', 'end']);
  });

  it('lists every other element in its declared order', () => {
    const blocks = displayBlocksOf(elements);
    expect(blocks).toEqual([a, b]);
    expect(blocks[0]).toBe(a);
  });

  it('gives empty lists for a page without that kind', () => {
    expect(fieldNamesOf([a])).toEqual([]);
    expect(displayBlocksOf([field('note')])).toEqual([]);
  });
});
