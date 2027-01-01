/**
 * The Publishing screen, against the LIVE boot skeleton with the session, the publishing facts
 * and the publications family served through `page.route`: the boot has no publish domain.
 *
 * Legs: each tab at its own address; a publication at its own address, and the way back; a
 * publish of uploaded files; a publish that does not go live, then its go live; a chat made; a
 * version's preview and its go live on the publication's page; both tabs while publishing is off.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { seedCredential } from './helpers';
import {
  chatRecord,
  openNewPublicationDialog,
  openPublishDialog,
  previewAddress,
  publicationEntry,
  publicationRecord,
  publicationVersion,
  PUBLISHER,
  stubPublication,
  stubPublications,
  stubPublishing,
  stubPublishingOff,
  TARGET_HELP,
} from './publishing-stubs';
import { actingAsSession, bodyOf, nextRequest, serveWrite, stubSession } from './session-stubs';

const NAME_HELP =
  'Lower-case letters, digits and hyphens, at most 53. The address becomes <name>.example.com.';
const OFF_TEXT =
  'publishing needs a domain name: 127.0.0.1 is an address; set TAI_PUBLICATIONS_DOMAIN';

const is = (path: string) => (pathname: string) => pathname === path;

async function signIn(page: Page): Promise<void> {
  await seedCredential(page);
  await stubSession(page, actingAsSession(PUBLISHER));
}

/** The table's row of the publication `name`. */
function publicationRow(page: Page, name: string): Locator {
  return page
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: `Open publication ${name}`, exact: true }) });
}

/** The versions table's row of `version`. */
function versionRow(page: Page, version: number): Locator {
  return page
    .getByRole('row')
    .filter({ has: page.getByText(`v${String(version)}`, { exact: true }) });
}

function title(page: Page, name: string): Locator {
  return page.getByRole('heading', { level: 1, name, exact: true });
}

