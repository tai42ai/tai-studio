import { describe, expect, it } from 'vitest';

import {
  conversionsOf,
  countingDefault,
  defaultIn,
  offeredPairs,
  pairLabel,
} from './conversion-pairs';
import { conversion, CSV, FORMATS, ownConversion, PDF, TEXT } from './test-utils';

const PDF_TO_TEXT = { from_format: PDF, to_format: TEXT };
const CSV_TO_TEXT = { from_format: CSV, to_format: TEXT };

describe('pairLabel', () => {
  it('reads a pair by its labels', () => {
    expect(pairLabel(FORMATS, PDF_TO_TEXT)).toBe('PDF to Text');
  });
});

describe('the two lists', () => {
  const everyone = conversion();
  const own = ownConversion();

  it('are told apart by the owner', () => {
    expect(conversionsOf([everyone, own], 'everyone')).toEqual([everyone]);
    expect(conversionsOf([everyone, own], 'own')).toEqual([own]);
  });

  it('have a default each', () => {
    const second = ownConversion({ tool: 'acme_reader', is_default: false });
    expect(defaultIn([everyone, second, own], 'own', PDF_TO_TEXT)).toBe(own);
    expect(defaultIn([everyone, second, own], 'everyone', PDF_TO_TEXT)).toBe(everyone);
    expect(defaultIn([everyone, own], 'own', CSV_TO_TEXT)).toBeUndefined();
  });
});

describe('countingDefault', () => {
  it('is the one of the own list', () => {
    const own = ownConversion();
    expect(countingDefault([conversion(), own], PDF_TO_TEXT)).toBe(own);
  });

  it('is the one of the own list also where its tool is not loaded', () => {
    const own = ownConversion({ loaded: false });
    expect(countingDefault([conversion(), own], PDF_TO_TEXT)).toBe(own);
  });

  it('is the one for everyone where the own list has none of the pair', () => {
    const everyone = conversion();
    const own = ownConversion(CSV_TO_TEXT);
    expect(countingDefault([everyone, own], PDF_TO_TEXT)).toBe(everyone);
  });

  it('is none for a pair that neither list has', () => {
    expect(countingDefault([conversion()], CSV_TO_TEXT)).toBeUndefined();
  });
});

describe('offeredPairs', () => {
  it('gives a pair of both lists once', () => {
    expect(offeredPairs([conversion(), ownConversion()])).toEqual([PDF_TO_TEXT]);
  });

  it('leaves out a pair whose default that counts is not loaded, though another tool is', () => {
    expect(
      offeredPairs([
        conversion(),
        ownConversion({ loaded: false }),
        ownConversion({ tool: 'acme_reader', is_default: false }),
        conversion(CSV_TO_TEXT),
      ]),
    ).toEqual([CSV_TO_TEXT]);
  });

  it('gives a pair whose own default is loaded, though the one for everyone is not', () => {
    expect(offeredPairs([conversion({ loaded: false }), ownConversion()])).toEqual([PDF_TO_TEXT]);
  });
});
