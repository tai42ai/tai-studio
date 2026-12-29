/**
 * How the stylesheet draws the two kinds of header cell a table holds.
 *
 * A column header is a label, drawn in capitals. A row header names a record, and a
 * record's name drawn in capitals is another name than the one it has. jsdom applies
 * no stylesheet, so the sheet's own selectors are asked which cell each one reaches.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Table, TBody, TD, TH, THead, TR } from './table';
import { declarationsOf, readRules, selectorsOf } from './test-css-reader';

const here = dirname(fileURLToPath(import.meta.url));
const rules = readRules(readFileSync(resolve(here, 'components.css'), 'utf8'));

/** The values the sheet's table rules declare for `property` on `cell`, in sheet order. */
function valuesOn(cell: Element, property: string): string[] {
  return rules
    .filter((rule) =>
      selectorsOf(rule.selector).some(
        (selector) => selector.startsWith('.tai-table ') && cell.matches(selector),
      ),
    )
    .flatMap((rule) => declarationsOf(rule.body))
    .filter((declaration) => declaration.property === property)
    .map((declaration) => declaration.value);
}

describe('the header cells of a table', () => {
  it('draws a column header as a label and a row header as the cells beside it', () => {
    render(
      <Table>
        <THead>
          <TR>
            <TH>Name</TH>
            <TH>Idle</TH>
          </TR>
        </THead>
        <TBody>
          <TR>
            <TH scope="row">short-jobs</TH>
            <TD>600 s</TD>
          </TR>
        </TBody>
      </Table>,
    );
    const column = screen.getByRole('columnheader', { name: 'Name' });
    const row = screen.getByRole('rowheader', { name: 'short-jobs' });
    const cell = screen.getByRole('cell', { name: '600 s' });

    expect(valuesOn(column, 'text-transform')).toEqual(['uppercase']);
    for (const property of ['text-transform', 'font-family', 'font-size', 'color']) {
      expect(valuesOn(row, property)).toEqual([]);
    }
    for (const property of ['padding', 'vertical-align', 'border-bottom']) {
      expect(valuesOn(row, property)).toEqual(valuesOn(cell, property));
    }
  });
});
