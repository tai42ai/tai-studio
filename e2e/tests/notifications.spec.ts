/**
 * Notifications page, against the LIVE boot skeleton with the feed (`GET /api/notifications`)
 * fulfilled via `page.route`, so the page's read is the caller's answer as the server would
 * shape it: a record about a registered thing, one about a run, one about nothing and two that
 * carry the richer parts, then an empty answer. The boot credential is an administrator's, so the empty page reads the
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
    {
      ...RECORD,
      id: 'n-options',
      header: {
        kind: 'image',
        url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
        caption: 'Banner',
      },
      location: { latitude: 48.8584, longitude: 2.2945, name: 'Tower', address: '5 Example Ave' },
      options: [
        { kind: 'reply', text: 'Acknowledge' },
        { kind: 'link', label: 'Open report', url: 'https://example.com/report' },
      ],
      footer: 'Sent by the nightly job',
    },
    {
      ...RECORD,
      id: 'n-sections',
      media: [
        {
          kind: 'document',
          url: `/api/interactions/media/${'A'.repeat(43)}`,
          filename: 'report.pdf',
        },
      ],
      sections: [
        { title: 'Today', rows: [{ kind: 'reply', text: 'Noon', description: 'Half an hour' }] },
      ],
    },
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
        await expect(cards).toHaveCount(5);
        const meta = (id: string) =>
          page.locator(`[data-notification-id="${id}"]`).getByTestId('notification-meta');
        await expect(meta('n-thing')).toContainText('About: preset nightly-digest');
        await expect(meta('n-run')).toContainText('Audience: bob');
        await expect(meta('n-run')).toContainText('About: run Zq3vK8mP2xL9wT4nR7bY1c');
        await expect(meta('n-none')).not.toContainText('About:');

        const rich = page.locator('[data-notification-id="n-options"]');
        await expect(rich.getByRole('img', { name: 'Banner' })).toBeVisible();
        await expect(rich.getByTestId('notification-location')).toContainText('48.8584, 2.2945');
        await expect(rich.getByRole('link', { name: 'Open report' })).toHaveAttribute(
          'href',
          'https://example.com/report',
        );
        await expect(rich.getByText('Sent by the nightly job')).toBeVisible();
        const sectioned = page.locator('[data-notification-id="n-sections"]');
        await expect(sectioned.getByRole('link', { name: 'report.pdf' })).toBeVisible();
        await expect(sectioned.getByRole('list', { name: 'Today' })).toContainText('Half an hour');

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
