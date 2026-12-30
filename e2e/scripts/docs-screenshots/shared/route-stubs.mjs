/** Forced answers of the API doors, laid over the live backend through route overrides. */

/** One paged read-door envelope shaped as the doors return it. */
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

/** What the live skeleton answers a `GET` on `pathname`, asked as the caller of `route`'s request.
 * A refused read fails the capture loudly. */
export async function liveData(route, pathname) {
  const response = await route.fetch({ url: new URL(pathname, route.request().url()).href });
  if (!response.ok()) {
    throw new Error(`GET ${pathname} answered ${String(response.status())}`);
  }
  const { data } = await response.json();
  return data;
}

/** Answer every `GET` on `pathname` with what `dataOf` makes of its route, in the skeleton's
 * `{ data }` envelope; other methods fall through to the live skeleton. */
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

/** Answer every `GET` on `pathname` with `data`, as {@link answerGet} does. */
export async function stubGet(page, pathname, data) {
  await answerGet(page, pathname, () => data);
}

/** Leave every `POST` on `pathname` unanswered until the page closes, so the write it
 * carries stays in flight for the capture; other methods fall through to the live skeleton. */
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
