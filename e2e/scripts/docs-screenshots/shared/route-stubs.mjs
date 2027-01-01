/** Forced answers of the API doors, laid over the live backend through route overrides. */
/** @import { Page, Route } from '@playwright/test' */

/**
 * One paged read-door envelope shaped as the doors return it.
 *
 * @param {unknown[]} items
 * @param {object} [extra]
 */
export function pageOf(items, extra = {}) {
  return {
    items,
    total: items.length,
    examined: items.length,
    page_size: 100,
    next_cursor: null,
    truncated: false,
    ...extra,
  };
}

/**
 * What the live skeleton answers a `GET` on `pathname`, asked as the caller of `route`'s request.
 * A refused read fails the capture loudly.
 *
 * @param {Route} route
 * @param {string} pathname
 */
export async function liveData(route, pathname) {
  const response = await route.fetch({ url: new URL(pathname, route.request().url()).href });
  if (!response.ok()) {
    throw new Error(`GET ${pathname} answered ${String(response.status())}`);
  }
  const { data } = await response.json();
  return data;
}

/**
 * Answer every `GET` on `pathname` with what `dataOf` makes of its route, in the skeleton's
 * `{ data }` envelope; other methods fall through to the live skeleton.
 *
 * @param {Page} page
 * @param {string} pathname
 * @param {(route: Route) => unknown} dataOf
 */
export async function answerGet(page, pathname, dataOf) {
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data: await dataOf(route) } });
    },
  );
}

/**
 * Answer every `GET` on `pathname` with `data`, as {@link answerGet} does.
 *
 * @param {Page} page
 * @param {string} pathname
 * @param {unknown} data
 */
export async function stubGet(page, pathname, data) {
  await answerGet(page, pathname, () => data);
}

/**
 * Leave every `POST` on `pathname` unanswered until the page closes, so the write it
 * carries stays in flight for the capture; other methods fall through to the live skeleton.
 *
 * @param {Page} page
 * @param {string} pathname
 */
export async function holdPostForPageLife(page, pathname) {
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      await new Promise((resolve) => page.once('close', resolve));
    },
  );
}