test.describe('', { tag: needs() }, () => {
  test('each tab stands at its own address', async ({ page }) => {
    await signIn(page);
    await stubPublishing(page, [publicationEntry('notes')]);

    await page.goto('/publishing');
    await expect(title(page, 'Publishing')).toBeVisible();
    await expect(
      page.getByText('Every publication stands at <name>.example.com.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Published', selected: true })).toBeVisible();
    const row = publicationRow(page, 'notes');
    for (const cell of ['Files', 'https://notes.example.com', 'v2', 'Serving', 'You', 'Private']) {
      await expect(row.getByRole('cell', { name: cell, exact: true })).toBeVisible();
    }

    await page.getByRole('tab', { name: 'Domain' }).click();
    await expect(page).toHaveURL(/\/publishing\?tab=domain$/);
    await expect(page.getByText('example.com, set by TAI_PUBLICATIONS_DOMAIN.')).toBeVisible();

    await page.reload();
    await expect(page.getByRole('tab', { name: 'Domain', selected: true })).toBeVisible();
    for (const card of ['Publish domain', 'What the front door needs', 'Kinds']) {
      await expect(page.getByRole('heading', { name: card, exact: true })).toBeVisible();
    }
    await page.getByRole('tab', { name: 'Published' }).click();
    await expect(page).toHaveURL(/\/publishing$/);
    await expect(row).toBeVisible();
  });

  test('a publication stands at its own address and leads back to the list', async ({ page }) => {
    await signIn(page);
    await stubPublishing(page, [publicationEntry('notes')]);
    await stubPublication(page, 'notes', publicationRecord('notes'), [
      publicationVersion('notes', 2, { is_live: true }),
    ]);

    await page.goto('/publishing');
    await page.getByRole('link', { name: 'Open publication notes' }).click();
    await expect(page).toHaveURL(/\/publishing\?publication=notes$/);
    await expect(title(page, 'notes')).toBeVisible();

    await page.reload();
    await expect(title(page, 'notes')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Address' })).toContainText(
      'https://notes.example.com',
    );
    await page.getByRole('link', { name: 'Back to publishing' }).click();
    await expect(page).toHaveURL(/\/publishing$/);
    await expect(publicationRow(page, 'notes')).toBeVisible();
  });

  test('uploaded files are published under a new name', async ({ page }) => {
    const versions = '/api/publications/handbook/versions';
    await signIn(page);
    await stubPublishing(page, []);
    await serveWrite(page, 'POST', is(versions), {
      data: {
        ...publicationVersion('handbook', 1, { is_live: true }),
        address: 'https://handbook.example.com',
      },
    });

    await page.goto('/publishing');
    await expect(page.getByText('No publications yet.')).toBeVisible();
    const dialog = await openPublishDialog(page);
    const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
    await expect(name).toHaveAccessibleDescription(NAME_HELP);
    await name.fill('handbook');
    await expect(dialog.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();

    const opened = page.waitForEvent('filechooser');
    await dialog.getByRole('button', { name: 'Choose files' }).click();
    await (
      await opened
    ).setFiles([
      { name: 'index.html', mimeType: 'text/html', buffer: Buffer.from('<p>Hi</p>') },
      { name: 'site.css', mimeType: 'text/css', buffer: Buffer.from('p{}') },
    ]);
    await expect(dialog.getByText('2 files, 12 B')).toBeVisible();
    await expect(dialog.getByRole('listitem')).toHaveText(['index.html', 'site.css']);

    await stubPublications(page, [publicationEntry('handbook', { live_version: 1 })]);
    const sent = nextRequest(page, 'POST', is(versions));
    await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
    await sent;
    await expect(
      dialog.getByText('Published v1 at https://handbook.example.com', { exact: true }),
    ).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Open', exact: true })).toHaveAttribute(
      'href',
      'https://handbook.example.com/',
    );
    await expect(dialog.getByRole('link', { name: 'Preview' })).toHaveAttribute(
      'href',
      `${previewAddress('handbook', 1)}/`,
    );

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(publicationRow(page, 'handbook')).toBeVisible();
  });

  test('a version published without going live is made live from the outcome', async ({ page }) => {
    const versions = '/api/publications/notes/versions';
    const live = '/api/publications/notes/live';
    const published = publicationVersion('notes', 3);
    await signIn(page);
    await stubPublishing(page, [publicationEntry('notes')]);
    await stubPublication(page, 'notes', publicationRecord('notes'), [
      publicationVersion('notes', 2, { is_live: true }),
      published,
    ]);
    await serveWrite(page, 'POST', is(versions), {
      data: { ...published, address: 'https://notes.example.com' },
    });
    await serveWrite(page, 'POST', is(live), { data: publicationRecord('notes') });

    await page.goto('/publishing');
    const dialog = await openPublishDialog(page);
    await dialog.getByRole('combobox', { name: 'Publication', exact: true }).click();
    await page.getByRole('option', { name: 'notes', exact: true }).click();
    await dialog.getByRole('radio', { name: 'Stored file or folder' }).click();
    await dialog.getByRole('textbox', { name: 'Stored file or folder' }).fill('site');
    const notLive = dialog.getByRole('checkbox', { name: 'Publish without going live' });
    await expect(notLive).toHaveAccessibleDescription(
      'Visitors keep the current version. You get a preview link; make it live when it is right.',
    );
    await notLive.click();
    const sent = nextRequest(page, 'POST', is(versions));
    await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
    expect(bodyOf(await sent)).toEqual({ stored: 'site', live: false });
    await expect(dialog.getByText('Published v3, not live', { exact: true })).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Preview' })).toHaveAttribute(
      'href',
      `${previewAddress('notes', 3)}/`,
    );

    await dialog.getByRole('button', { name: 'Go live' }).click();
    const confirm = page.getByRole('dialog', { name: 'Make v3 live?' });
    const wentLive = nextRequest(page, 'POST', is(live));
    await confirm.getByRole('button', { name: 'Go live' }).click();
    expect(bodyOf(await wentLive)).toEqual({ version: 3 });
    await expect(confirm).toHaveCount(0);
    await expect(
      dialog.getByText('Published v3 at https://notes.example.com', { exact: true }),
    ).toBeVisible();

    await dialog.getByRole('link', { name: 'Publication page' }).click();
    await expect(page).toHaveURL(/\/publishing\?publication=notes$/);
    await expect(title(page, 'notes')).toBeVisible();
  });

  test('a chat is made over a web route and opens on its page', async ({ page }) => {
    const chat = chatRecord('chat-line', 'line-1');
    await signIn(page);
    await stubPublishing(page, []);
    await stubPublication(page, 'chat-line', chat, []);
    await serveWrite(page, 'POST', is('/api/publications'), { data: chat });

    await page.goto('/publishing');
    const dialog = await openNewPublicationDialog(page, 'Chat');
    await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('chat-line');
    const target = dialog.getByRole('textbox', { name: 'Target' });
    await expect(target).toHaveAccessibleDescription(TARGET_HELP);
    await target.fill('line-1');
    const sent = nextRequest(page, 'POST', is('/api/publications'));
    await dialog.getByRole('button', { name: 'Create' }).click();
    expect(bodyOf(await sent)).toEqual({ name: 'chat-line', kind: 'chat', target: 'line-1' });

    await expect(page).toHaveURL(/\/publishing\?publication=chat-line$/);
    await expect(title(page, 'chat-line')).toBeVisible();
    await expect(page.getByText('Chat', { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Target' })).toHaveValue('line-1');
    await expect(page.getByRole('heading', { name: 'Versions', exact: true })).toHaveCount(0);
  });

  test("a version's preview opens, and it is made live from the versions", async ({ page }) => {
    const live = '/api/publications/notes/live';
    await signIn(page);
    await stubPublishing(page, [publicationEntry('notes')]);
    await stubPublication(page, 'notes', publicationRecord('notes'), [
      publicationVersion('notes', 1),
      publicationVersion('notes', 2, { is_live: true }),
    ]);
    const rolledBack = publicationRecord('notes', {
      live: { version: 1, body: publicationVersion('notes', 1).body },
    });
    await serveWrite(page, 'POST', is(live), { data: rolledBack });

    await page.goto('/publishing?publication=notes');
    const first = versionRow(page, 1);
    const preview = first.getByRole('link', { name: 'Preview' });
    await expect(preview).toHaveAttribute('href', `${previewAddress('notes', 1)}/`);
    await expect(preview).toHaveAttribute('target', '_blank');
    await expect(versionRow(page, 2).getByText('Live', { exact: true })).toBeVisible();
    await expect(versionRow(page, 2).getByRole('button', { name: 'Go live…' })).toHaveCount(0);

    await first.getByRole('button', { name: 'Go live…' }).click();
    const confirm = page.getByRole('dialog', { name: 'Make v1 live?' });
    await expect(
      confirm.getByText(
        'Visitors get v1 from the next request; your tools, key and domain stay as they are.',
      ),
    ).toBeVisible();
    await stubPublication(page, 'notes', rolledBack, [
      publicationVersion('notes', 1, { is_live: true }),
      publicationVersion('notes', 2),
    ]);
    const sent = nextRequest(page, 'POST', is(live));
    await confirm.getByRole('button', { name: 'Go live' }).click();

    expect(bodyOf(await sent)).toEqual({ version: 1 });
    await expect(confirm).toHaveCount(0);
    await expect(first.getByText('Live', { exact: true })).toBeVisible();
    await expect(versionRow(page, 2).getByRole('button', { name: 'Go live…' })).toBeVisible();
  });

  test('both tabs show the server’s own text while publishing is off', async ({ page }) => {
    await signIn(page);
    await stubPublishingOff(page, OFF_TEXT);

    await page.goto('/publishing');
    await expect(title(page, 'Publishing')).toBeVisible();
    await expect(page.getByText('Publishing is not configured')).toBeVisible();
    await expect(page.getByText(OFF_TEXT, { exact: true })).toBeVisible();
    await expect(page.getByText(/Every publication stands at/)).toHaveCount(0);
    for (const name of ['Publish…', 'New publication…', 'Retry']) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    }

    await page.getByRole('tab', { name: 'Domain' }).click();
    await expect(page.getByText('Publishing is not configured')).toBeVisible();
    await expect(page.getByText(OFF_TEXT, { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Publish domain' })).toBeVisible();
    for (const card of ['What the front door needs', 'Kinds']) {
      await expect(page.getByRole('heading', { name: card, exact: true })).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  });
});
