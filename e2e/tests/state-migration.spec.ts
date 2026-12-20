/**
 * A state's schema narrowed over stored records, end to end against the LIVE boot skeleton:
 * the save without a program is refused and opens the migration program; a program that
 * leaves a record unfit is refused naming that record, and the History tab stays empty; a
 * program that fits every record saves, reports the rewritten records, and adds a History row.
 * The same refusal, program and History row follow through the template replace and the
 * detach of an attached template.
 *
 * Serial: every leg builds on the state the previous one left. `beforeAll` clears a prior
 * run's states and seeds each with its records. The names are this suite's own, so they
 * never collide with the other state suites on the shared backend.
 */
import { expect, type Locator, type Page, request as apiRequest, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { BASE_URL } from '../playwright.config';
import { API_KEY, gone, ok, seedCredential } from './helpers';

const STATE = 'e2e_migration';
const RECORDS = `/api/states/${STATE}/records/agent/assistant/thread`;

const TEMPLATE_STATE = 'e2e_migration_attached';
const TEMPLATE = 'e2e-migration-extra';
const TEMPLATE_RECORDS = `/api/states/${TEMPLATE_STATE}/records/agent/assistant/thread`;

/** The template document; a replace without `tag` narrows every attached state. */
function templateDocument(properties: Record<string, unknown>) {
  return {
    kind: 'state-template',
    name: TEMPLATE,
    description: 'A field set whose schema narrows.',
    schema: { type: 'object', properties },
    parameters: {},
    regimes: [],
  };
}
const TEXT = { type: 'string', title: 'Text' };
const TAG = { type: 'string', title: 'Tag' };

/** The narrowed schema: `body` is gone and `title` is required. */
const NARROWED_SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string', title: 'Title' } },
  required: ['title'],
  additionalProperties: false,
};

function programInput(page: Page) {
  return page.getByTestId('binding-jq-migration-program').getByRole('textbox').first();
}

/** Open the Declaration tab, replace the schema with the narrowed one, and save it bare. */
async function saveNarrowedSchema(page: Page): Promise<void> {
  await page.goto(`/states?state=${STATE}`);
  const detail = page.getByTestId('state-detail');
  await detail.getByLabel('Base schema JSON').fill(JSON.stringify(NARROWED_SCHEMA));
  await detail.getByRole('button', { name: 'Save', exact: true }).click();
  // The refusal opens the section it is resolved in.
  await expect(detail.getByRole('alert')).toBeVisible();
  await expect(programInput(page)).toBeVisible();
}

