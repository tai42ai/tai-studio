/**
 * The consent page against the LIVE boot skeleton: the sign-in and the way back to the page
 * are the server's own. The stack runs no login plugin, so the page's three calls and the
 * app's own address are answered here.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { API_KEY, horizontalOverflow, seedCredential } from './helpers';

const REQUEST_ID = 'e2e-request';
const REQUEST_PATH = `/api/login/oauth/request/${REQUEST_ID}`;
const PAGE = `/authorize?request=${REQUEST_ID}`;
const APP_ORIGIN = 'https://app.example';

const redirectTo = (answer: string): string => `${APP_ORIGIN}/callback?${answer}`;

/** Serve the sign-in request, its two decisions and the app's address. */
async function serveRequest(page: Page): Promise<void> {
  const served: Record<string, unknown> = {
    [`GET ${REQUEST_PATH}`]: {
      client_name: 'Acme Editor',
      redirect_host: 'app.example',
      resource: 'https://studio.example/mcp',
    },
    [`POST ${REQUEST_PATH}/approve`]: { redirect_to: redirectTo('code=c-1') },
    [`POST ${REQUEST_PATH}/deny`]: { redirect_to: redirectTo('error=access_denied') },
  };
  await page.route(
    (url) => url.pathname.startsWith(REQUEST_PATH),
    async (route) => {
      const request = route.request();
      const data = served[`${request.method()} ${new URL(request.url()).pathname}`];
      if (data === undefined) throw new Error(`no answer for ${request.method()} ${request.url()}`);
      await route.fulfill({ json: { data } });
    },
  );
  await page.route(
    (url) => url.origin === APP_ORIGIN,
    (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Back in the app</h1>' }),
  );
}

/** Wait until the page asks, its fonts drawn. */
async function waitForQuestion(page: Page): Promise<void> {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Authorize Acme Editor' }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

// Signs in through the login screen's API-key form, which a stack with an accounts
// provider replaces with its own sign-in.
test.describe('', { tag: needs('kind:identity', 'setting:key-login') }, () => {
  test('a signed-out person signs in, comes back and authorizes the app', async ({ page }) => {
    await serveRequest(page);
    await page.goto(PAGE);
    await page.waitForURL((url) => url.pathname === '/login');
    expect(new URL(page.url()).searchParams.get('redirect')).toBe(PAGE);

    await page.getByLabel('API key').fill(API_KEY);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await waitForQuestion(page);
    expect(new URL(page.url()).searchParams.get('request')).toBe(REQUEST_ID);
    await expect(
      page.getByText('Acme Editor wants to connect to this deployment as you.'),
    ).toBeVisible();
    await expect(
      page.getByText(
        'It will use the endpoint /mcp. After you authorize, your browser returns to app.example.',
      ),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Authorize' }).click();
    await page.waitForURL((url) => url.href === redirectTo('code=c-1'));
    await expect(page.getByRole('heading', { name: 'Back in the app' })).toBeVisible();
  });
});

test.describe('', { tag: needs() }, () => {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the question (${scheme})`, () => {
      test.use({ viewport: { width: 320, height: 800 }, colorScheme: scheme });

      test('has no critical or serious violation and no sideways scroll at 320 px', async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await seedCredential(page);
        await serveRequest(page);
        await page.goto(PAGE);
        await waitForQuestion(page);
        const theme = await page.evaluate(() =>
          document.documentElement.getAttribute('data-theme'),
        );
        expect(theme).toBe(scheme);

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        const blocking = results.violations.filter(
          (v) => v.impact === 'critical' || v.impact === 'serious',
        );
        expect(blocking.map((v) => `${v.id} — ${v.help}`)).toEqual([]);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      });
    });
  }
});
