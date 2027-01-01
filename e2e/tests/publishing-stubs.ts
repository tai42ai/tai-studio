/**
 * The publications family for the suites that serve it through `page.route`: the publishing
 * facts, the list, one publication with its versions and an app's lanes, each in the shape its
 * door serves, and the walk over the Publishing screen's views that the audits measure.
 */
import { expect, type Locator, type Page } from '@playwright/test';

import { stubOpenSessionsLimit } from './agent-session-stubs';
import { actingAsSession, stubRead, stubSession } from './session-stubs';

/** The principal the served publications belong to unless a case names another. */
export const PUBLISHER = 'p-e2e';

export const TARGET_HELP =
  'The identity of one of your web routes. The chat answers at the new address.';

/** The deployment's publishing facts: a domain of its own, and one page kind. */
const PUBLISHING = {
  domain: 'example.com',
  source: 'setting',
  scheme: 'https',
  platform_host: 'platform.example.com',
  base_url: 'https://platform.example.com',
  kinds: [{ name: 'chat', label: 'Chat', target_help: TARGET_HELP }],
};

/** What every answer about the publication `name` says of it. */
function factsOf(name: string) {
  return {
    name,
    kind: 'files',
    owner: PUBLISHER,
    owner_display_name: 'Alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    address: `https://${name}.example.com`,
  };
}

/** A row of the list: a files publication serving version 2 unless overridden. */
export function publicationEntry(
  name: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...factsOf(name),
    domain: null,
    live_version: 2,
    files: { count: 2, bytes: 640 },
    test_version: null,
    app_state: null,
    ...overrides,
  };
}

/** What a version of uploaded files holds. */
function uploadedBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: 'files',
    store: 'k3m9x2p7',
    preview: 'a1b2c3d4',
    files: { count: 2, bytes: 640 },
    source: { kind: 'upload' },
    environment: null,
    start: null,
    port: null,
    ...overrides,
  };
}

/** What a version with no files says in place of them. */
const NO_FILES = { preview: null, files: null, source: null };

/** One publication as its own read answers it, its version 2 live unless overridden. */
export function publicationRecord(
  name: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...factsOf(name),
    live: { version: 2, body: uploadedBody() },
    test: null,
    settings: { tools: [], sandbox_profile: null, target: null, domain: null },
    runs_as: PUBLISHER,
    ...overrides,
  };
}

/** The address the preview of version `version` of `name` answers at. */
export function previewAddress(name: string, version: number): string {
  return `https://${name}--preview${String(version)}.example.com`;
}

/** One version of `name`, uploaded and not live unless overridden; its preview answers. */
export function publicationVersion(
  name: string,
  version: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    version,
    created_at: '2026-12-01T10:00:00Z',
    body: uploadedBody(),
    is_live: false,
    is_test: false,
    preview_answers: true,
    preview_address: previewAddress(name, version),
    ...overrides,
  };
}

/** A page of the kind "Chat" that shows the route identity `target`. */
export function chatRecord(name: string, target: string): Record<string, unknown> {
  return publicationRecord(name, {
    kind: 'chat',
    live: { version: 1, body: uploadedBody({ kind: 'chat', ...NO_FILES }) },
    settings: { tools: [], sandbox_profile: null, target, domain: null },
  });
}

/** Serve `GET /api/publications` as `publications`. */
export async function stubPublications(
  page: Page,
  publications: readonly Record<string, unknown>[],
): Promise<void> {
  await stubRead(page, '/api/publications', { data: { items: publications } });
}

/** Serve what the Publishing screen and a publish dialog open on, the list as `publications`. */
export async function stubPublishing(
  page: Page,
  publications: readonly Record<string, unknown>[],
): Promise<void> {
  await stubRead(page, '/api/publishing', { data: PUBLISHING });
  await stubPublications(page, publications);
  await stubOpenSessionsLimit(page, 0, 5);
}

