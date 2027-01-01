import { describe, expect, it } from 'vitest';

import { compareFormats, formatGroups, formatLabel } from './formats';
import { CSV, FORMATS, MP3, MP4, PDF, PNG, TEXT, WORD } from './test-utils';

const labels = (groups: ReturnType<typeof formatGroups>) =>
  groups.map(({ label, options }) => [label, options.map((option) => option.label)]);

describe('formatLabel', () => {
  it('reads a format by its label', () => {
    expect(formatLabel(FORMATS, PDF)).toBe('PDF');
  });

  it('shows a format without a label as its type', () => {
    expect(formatLabel(FORMATS, 'application/x-acme')).toBe('application/x-acme');
  });
});

describe('compareFormats', () => {
  it('orders by the labels, not by the types', () => {
    expect([WORD, PDF, CSV].sort((a, b) => compareFormats(FORMATS, a, b))).toEqual([
      CSV,
      PDF,
      WORD,
    ]);
  });
});

describe('formatGroups', () => {
  it('lists the formats by group in the set order, each group by label', () => {
    expect(labels(formatGroups(FORMATS, [MP4, MP3, PNG, WORD, TEXT, PDF, CSV], 'from'))).toEqual([
      ['Documents', ['CSV', 'PDF', 'Text', 'Word']],
      ['Images', ['PNG image']],
      ['Audio', ['MP3 audio']],
      ['Video', ['MP4 video']],
    ]);
  });

  it('puts Text first in a To box', () => {
    expect(labels(formatGroups(FORMATS, [CSV, PDF, TEXT], 'to'))).toEqual([
      ['Documents', ['Text', 'CSV', 'PDF']],
    ]);
  });

  it('leaves out a group with no format', () => {
    expect(labels(formatGroups(FORMATS, [MP4, PDF], 'from'))).toEqual([
      ['Documents', ['PDF']],
      ['Video', ['MP4 video']],
    ]);
  });

  it('lists a format offered twice once', () => {
    expect(labels(formatGroups(FORMATS, [PDF, PDF], 'from'))).toEqual([['Documents', ['PDF']]]);
  });

  it('groups a format that is not listed by its type', () => {
    expect(labels(formatGroups(FORMATS, ['application/x-acme', 'audio/x-acme'], 'from'))).toEqual([
      ['Documents', ['application/x-acme']],
      ['Audio', ['audio/x-acme']],
    ]);
  });

  it('keeps a disabled format in its place', () => {
    expect(formatGroups(FORMATS, [CSV, PDF], 'from', [CSV])).toEqual([
      {
        label: 'Documents',
        options: [
          { value: CSV, label: 'CSV', disabled: true },
          { value: PDF, label: 'PDF', disabled: false },
        ],
      },
    ]);
  });
});
