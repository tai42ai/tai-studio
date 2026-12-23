/**
 * The platform state store, driven end to end through the Studio against the LIVE boot
 * skeleton (the `states` router + the packaged states chain the boot recipe now serves).
 * One composed scenario, several serial legs: declare a state through the Declare dialog;
 * upload a template document and attach it (the Attach dialog's Declarations group); look up a
 * subject and CREATE its record through the schema form; EDIT it and read the `api:states`-door
 * write back off the Writes audit with the platform-stamped actor; FOLD the subject into
 * another behind its danger confirm; see a hook bind the state on the Consumers tab with its
 * Open link; confirm the 409 Replace on a duplicate template upload; and ERASE the record
 * behind its danger confirm.
 *
 * Serial: each leg builds on the state the previous one left on the shared skeleton, so a
 * failing leg skips the rest (the composed scenario's own semantics). `beforeAll` clears a
 * prior run's artifacts so a re-run against a persisted backend starts clean.
 */
import { expect, type Page, request as apiRequest } from '@playwright/test';

import { needs, test } from '../needs';
import { BASE_URL } from '../playwright.config';
import { API_KEY, EXECUTION_KEY_ID, gone, ok, seedCredential } from './helpers';

needs('kind:states', 'mutable', 'setting:hooks');

/** The state, template, subject and consumer this scenario authors. Distinct from the
 * docs-shot fixtures (`states-shots.spec.ts` seeds `notes`/`preferences`), so the two
 * suites never collide on the shared backend. */
const STATE = 'e2e_notes';
const TEMPLATE = 'reminders';
const TARGET_KIND = 'agent';
const TARGET_NAME = 'assistant';
const SUBJECT_KEY = 'e2e-t-1';
const FOLD_INTO_KEY = 'e2e-t-2';
const CONSUMER_HOOK = 'e2e-notes-updater';

/** The base schema the Declare dialog authors: one `note` string, so the record form is a
 * single simple field over the effective schema the attached template composes into. */
const BASE_SCHEMA = {
  type: 'object',
  properties: {
    note: { type: 'string', title: 'Note' },
  },
};

/** The template document uploaded through the catalog. It declares a `channel` field, so the
 * Attach dialog renders its Declarations group. */
const TEMPLATE_DOC = {
  kind: 'state-template',
  name: TEMPLATE,
  description: 'Per-subject reminder settings.',
  schema: {
    type: 'object',
    properties: { snooze_minutes: { type: 'integer', title: 'Snooze minutes' } },
  },
  parameters: {},
  declarations: {
    schema: { type: 'object', properties: { channel: { type: 'string', title: 'Channel' } } },
  },
  regimes: [],
};

/** The record-page URL for the authored subject (`<kind>:<key>` + `<target_kind>:<name>`). */
const RECORD_PATH = `/states?state=${STATE}&subject=thread:${SUBJECT_KEY}&target=${TARGET_KIND}:${TARGET_NAME}`;

/** The catalog's hidden file input behind its `Upload template` button, told apart from the
 * master list's own hidden upload input, which is also on the page in split mode. */
function catalogUploadInput(page: Page) {
  return page.getByTestId('template-upload-input');
}

