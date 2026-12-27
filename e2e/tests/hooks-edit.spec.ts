/**
 * Hooks edit/overwrite, against the LIVE boot skeleton with the hooks list
 * stubbed via `page.route` so the row + register form see a known existing hook.
 *
 * Legs: the per-row Edit door opens the register form PREFILLED from that hook, a tool
 * target's and an agent target's alike, and saves an agent target back with its input and
 * no tool member, the hook's name read-only there;
 * typing an already-registered name into the create form warns BEFORE the overwrite
 * (a register POST is a silent upsert, so the replace must be announced first). With
 * access control off the Edit door sends no runs_as, the stored key included; a key session
 * reads a stored key that is neither listed nor its own identity flagged, and its refusal shown.
 */
import { expect, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { callerAgent, stubAgents } from './agent-session-stubs';
import { seedCredential } from './helpers';
import {
  actingAsSession,
  bodyOf,
  gateOffSession,
  nextRequest,
  scopedKeySession,
  serveWrite,
  stubKeyList,
  stubSession,
} from './session-stubs';

const HOOK = {
  name: 'notify-events',
  topic: 'events.created',
  target_kind: 'tool',
  target_name: 'slack.post',
  owner: 'studio-e2e',
  runs_as: 'studio-e2e',
  runs_as_fingerprint: 'e2e00000000000000000000000000000',
  tool_kwargs: {},
  condition: null,
  start_expr: null,
  cancel_expr: null,
  resume_expr: null,
  extras_expr: null,
};

/** A stored hook that reaches an agent: its input and start expression, no tool arguments. */
const AGENT_HOOK = {
  ...HOOK,
  name: 'brief-on-event',
  target_kind: 'agent',
  target_name: 'assistant',
  // In the order the API client reads a record's members.
  input: { attachments: [], text: 'A new event arrived.' },
  start_expr: { content: '{ text: .message }' },
};

async function stubHooks(page: Page, hook: object = HOOK): Promise<void> {
  await seedCredential(page);
  await page.route(
    (url) => url.pathname === '/api/hooks',
    async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({
        json: { data: { items: [hook], total: 1, topic_verifiers: {}, trigger_auth: {} } },
      });
    },
  );
}

test.describe('', { tag: needs() }, () => {
  test('the Edit door opens the register form prefilled from the hook', async ({ page }) => {
    await stubHooks(page);
    await stubSession(page, actingAsSession(HOOK.owner));
    await page.goto('/hooks');

    await page.getByRole('button', { name: `Edit hook ${HOOK.name}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit hook' });
    await expect(dialog).toBeVisible();
    // The form starts from the hook's own values, not blank.
    const name = dialog.getByLabel('Name');
    await expect(name).toHaveValue(HOOK.name);
    await expect(name).not.toBeEditable();
    await expect(dialog.getByLabel('Topic')).toHaveValue(HOOK.topic);
    await expect(dialog.getByRole('combobox', { name: 'Tool' })).toContainText(HOOK.target_name);
  });

  test("the Edit door prefills an agent hook's target and input, and saves them back", async ({
    page,
  }) => {
    await stubHooks(page, AGENT_HOOK);
    await stubSession(page, gateOffSession);
    await stubAgents(page, [callerAgent(AGENT_HOOK.owner)]);
    await serveWrite(page, 'POST', (pathname) => pathname === '/api/hooks', {
      data: { registered: true, name: AGENT_HOOK.name },
    });
    await page.goto('/hooks');

    await page.getByRole('button', { name: `Edit hook ${AGENT_HOOK.name}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit hook' });
    await expect(dialog.getByRole('combobox', { name: 'Target kind' })).toContainText('Agent');
    await expect(dialog.getByRole('combobox', { name: 'Agent' })).toContainText('assistant v2');
    await expect(dialog.getByLabel('Input')).toHaveValue(JSON.stringify(AGENT_HOOK.input, null, 2));
    await expect(dialog.getByLabel('Tool arguments')).toHaveCount(0);

    const write = nextRequest(page, 'POST', (pathname) => pathname === '/api/hooks');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    const body = bodyOf(await write);
    expect(body.target_kind).toBe('agent');
    expect(body.target_name).toBe('assistant');
    expect(body.input).toEqual(AGENT_HOOK.input);
    expect(body.start_expr).toEqual(AGENT_HOOK.start_expr);
    expect('tool_kwargs' in body).toBe(false);
  });

  test('typing an existing name into the create form warns before the overwrite', async ({
    page,
  }) => {
    await stubHooks(page);
    await page.goto('/hooks');

    const form = page.getByRole('form', { name: 'Register hook' });
    const name = form.getByLabel('Name');
    // The warning compares the name with the listed hooks; their rows are drawn for every session.
    await expect(page.getByRole('row', { name: new RegExp(HOOK.name) })).toBeVisible();

    // A fresh, non-colliding name draws no warning.
    await name.fill('brand-new-hook');
    await expect(form.getByText(/Replaces the existing hook/i)).toHaveCount(0);

    // The existing name is a silent upsert on register, so the replace is announced.
    await name.fill(HOOK.name);
    const warning = form.getByText(/Replaces the existing hook/i);
    await expect(warning).toBeVisible();
    await expect(warning).toContainText(HOOK.name);
  });

  const isHooks = (pathname: string): boolean => pathname === '/api/hooks';

  test('with access control off the Edit door shows no key field and sends no runs_as', async ({
    page,
  }) => {
    await stubHooks(page);
    await stubSession(page, gateOffSession);
    await serveWrite(page, 'POST', isHooks, { data: { name: HOOK.name, registered: true } });
    await page.goto('/hooks');

    await page.getByRole('button', { name: `Edit hook ${HOOK.name}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit hook' });
    await expect(dialog.getByLabel('Name')).toHaveValue(HOOK.name);
    await expect(dialog.getByText('Runs as', { exact: true })).toHaveCount(0);
    const write = nextRequest(page, 'POST', isHooks);
    await dialog.getByRole('button', { name: 'Save changes' }).click();

    expect(bodyOf(await write)).not.toHaveProperty('runs_as');
  });

  test("a stored key that is neither listed nor the session's identity is flagged, and its refusal shown", async ({
    page,
  }) => {
    const refusal = 'you may only bind your own identity or an execution key you own';
    await stubHooks(page);
    await stubSession(
      page,
      scopedKeySession(
        'alice',
        [
          { path: '/api/hooks', methods: ['GET', 'POST'] },
          { path: '/api/auth/tokens-payload', methods: ['GET'] },
        ],
        HOOK.owner,
      ),
    );
    await stubKeyList(page, { keys: [] });
    await serveWrite(page, 'POST', isHooks, { status: 403, error: refusal });
    await page.goto('/hooks');

    await page.getByRole('button', { name: `Edit hook ${HOOK.name}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit hook' });
    const key = HOOK.runs_as;
    await expect(dialog.getByRole('combobox', { name: 'Runs as' })).toHaveText(
      `${key} (not a listed key)`,
    );
    await expect(
      dialog.getByText(
        `${key} is not a listed key. The server accepts an unlisted key only when it is your own identity; any other value is refused on save.`,
      ),
    ).toBeVisible();
    await expect(
      dialog.getByText(
        `${key} is not this session's identity (alice), so the server will refuse it on save.`,
      ),
    ).toBeVisible();
    const save = dialog.getByRole('button', { name: 'Save changes' });
    await expect(save).toBeEnabled();
    await save.click();

    await expect(dialog.getByText(refusal)).toBeVisible();
  });
});
