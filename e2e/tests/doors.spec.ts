/**
 * The nav's Doors group and the Doors page, against the LIVE boot skeleton and its door
 * registry (`GET /api/doors`): the group lists the Doors page, then every page a door
 * names that no other group lists, once, in the registry's order; a token the Studio has
 * no page for shows as itself, disabled, with " (no page)". The Doors page lists the
 * registry as its read-only table. A failed registry read is served through `page.route`.
 *
 * Legs: the group's pages against the live registry; the Doors page's table and its
 * links; a failed read shows the group's line and the page's error, each with Retry.
 */
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { API_KEY, seedCredential } from './helpers';
import { stubRead } from './session-stubs';

interface Door {
  readonly name: string;
  readonly studio_page: string | null;
}

/** The live registry, read with the e2e session's key. */
async function liveDoors(page: Page): Promise<readonly Door[]> {
  const response = await page.request.get('/api/doors', { headers: { 'x-api-key': API_KEY } });
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as { data: { doors: Door[] } };
  return body.data.doors;
}

/** The nav's Doors group list. */
function doorsGroup(page: Page) {
  return page.getByRole('navigation', { name: 'Primary' }).getByRole('list', { name: 'Doors' });
}

test.describe('', { tag: needs() }, () => {
  test("the Doors group lists the Doors page, then the registry's pages no other group lists", async ({
    page,
  }) => {
    await seedCredential(page);
    await page.goto('/doors');
    const doors = await liveDoors(page);
    const group = doorsGroup(page);

    await expect(group.getByRole('link', { name: 'Doors', exact: true })).toBeVisible();
    // The core's doors place these pages, each once, in the registry's order.
    for (const label of [
      'Conversations',
      'Publishing',
      'Scheduling',
      'Hooks',
      'Served endpoints',
    ]) {
      await expect(group.getByRole('link', { name: label, exact: true })).toHaveCount(1);
    }
    const links = await group.locator('a.tai-nav-link').allTextContents();
    expect(links.slice(0, 6)).toEqual([
      'Doors',
      'Conversations',
      'Publishing',
      'Scheduling',
      'Hooks',
      'Served endpoints',
    ]);
    // A page the Capabilities and Activity groups list is never repeated here.
    await expect(group.getByRole('link', { name: 'Tools', exact: true })).toHaveCount(0);
    await expect(group.getByRole('link', { name: 'States', exact: true })).toHaveCount(0);
    // A door names the Agents page, which the Capabilities group lists: a page never repeated
    // here, and never shown as one the Studio does not hold.
    expect(doors.map((door) => door.studio_page)).toContain('agents');
    const capabilities = page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('list', { name: 'Capabilities' });
    await expect(capabilities.getByRole('link', { name: 'Agents', exact: true })).toBeVisible();
    await expect(group.getByText(/agents/i)).toHaveCount(0);
    await expect(group.getByText('(no page)')).toHaveCount(0);
  });

  test('the Doors page lists every registered door with its Studio page linked', async ({
    page,
  }) => {
    await seedCredential(page);
    await page.goto('/doors');
    const doors = await liveDoors(page);

    await expect(page.getByRole('heading', { level: 1, name: 'Doors' })).toBeVisible();
    await expect(
      page.getByText(
        'Every place a request — or a start no request makes — enters the platform. The identity column says who an act through that door runs as.',
        { exact: true },
      ),
    ).toBeVisible();
    const rows = page.getByRole('table').getByRole('row');
    await expect(rows).toHaveCount(doors.length + 1);
    const hooks = page
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'hook', exact: true }) });
    await expect(hooks.getByRole('link', { name: 'Hooks', exact: true })).toBeVisible();
    await hooks.getByRole('link', { name: 'Hooks', exact: true }).click();
    await expect(page).toHaveURL(/\/hooks$/);
  });

  test('a failed registry read shows the group line and the page error, each with Retry', async ({
    page,
  }) => {
    await seedCredential(page);
    await stubRead(page, '/api/doors', { status: 503, error: 'the registry is unavailable' });
    await page.goto('/doors');

    const group = doorsGroup(page);
    await expect(group.getByText('Doors could not be loaded.', { exact: true })).toBeVisible();
    await expect(group.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(page.getByRole('main').getByText('the registry is unavailable')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});
