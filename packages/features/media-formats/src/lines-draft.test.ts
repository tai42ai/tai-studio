import { describe, expect, it } from 'vitest';

import { type DraftLine, draftLines, emptySide, newLine, withFrom, withTo } from './lines-draft';
import { CSV, PDF, TEXT, WORD } from './test-utils';

const OFFERED = [
  { from_format: PDF, to_format: TEXT },
  { from_format: PDF, to_format: WORD },
  { from_format: CSV, to_format: TEXT },
];

const line = (overrides: Partial<DraftLine> = {}): DraftLine => ({
  id: 0,
  from: '',
  to: '',
  told: false,
  ...overrides,
});

describe('a line of the draft', () => {
  it('takes an id of its own, also where a line before it was removed', () => {
    const lines = draftLines(OFFERED).slice(1);
    expect(newLine(lines).id).toBe(3);
    expect(newLine([]).id).toBe(0);
  });

  it('fills To where From leads to one format, and empties it where it leads to more', () => {
    expect(withFrom(line(), CSV, OFFERED).to).toBe(TEXT);
    expect(withFrom(line({ from: CSV, to: TEXT }), PDF, OFFERED).to).toBe('');
  });

  it('names the box it still needs, From before To', () => {
    expect(emptySide(line())).toBe('from');
    expect(emptySide(line({ from: PDF }))).toBe('to');
    expect(emptySide(line({ from: PDF, to: TEXT }))).toBeUndefined();
  });

  it('stays told until it is filled', () => {
    const told = line({ told: true });
    expect(withFrom(told, PDF, OFFERED).told).toBe(true);
    expect(withFrom(told, CSV, OFFERED).told).toBe(false);
    expect(withTo({ ...told, from: PDF }, WORD).told).toBe(false);
  });
});
