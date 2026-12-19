/**
 * Which row the stylesheet's hover tint lands on when one table sits in a cell of
 * another.
 *
 * The pointer hovers every ancestor of the element it is over, so a row is hovered
 * along with the rows of the table nested in it. jsdom holds no pointer: the sheet's
 * own selector is asked with `[data-hovered]` standing in for `:hover`, stamped on
 * the element under the pointer and on each of its ancestors.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Table, TBody, TD, TH, THead, TR } from './table';
import { readRules, rowHoverRule } from './test-css-reader';

const here = dirname(fileURLToPath(import.meta.url));

const { selector } = rowHoverRule(readRules(readFileSync(resolve(here, 'components.css'), 'utf8')));

/** The ids of the rows tinted while the pointer is over the element `id` names. */
function tintedOver(id: string): string[] {
  const { container, unmount } = render(
    <Table>
      <THead>
        <TR id="outer-head">
          <TH>Calls</TH>
        </TR>
      </THead>
      <TBody>
        <TR id="outer-row">
          <TD>
            <span id="outer-text">2 calls</span>
            <Table>
              <THead>
                <TR id="inner-head">
                  <TH>Name</TH>
                </TR>
              </THead>
              <TBody>
                <TR id="inner-row">
                  <TD id="inner-cell">echo</TD>
                </TR>
                <TR id="inner-diff" className="tai-diff-added">
                  <TD>fetch</TD>
                </TR>
              </TBody>
            </Table>
            <table>
              <tbody>
                <tr id="plain-row">
                  <td>plain</td>
                </tr>
              </tbody>
            </table>
          </TD>
        </TR>
        <TR id="outer-sibling">
          <TD>none</TD>
        </TR>
      </TBody>
    </Table>,
  );
  let under = container.querySelector(`#${id}`);
  if (under === null) throw new Error(`nothing is drawn as ${id}`);
  for (; under !== null; under = under.parentElement) under.setAttribute('data-hovered', '');
  const tinted = [
    ...container.querySelectorAll(selector.replaceAll(':hover', '[data-hovered]')),
  ].map((row) => row.id);
  unmount();
  document.querySelectorAll('[data-hovered]').forEach((one) => {
    one.removeAttribute('data-hovered');
  });
  return tinted;
}

describe('the hover tint of a table row', () => {
  it.each([
    ['a row, over its own content', 'outer-text', ['outer-row']],
    ['a row with no table in it', 'outer-sibling', ['outer-sibling']],
    ['no header row', 'outer-head', []],
    ['a nested row alone', 'inner-cell', ['inner-row']],
    ['the row around a nested header row, once', 'inner-head', ['outer-row']],
    ['nothing over a nested row that keeps its own ground', 'inner-diff', []],
    ['the row around a table outside the system, once', 'plain-row', ['outer-row']],
  ])('tints %s', (_what, under, tinted) => {
    expect(tintedOver(under)).toEqual(tinted);
  });
});