test.describe('', { tag: needs('kind:states', 'mutable') }, () => {
  test.describe.serial('a narrowing schema saved with a migration program', () => {
    test.beforeAll(async () => {
      const api = await apiRequest.newContext({
        baseURL: BASE_URL,
        extraHTTPHeaders: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
      });
      try {
        await gone(await api.delete(`/api/states/${STATE}`), 'remove the state');
        await ok(
          await api.put(`/api/states/${STATE}`, {
            data: {
              declaration: {
                name: STATE,
                description: 'Notes whose schema narrows.',
                schema: {
                  type: 'object',
                  properties: {
                    title: { type: 'string', title: 'Title' },
                    body: { type: 'string', title: 'Body' },
                  },
                },
                subject_kinds: ['thread'],
                default_subject_kind: 'thread',
              },
            },
          }),
          'declare the state',
        );
        await ok(
          await api.put(`${RECORDS}/e2e-m-1`, { data: { title: 'First', body: 'Kept short.' } }),
          'write the titled record',
        );
        await ok(
          await api.put(`${RECORDS}/e2e-m-2`, { data: { body: 'No title yet.' } }),
          'write the untitled record',
        );
      } finally {
        await api.dispose();
      }
    });

    test('a program that leaves a record unfit changes nothing', async ({ page }) => {
      await seedCredential(page);
      await saveNarrowedSchema(page);

      // Dropping `body` alone leaves the second record without its required `title`.
      await programInput(page).fill('del(.body)');
      const detail = page.getByTestId('state-detail');
      await detail.getByRole('button', { name: 'Save', exact: true }).click();

      const refusal = detail.getByRole('alert');
      await expect(refusal).toContainText(
        'Migration failed on subject thread e2e-m-2 · agent assistant:',
      );
      await expect(refusal).toContainText('Nothing was changed.');
      await expect(programInput(page)).toHaveValue('del(.body)');

      await detail.getByRole('tab', { name: 'History' }).click();
      await expect(detail.getByText('No migrations', { exact: true })).toBeVisible();
    });

    test('a program every record fits saves and adds a History row', async ({ page }) => {
      await seedCredential(page);
      await saveNarrowedSchema(page);

      await programInput(page).fill('{title: (.title // "untitled")}');
      const detail = page.getByTestId('state-detail');
      await detail.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(
        detail.getByText(/^Saved\. 2 records rewritten to version \d+\.$/),
      ).toBeVisible();
      await expect(detail.getByRole('alert')).toHaveCount(0);

      await detail.getByRole('tab', { name: 'History' }).click();
      const row = detail.getByRole('row', { name: /\d+ to \d+/ });
      await expect(row).toHaveCount(1);
      await expect(row.getByRole('cell').nth(1)).toHaveText('2');
      await expect(detail.getByTestId('migration-history-program')).toContainText('untitled');

      // The untitled record was rewritten to the new shape.
      const record = await page.request.get(`${RECORDS}/e2e-m-2`, {
        headers: { 'x-api-key': API_KEY },
      });
      expect(await record.text()).toContain('"untitled"');
    });
  });

  test.describe.serial('a narrowing template change over an attached state with records', () => {
    test.beforeAll(async () => {
      const api = await apiRequest.newContext({
        baseURL: BASE_URL,
        extraHTTPHeaders: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
      });
      try {
        // The state goes first, its attachment with it: an attached template refuses its delete.
        await gone(await api.delete(`/api/states/${TEMPLATE_STATE}`), 'remove the state');
        await gone(await api.delete(`/api/state-templates/${TEMPLATE}`), 'remove the template');
        await ok(
          await api.put(`/api/state-templates/${TEMPLATE}`, {
            data: { document: templateDocument({ text: TEXT, tag: TAG }) },
          }),
          'install the template',
        );
        await ok(
          await api.put(`/api/states/${TEMPLATE_STATE}`, {
            data: {
              declaration: {
                name: TEMPLATE_STATE,
                description: 'Notes with an attached template.',
                schema: {
                  type: 'object',
                  properties: { title: { type: 'string', title: 'Title' } },
                },
                subject_kinds: ['thread'],
                default_subject_kind: 'thread',
              },
            },
          }),
          'declare the state',
        );
        await ok(
          await api.put(`/api/states/${TEMPLATE_STATE}/attachments/${TEMPLATE}`, {
            data: { path: ['extra'], parameters: {}, declarations: {} },
          }),
          'attach the template',
        );
        await ok(
          await api.put(`${TEMPLATE_RECORDS}/e2e-t-1`, {
            data: { title: 'First', extra: { text: 'Kept.', tag: 'dropped' } },
          }),
          'write the record',
        );
      } finally {
        await api.dispose();
      }
    });

    async function openTemplates(page: Page) {
      await seedCredential(page);
      await page.goto(`/states?state=${TEMPLATE_STATE}&tab=templates`);
      const detail = page.getByTestId('state-detail');
      await expect(detail.getByRole('button', { name: 'Detach' })).toBeVisible();
      return detail;
    }

    /** The refusal opened the program in the dialog and moved focus to it. */
    async function expectRefused(dialog: Locator): Promise<void> {
      await expect(dialog.getByRole('alert')).toContainText(TEMPLATE_STATE);
      await expect(dialog.getByText('Migration program · none')).toBeFocused();
      // The injected jq editor draws its help text in the dialog's own typeface.
      const typeface = (target: Locator) =>
        target.evaluate((node) => getComputedStyle(node).fontFamily);
      const help = dialog.getByText('A jq program that rewrites');
      expect(await typeface(help)).toBe(await typeface(dialog.getByRole('heading')));
    }

    /** The newest History row names the template and the path the change reached. */
    async function expectHistoryRow(detail: Locator, program: string): Promise<void> {
      await detail.getByRole('tab', { name: 'History' }).click();
      const row = detail.getByRole('row', { name: /\d+ to \d+/ }).first();
      await expect(row).toContainText(TEMPLATE);
      await expect(row).toContainText('extra');
      await expect(detail.getByTestId('migration-history-program')).toContainText(program);
    }

    async function readRecord(page: Page): Promise<string> {
      const record = await page.request.get(`${TEMPLATE_RECORDS}/e2e-t-1`, {
        headers: { 'x-api-key': API_KEY },
      });
      return record.text();
    }

    test('a template replace runs its program over the template subtree', async ({ page }) => {
      const detail = await openTemplates(page);
      await page.getByTestId('template-upload-input').setInputFiles({
        name: `${TEMPLATE}.json`,
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(templateDocument({ text: TEXT }))),
      });
      const dialog = page.getByRole('dialog');
      const replace = dialog.getByRole('button', { name: 'Replace template' });
      await replace.click();
      await expectRefused(dialog);

      await programInput(page).fill('del(.tag)');
      await replace.click();
      await expect(
        page.getByText(/^Template saved as version \d+\. 1 record rewritten\.$/),
      ).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expectHistoryRow(detail, 'del(.tag)');
      const record = await readRecord(page);
      expect(record).toContain('"Kept."');
      expect(record).not.toContain('"dropped"');
    });

    test('a detach runs its program over the whole document', async ({ page }) => {
      const detail = await openTemplates(page);
      await detail.getByRole('button', { name: 'Detach' }).click();
      const dialog = page.getByRole('dialog');
      const detach = dialog.getByRole('button', { name: 'Detach' });
      await detach.click();
      await expectRefused(dialog);

      await programInput(page).fill('del(.extra)');
      await detach.click();
      await expect(detail.getByText(/^Saved\. 1 record rewritten to version \d+\.$/)).toBeVisible();
      await expect(dialog).toHaveCount(0);
      await expectHistoryRow(detail, 'del(.extra)');
      const record = await readRecord(page);
      expect(record).toContain('"First"');
      expect(record).not.toContain('"Kept."');
    });
  });
});
