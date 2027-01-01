/** The running Studio the capture drives, the keys it signs in with, and the bounds of a shot. */
/** @import { Page } from '@playwright/test' */

/** The origin of the running Studio. */
export const STUDIO_URL = process.env.STUDIO_URL ?? 'http://127.0.0.1:8765';

/** The fixed viewport a shot takes, unless its frame grows it or names one element. */
export const VIEWPORT = { width: 1440, height: 900 };

/** How long a frame waits for its content, in milliseconds. */
export const WAIT_TIMEOUT = 15000;

/** The ceiling on a capture's dimensions. */
export const CANVAS_MAX_DIMENSION = 4096;

/**
 * Fit the viewport to the page's whole content: measured under a viewport too tall for anything
 * to scroll, since a page may take its height from the viewport's.
 *
 * @param {Page} page
 */
export async function fitPage(page) {
  await page.setViewportSize({ width: VIEWPORT.width, height: CANVAS_MAX_DIMENSION });
  const height = await page
    .locator('#main-content > .tai-page')
    .evaluate((el) => Math.ceil(el.getBoundingClientRect().height));
  await page.setViewportSize({
    width: VIEWPORT.width,
    height: Math.max(VIEWPORT.height, height),
  });
}

/** The full-admin key. Access control is ON in the boot, so the shell must present a real
 * key: the api-client sends it on every request. The literal is for a standalone run against
 * a skeleton whose owner key is that literal. */
export const DEMO_KEY = process.env.STUDIO_API_KEY ?? 'sk-docs-demo-full-privilege-key';

/** The seeded scoped credential: a key owned by a member, whose projection covers only some
 * doors. It is minted at runtime, so there is no static fallback. */
export const OWNED_KEY = process.env.STUDIO_OWNED_KEY;

/**
 * Delete the record at the `door` path through the real door.
 *
 * @param {Page} page
 * @param {string} door
 */
export async function deleteRecord(page, door) {
  const deleted = await page.request.delete(`${STUDIO_URL}${door}`, {
    headers: { 'x-api-key': DEMO_KEY },
  });
  if (!deleted.ok()) throw new Error(`deleting ${door} failed (${deleted.status()})`);
}