/** Serve the page of the publication `name`: `record`, and its `versions`, oldest first. */
export async function stubPublication(
  page: Page,
  name: string,
  record: Record<string, unknown>,
  versions: readonly Record<string, unknown>[],
): Promise<void> {
  await stubRead(page, `/api/publications/${name}`, { data: record });
  await stubRead(page, `/api/publications/${name}/versions`, { data: versions });
}

/** Refuse every read of the family as a deployment with publishing off does, saying `error`. */
export async function stubPublishingOff(page: Page, error: string): Promise<void> {
  for (const path of ['/api/publishing', '/api/publications']) {
    await stubRead(page, path, { status: 501, error });
  }
}

/** The body of version `version` of the served app, published from a session. */
function appBody(version: number): Record<string, unknown> {
  return uploadedBody({
    kind: 'app',
    source: {
      kind: 'session',
      session: 'ses-e2e',
      agent: 'assistant',
      agent_version: 2,
      path: '/',
    },
    start: `python serve.py --release ${String(version)}`,
    port: 8080,
  });
}

/** Serve the app `name`, up on version 2, its test copy of version 3 failed. */
async function stubApp(page: Page, name: string): Promise<void> {
  const live = publicationVersion(name, 2, {
    body: appBody(2),
    is_live: true,
    preview_answers: false,
    preview_address: null,
  });
  const test = publicationVersion(name, 3, { body: appBody(3), is_test: true });
  await stubPublication(
    page,
    name,
    publicationRecord(name, { kind: 'app', live: { version: 2, body: appBody(2) }, test }),
    [live, test],
  );
  const lane = { held_profile: null, started_at: '2026-12-01T10:05:00Z' };
  await stubRead(page, `/api/publications/${name}/app`, {
    data: {
      live: {
        ...lane,
        state: 'up',
        version: 2,
        held_version: 2,
        start_error: null,
        start_output: 'Listening on 8080',
      },
      test: {
        ...lane,
        state: 'failed',
        version: 3,
        held_version: 3,
        start_error: 'the start command ended without listening on port 8080',
        start_output: "ModuleNotFoundError: No module named 'serve'",
      },
      sandbox_profile: null,
    },
  });
}

/** Open the publish dialog of the Published tab, its fields drawn. */
export async function openPublishDialog(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Publish…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish', exact: true });
  await expect(dialog.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible();
  return dialog;
}

/** Open the "New publication" dialog of the Published tab with the kind `kind` chosen. */
export async function openNewPublicationDialog(page: Page, kind: string): Promise<Locator> {
  await page.getByRole('button', { name: 'New publication…', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'New publication' });
  await dialog.getByRole('combobox', { name: 'Kind', exact: true }).click();
  await page.getByRole('option', { name: kind, exact: true }).click();
  return dialog;
}

/**
 * Walk the Publishing screen over served publications, calling `onView` with each view's name
 * once it is drawn: the list, its two dialogs, an app's page and the Domain tab.
 */
export async function walkPublishing(
  page: Page,
  onView: (view: string) => Promise<void>,
): Promise<void> {
  await stubSession(page, actingAsSession(PUBLISHER));
  await stubPublishing(page, [
    publicationEntry('board', { kind: 'app', test_version: 3, app_state: 'up' }),
    publicationEntry('notes'),
    publicationEntry('manual', {
      owner: 'p-bob',
      owner_display_name: 'Bob',
      visibility: 'shared',
      shared_with: '*',
      enabled: false,
    }),
  ]);
  await stubApp(page, 'board');

  await page.goto('/publishing');
  await expect(page.getByRole('link', { name: 'Open publication board' })).toBeVisible();
  await onView('the list');
  const publish = await openPublishDialog(page);
  await onView('the publish dialog');
  await publish.getByRole('button', { name: 'Cancel' }).click();
  await openNewPublicationDialog(page, 'Chat');
  await onView('the new publication dialog');

  await page.goto('/publishing?publication=board');
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeVisible();
  await expect(page.getByText('Listening on 8080')).toBeVisible();
  await onView("an app's page");

  await page.goto('/publishing?tab=domain');
  await expect(page.getByRole('heading', { name: 'What the front door needs' })).toBeVisible();
  await onView('the domain');
}
