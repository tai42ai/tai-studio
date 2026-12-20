/**
 * Notifications page, against the LIVE boot skeleton with the feed (`GET /api/notifications`)
 * fulfilled via `page.route`, so the page's read is the caller's answer as the server would
 * shape it: a record about a registered thing, one about a run and one about nothing, then
 * an empty answer. The boot credential is an administrator's, so the empty page reads the
 * administrator's line.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';

const FEED_PATH = '/api/notifications';

const RECORD = {
  message: 'Your nightly export finished',
  recipient: null,
  audience: null,
  media: null,
  template: null,
  options: null,
  created_at: '2026-08-01T00:00:00.000Z',
};

const FEED = {
  notifications: [
    { ...RECORD, id: 'n-thing', about: { kind: 'preset', name: 'nightly-digest' } },
    { ...RECORD, id: 'n-run', audience: 'bob', about: { run: 'Zq3vK8mP2xL9wT4nR7bY1c' } },
    { ...RECORD, id: 'n-none', about: null },
  ],
};

async function serveFeed(page: Page, feed: unknown): Promise<void> {
  await page.route(
    (url) => url.pathname === FEED_PATH,
    async (route) => {
      await route.fulfill({ json: { data: feed } });
    },
  );
}

test.describe('', { tag: needs() }, () => {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the notifications page (${scheme})`, () => {
      test.use({ colorScheme: scheme });

      test('shows each record with what it is about in its meta row', async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await seedCredential(page);
        await serveFeed(page, FEED);
        await page.goto('/notifications');

        const cards = page.getByTestId('notifications-list').getByTestId('notification-card');
        await expect(cards).toHaveCount(3);
        const meta = (id: string) =>
          page.locator(`[data-notification-id="${id}"]`).getByTestId('notification-meta');
        await expect(meta('n-thing')).toContainText('About: preset nightly-digest');
        await expect(meta('n-run')).toContainText('Audience: bob');
        await expect(meta('n-run')).toContainText('About: run Zq3vK8mP2xL9wT4nR7bY1c');
        await expect(meta('n-none')).not.toContainText('About:');

        const results = await new AxeBuilder({ page })
          .include('[data-testid="notifications-list"]')
          .analyze();
        expect(results.violations).toEqual([]);
      });

      test("an administrator's empty page reads the one text with the deployment's records", async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await seedCredential(page);
        await serveFeed(page, { notifications: [] });
        await page.goto('/notifications');

        await expect(page.getByText('No notifications')).toBeVisible();
        await expect(
          page.getByText(
            "Notifications addressed to you, sent by your things or about them, and the deployment's appear here.",
          ),
        ).toBeVisible();
      });
    });
  }
});
