/** Acts on the forms and dialogs of more than one screen. */
/** @import { Locator, Page } from '@playwright/test' */
import { VIEWPORT } from './capture-target.mjs';

/**
 * Take the FIRST listed execution key inside `scope`.
 *
 * @param {Page} page
 * @param {Locator} scope
 */
export async function pickFirstExecutionKey(page, scope) {
  await scope.getByRole('combobox', { name: 'Runs as' }).click();
  await page.getByRole('option').first().click();
}

/**
 * Bring the dialog content from `first`'s top to `last`'s bottom whole inside the dialog's
 * scrolling body, below its header: the viewport grows by what the content lacks, then
 * `first` is scrolled to the body's top. An element shot of content taller than the body
 * would take in the header drawn over it. A dialog that fits the viewport has no scrolling
 * body, and its content is whole as it stands.
 *
 * @param {Page} page
 * @param {Locator} first
 * @param {Locator} last
 */
export async function fitInDialogBody(page, first, last) {
  const top = await first.evaluate((el) => el.getBoundingClientRect().top);
  const bottom = await last.evaluate((el) => el.getBoundingClientRect().bottom);
  const scroller = await first.evaluate((el) => {
    let node = el.parentElement;
    while (node && node.scrollHeight <= node.clientHeight) node = node.parentElement;
    return node && node.getBoundingClientRect().height;
  });
  if (scroller === null) return;
  const grow = Math.max(0, Math.ceil(bottom - top - scroller) + 48);
  if (grow > 0) {
    await page.setViewportSize({ width: VIEWPORT.width, height: VIEWPORT.height + grow });
    await page.waitForTimeout(200);
  }
  await first.evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
}

/**
 * Pick `option` in the combobox named `name` of the form or dialog `dialog`.
 *
 * @param {Page} page
 * @param {Locator} dialog
 * @param {string} name
 * @param {string | RegExp} option
 */
export async function pickRouteOption(page, dialog, name, option) {
  await dialog.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}