/** A template document as a Playwright upload payload. */
function templateFile(doc: Record<string, unknown> = TEMPLATE_DOC) {
  return {
    name: `${TEMPLATE}.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(doc)),
  };
}

/** The principal the suite's key acts as: its owner, or itself where it has none. */
async function actingPrincipal(page: Page): Promise<string> {
  const response = await page.request.get('/api/auth/me', { headers: { 'x-api-key': API_KEY } });
  await ok(response, 'read the acting principal');
  const { data } = (await response.json()) as {
    data: { user_id: string; owner_user_id: string | null };
  };
  return data.owner_user_id ?? data.user_id;
}

test.describe.serial('the platform state store, end to end', () => {
  test.beforeAll(async () => {
    // Clear a prior run so a re-run against a persisted backend starts clean. Referential
    // integrity forces the order: unbind the consumer hook first (a bound consumer refuses
    // the state's declaration delete), then delete the state (its records and attachments
    // go with it) and the template (an attached template refuses its own delete).
    const api = await apiRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
    });
    try {
      await gone(await api.delete(`/api/hooks/${CONSUMER_HOOK}`), 'remove the consumer hook');
      await gone(await api.delete(`/api/states/${STATE}`), 'remove the state');
      await gone(
        await api.delete(`/api/state-templates/${TEMPLATE}`),
        'remove the template document',
      );
    } finally {
      await api.dispose();
    }
  });

  test('declares a state through the Declare dialog', async ({ page }) => {
    await seedCredential(page);
    await page.goto('/states');

    await page.getByRole('button', { name: 'Declare state' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Declare a state' });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel('Name').fill(STATE);
    await dialog.getByLabel('Description').fill('Per-subject notes for the e2e scenario.');
    await dialog.getByLabel('Base schema JSON').fill(JSON.stringify(BASE_SCHEMA));

    // Two subject kinds; the default auto-fills to the first (thread), which is the wanted
    // default, so the Default-kind picker needs no touch.
    const kinds = dialog.getByLabel('Subject kinds');
    await kinds.pressSequentially('thread');
    await kinds.press('Enter');
    await kinds.pressSequentially('person');
    await kinds.press('Enter');
    await expect(dialog.getByLabel('Default subject kind')).toContainText('thread');

    await dialog.getByRole('button', { name: 'Declare' }).click();

    // The dialog closes and the shell opens the new state's detail pane.
    await expect(dialog).toBeHidden();
    await page.waitForURL(new RegExp(`[?&]state=${STATE}(&|$)`));
    const detail = page.getByTestId('state-detail');
    await expect(detail.getByRole('heading', { name: STATE })).toBeVisible();
    // The declared kinds badge the header.
    await expect(detail.getByText('thread', { exact: true }).first()).toBeVisible();
    await expect(detail.getByText('person', { exact: true }).first()).toBeVisible();
  });

  test('uploads a template document and attaches it with its declarations group', async ({
    page,
  }) => {
    await seedCredential(page);
    await page.goto(`/states?state=${STATE}&tab=templates`);

    // Upload the template document into the catalog; its row then lists it.
    await catalogUploadInput(page).setInputFiles(templateFile());
    await expect(page.getByText(TEMPLATE).first()).toBeVisible();

    // Attach it: pick the template + a non-root path, and prove the Declarations group renders
    // (the template declares a `channel`), then commit. Scope past the master list's own
    // table/buttons in the split's left pane — the detail pane owns the Templates tab.
    const detail = page.getByTestId('state-detail');
    await detail.getByRole('button', { name: 'Attach template' }).first().click();
    const dialog = page.getByRole('dialog', { name: `Attach template to '${STATE}'` });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel('Template').click();
    await page.getByRole('option', { name: new RegExp(`^${TEMPLATE}\\b`) }).click();
    // Attach at the document root: the template's fragment composes a NEW subtree at its path,
    // so the picker's default (root) never shadows an existing property.
    await dialog.getByLabel('Attachment path').click();
    await page.getByRole('option', { name: '(root)', exact: true }).click();
    // The template's declaration schema renders as its own group.
    await expect(dialog.getByText('Declarations', { exact: true })).toBeVisible();
    await expect(dialog.getByLabel('Channel')).toBeVisible();

    await dialog.getByRole('button', { name: 'Attach', exact: true }).click();
    await expect(dialog).toBeHidden();

    // The attachments table (the first table in the detail pane) now carries the template at root.
    const attachments = detail.getByRole('table').first();
    await expect(attachments.getByText(TEMPLATE)).toBeVisible();
    await expect(attachments.getByText('(root)')).toBeVisible();
  });

  test('looks up a subject and creates its record through the schema form', async ({ page }) => {
    await seedCredential(page);
    await page.goto(`/states?state=${STATE}&tab=records`);

    // Address one subject by kind (default thread) + key + target, and open its record page.
    const lookup = page.getByRole('heading', { name: 'Look up a record' }).locator('..');
    await lookup.getByLabel('Key').fill(SUBJECT_KEY);
    await lookup.getByLabel('Target name').fill(TARGET_NAME);
    await page.getByRole('button', { name: 'Lookup' }).click();

    // The lookup opens the subject's record page (the router percent-encodes the `:` in
    // the subject param, so gate on the record surface, not the URL literal).
    await expect(
      page.getByRole('heading', { name: `thread ${SUBJECT_KEY}`, exact: false }),
    ).toBeVisible();
    // No document yet — Create through the schema-seeded form (never a blind PUT {}).
    await page.getByRole('button', { name: 'Create' }).click();
    // Exact label: the state name `e2e_notes` makes a substring `Note` match the
    // "Back to e2e_notes" link too.
    await page.getByLabel('Note', { exact: true }).fill('First note through the schema form.');
    await page.getByRole('button', { name: 'Save' }).click();

    // The stored document renders in the record's document tree.
    await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
    await expect(
      page.getByText('First note through the schema form.', { exact: false }),
    ).toBeVisible();
  });

  test('edits the record and the api write shows in the Writes audit with the platform actor', async ({
    page,
  }) => {
    await seedCredential(page);
    await page.goto(RECORD_PATH);

    await page.getByRole('button', { name: 'Edit' }).click();
    const note = page.getByLabel('Note', { exact: true });
    await note.fill('Edited note — the second api write.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Edited note', { exact: false })).toBeVisible();

    // The Writes audit carries the `api:states`-door writes, each stamped with the request
    // principal as its actor (the platform completes the origin — a door cannot forge it).
    const writes = page.getByRole('heading', { name: 'Writes' }).locator('..');
    await expect(writes.getByText('api:states', { exact: true }).first()).toBeVisible();
    await expect(
      writes.getByText(await actingPrincipal(page), { exact: true }).first(),
    ).toBeVisible();
  });

  test('folds the subject into another behind a danger confirm', async ({ page }) => {
    await seedCredential(page);
    await page.goto(RECORD_PATH);

    const foldPosts: string[] = [];
    page.on('request', (req) => {
      if (req.method() === 'POST' && new URL(req.url()).pathname.endsWith('/fold')) {
        foldPosts.push(req.url());
      }
    });

    const fold = page.getByRole('heading', { name: 'Fold into' }).locator('..');
    await expect(fold.getByRole('button', { name: 'Fold' })).toBeVisible();
    await fold.getByLabel('Key', { exact: true }).fill(FOLD_INTO_KEY);

    // The card's Fold only opens the confirm; Cancel closes it and sends nothing.
    await fold.getByRole('button', { name: 'Fold' }).click();
    const dialog = page.getByRole('dialog', { name: 'Fold subject' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      `Fold ‘thread ${SUBJECT_KEY}’ into ‘thread ${FOLD_INTO_KEY}’? Its document merges into the ` +
        `document of ‘thread ${FOLD_INTO_KEY}’; where both have a member, ‘thread ` +
        `${FOLD_INTO_KEY}’ keeps its own value. Then this subject’s document is deleted, and this ` +
        `subject, with any subjects already folded into it, resolves to ‘thread ${FOLD_INTO_KEY}’ ` +
        'from now on. This cannot be undone.',
    );
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(fold.getByLabel('Key', { exact: true })).toHaveValue(FOLD_INTO_KEY);
    expect(foldPosts).toEqual([]);

    // Confirming sends the fold; a resolved fold closes the confirm and clears the key field.
    await fold.getByRole('button', { name: 'Fold' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Fold' }).click();
    await expect(dialog).toBeHidden();
    await expect(fold.getByLabel('Key', { exact: true })).toHaveValue('');
    expect(foldPosts).toHaveLength(1);
  });

  test('shows the hook consumer with an Open link on the Consumers tab', async ({ page }) => {
    // Register a hook whose subject kind the state declares, so the platform's hook
    // consumer-lister binds it to this state. Registered through the real authed door.
    const registered = await page.request.post('/api/hooks', {
      headers: { 'x-api-key': API_KEY, 'content-type': 'application/json' },
      data: {
        name: CONSUMER_HOOK,
        topic: STATE,
        target_kind: 'tool',
        target_name: 'studio_demo_echo',
        runs_as: EXECUTION_KEY_ID,
        subject: {
          target_kind: 'tool',
          target_name: 'studio_demo_echo',
          kind: 'thread',
          key_expr: { content: '.thread_id' },
        },
      },
    });
    expect(registered.status()).toBe(200);

    await seedCredential(page);
    await page.goto(`/states?state=${STATE}&tab=consumers`);

    // The hook binds the state, shown as a bound row with an Open link to the Hooks screen.
    const row = page.getByRole('row', { name: new RegExp(CONSUMER_HOOK) });
    await expect(row).toBeVisible();
    // Exact: the Actions cell's "Open hook …" button also carries the substring `hook`.
    await expect(row.getByRole('cell', { name: 'hook', exact: true })).toBeVisible();
    await row.getByRole('button', { name: new RegExp(`Open hook ${CONSUMER_HOOK}`) }).click();
    await page.waitForURL('**/hooks');
  });

  test('prompts the 409 Replace confirm on a duplicate template upload', async ({ page }) => {
    await seedCredential(page);
    await page.goto(`/states?state=${STATE}&tab=templates`);
    await expect(page.getByText(TEMPLATE).first()).toBeVisible();

    // Re-uploading the same name is a first-write clash: the catalog surfaces the deliberate
    // Replace confirm rather than a silent overwrite, and a confirm applies the replace.
    await catalogUploadInput(page).setInputFiles(templateFile());
    const dialog = page.getByRole('dialog', { name: `Replace template '${TEMPLATE}'?` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Replace template' }).click();
    await expect(dialog).toBeHidden();
  });

  test('erases the record behind a danger confirm', async ({ page }) => {
    await seedCredential(page);
    await page.goto(RECORD_PATH);

    // The Writes table here reads through the fold to the fold target's trail.
    const writes = page.getByRole('heading', { name: 'Writes' }).locator('..');
    await expect(writes.getByRole('row').nth(1)).toBeVisible();
    const targetRows = await writes.getByRole('row').count();

    await page.getByRole('button', { name: 'Erase' }).click();
    const dialog = page.getByRole('dialog', { name: 'Erase record' });
    await expect(dialog).toBeVisible();
    // The fold leg folded this subject into FOLD_INTO_KEY, so the erase resolves to that
    // record and the confirm names it.
    await expect(dialog).toContainText(
      `Erase record ‘thread ${FOLD_INTO_KEY}’? ‘thread ${SUBJECT_KEY}’ is folded into it, so the ` +
        `document shown here is its document. That document is deleted for good, and every ` +
        `subject folded into ‘thread ${FOLD_INTO_KEY}’ stops pointing to it, ‘thread ` +
        `${SUBJECT_KEY}’ included, which is left with no document. The erase is recorded in the ` +
        `Writes of ‘thread ${FOLD_INTO_KEY}’, not here: this Writes table then shows only the ` +
        `writes made to ‘thread ${SUBJECT_KEY}’ before its fold. This cannot be undone.`,
    );
    await dialog.getByRole('button', { name: 'Erase' }).click();

    // Erasing returns the subject to the empty-document affordance.
    await expect(page.getByText('No record for this subject yet')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create' })).toBeVisible();

    // The record erased is the fold target's: it has no document either, and its own Writes
    // table carries one more row, the erase.
    await page.goto(
      `/states?state=${STATE}&subject=thread:${FOLD_INTO_KEY}&target=${TARGET_KIND}:${TARGET_NAME}`,
    );
    await expect(page.getByText('No record for this subject yet')).toBeVisible();
    await expect(writes.getByRole('row')).toHaveCount(targetRows + 1);
  });
});
