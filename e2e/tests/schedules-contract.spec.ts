/**
 * The add-schedule dialog's door-contract wiring, against the LIVE boot skeleton. The page
 * offers the create dialog whether or not a backend plugin is installed. The lean boot mounts
 * the schedules router and installs the RQ backend, so for the live create leg
 * `GET /api/schedules` answers 200 and the tool list, execution keys and the create door are
 * the real ones.
 *
 * Legs: the dialog carries the execution-key picker and the four door-contract jq fields
 * (Start / Cancel / Resume / Extras); a schedule created from the dialog, bound to the
 * session's own key, drives the REAL `POST /api/schedules` to a persisted schedule and reads
 * it back from `GET /api/schedules` with its cron cadence intact.
 *
 * The boot gives `studio_demo_echo` and `studio_demo_form` the backend `schedule_task`
 * extension, so the server serves both as schedulable: the create door has a real target,
 * and the dialog's searchable Tool picker (the target's picker under the Tool kind, the kind
 * the dialog opens on) has more than one tool to narrow. The dialog sends a tool target
 * naming the BASE tool and a typed cadence (the five crontab fields split from the typed expression); the
 * door resolves the backend's schedule vehicle itself. The create leg asserts that request
 * against the LIVE door (never a stubbed response), then proves the schedule PERSISTED by
 * reading it back from the listing as a typed `ScheduleListRow` (name, target, cadence,
 * enabled, next run — never the stored tool arguments).
 *
 * With access control on, the create door refuses a schedule that names no key to run as,
 * so the live create leg binds the session's own key. The session cases serve the create
 * write through `page.route` (with `GET /api/auth/me` and the api-key list) and read the
 * execution key each session sends.
 *
 * The target cases serve the agents, the caller's sessions and the create write through
 * `page.route` with access control off: each kind's picker with its line, the input in the
 * place of the tool's arguments, what was typed under Tool kept out of the request, an input
 * that is no JSON object holding the save, the server's refusal of the input under it, and the
 * empty session picker.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { callerAgent, callerSession, stubAgents, stubCallerSessions } from './agent-session-stubs';
import { API_KEY, EXECUTION_KEY_ID, pickExecutionKey, seedCredential } from './helpers';
import {
  ACCOUNT_EMPTY_NOTE,
  accountSession,
  bodyOf,
  gateOffSession,
  KEY_LIST_FORBIDDEN_NOTE,
  keySession,
  nextRequest,
  serveWrite,
  SESSION_KEY_ID,
  stubKeyList,
  stubSession,
} from './session-stubs';

const SCHEDULE_TOOL = 'studio_demo_echo';
/** The boot's other schedulable tool, which the Tool picker's search must leave out. */
const OTHER_SCHEDULE_TOOL = 'studio_demo_form';

const scheduled = needs(
  'kind:backend:rq',
  'kind:studio_plugins:reference_plugin',
  'mutable',
  'setting:schedule-task-extension',
);

test.describe('', { tag: needs() }, () => {
  test.describe('', { tag: needs('kind:identity') }, () => {
    test('the add-schedule dialog carries the execution key + the four door-contract jq fields', async ({
      page,
    }) => {
      await seedCredential(page);
      await page.goto('/scheduling');

      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await expect(dialog).toBeVisible();

      // The door-contract section: the execution-key picker plus the four jq fields. Each
      // field is a labelled Field wrapping its jq editor (whose own label repeats the name),
      // so the assertion targets the Field label to name exactly one element per field.
      await expect(dialog.getByRole('combobox', { name: 'Runs as' })).toBeVisible();
      for (const field of ['Start', 'Cancel', 'Resume', 'Extras']) {
        await expect(
          dialog.locator('.tai-field-label').filter({ hasText: new RegExp(`^${field}$`) }),
        ).toBeVisible();
      }
    });
  });

  test.describe('', { tag: scheduled }, () => {
    test('a schedule created from the dialog persists and reads back with its cadence', async ({
      page,
    }) => {
      await seedCredential(page);
      await page.goto('/scheduling');

      const cron = '0 2 * * *';
      const name = `nightly-report-${String(Date.now())}`;
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });

      await dialog.getByLabel('Name').fill(name);
      // The dialog opens on a Tool target; its picker is searchable. It opens on both
      // schedulable tools with the first one highlighted, and ArrowDown moves the highlight to
      // the second.
      await expect(dialog.getByRole('combobox', { name: 'Target kind' })).toContainText('Tool');
      const toolTrigger = dialog.getByRole('combobox', { name: 'Tool' });
      await toolTrigger.click();
      const search = page.getByRole('combobox', { name: 'Search tools' });
      await expect(search).toBeFocused();
      const options = page.getByRole('option');
      await expect(options).toHaveCount(2);
      await expect(page.getByRole('option', { name: SCHEDULE_TOOL })).toBeVisible();
      await expect(page.getByRole('option', { name: OTHER_SCHEDULE_TOOL })).toBeVisible();
      await expect(options.nth(0)).toHaveAttribute('data-highlighted');
      await search.press('ArrowDown');
      await expect(options.nth(1)).toHaveAttribute('data-highlighted');
      await expect(options.nth(0)).not.toHaveAttribute('data-highlighted');
      // Part of the raw name in another case narrows the list to the one match, which is
      // highlighted, and Enter chooses it from the keyboard.
      await search.fill('DEMO_EC');
      await expect(options).toHaveCount(1);
      await expect(page.getByRole('option', { name: SCHEDULE_TOOL })).toHaveAttribute(
        'data-highlighted',
      );
      await search.press('Enter');
      await expect(search).toBeHidden();
      await expect(toolTrigger).toContainText(SCHEDULE_TOOL);
      await dialog.getByLabel('Cron expression').fill(cron);
      // studio_demo_echo requires `message`; a schedule fires the tool with these stored kwargs.
      await dialog.getByLabel('Tool arguments').fill('{"message":"tick"}');
      await pickExecutionKey(page, dialog);

      // Observe the REAL create request (never a stubbed response): it reaches the live
      // `POST /api/schedules` naming the base tool as its target, the typed cadence, the schedule name and the
      // bound key.
      const createRequest = page.waitForRequest(
        (req) => req.url().includes('/api/schedules') && req.method() === 'POST',
      );
      const createResponse = page.waitForResponse(
        (res) => res.url().includes('/api/schedules') && res.request().method() === 'POST',
      );
      await dialog.getByRole('button', { name: 'Create schedule' }).click();

      const cadence = {
        kind: 'crontab',
        minute: '0',
        hour: '2',
        day_of_month: '*',
        month_of_year: '*',
        day_of_week: '*',
      };
      const body = (await createRequest).postDataJSON() as Record<string, unknown>;
      expect(body.target_kind).toBe('tool');
      expect(body.target_name).toBe(SCHEDULE_TOOL);
      expect(body.cadence).toEqual(cadence);
      expect(body.schedule_name).toBe(name);
      expect(body.runs_as).toBe(EXECUTION_KEY_ID);
      expect('schedule_kwargs' in body).toBe(false);
      // The live door registered the schedule — a 2xx, never a 501/500 stub.
      expect((await createResponse).status()).toBe(200);

      // Read the schedule back from the LIVE listing: it persisted under its name with the cron
      // cadence intact (the door-contract proof — a real recurring vehicle was registered).
      const listing = await page.request.get('/api/schedules', {
        headers: { 'x-api-key': API_KEY },
      });
      expect(listing.ok()).toBe(true);
      const rows = ((await listing.json()) as { data: Record<string, unknown>[] }).data;
      const created = rows.find((row) => row.name === name);
      expect(created, `schedule ${name} not found in the listing`).toBeDefined();
      expect(created?.target_kind).toBe('tool');
      expect(created?.target_name).toBe(SCHEDULE_TOOL);
      expect(created?.cadence).toEqual(cadence);
      expect(created?.enabled).toBe(true);
    });
  });

  /** Open the add-schedule dialog and fill a valid schedule, leaving the key to the case. */
  async function openScheduleFields(page: Page, name: string): Promise<Locator> {
    await page.getByRole('button', { name: 'Add schedule' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add schedule' });
    await dialog.getByLabel('Name').fill(name);
    await dialog.getByRole('combobox', { name: 'Tool' }).click();
    await page.getByRole('option', { name: SCHEDULE_TOOL }).click();
    await dialog.getByLabel('Cron expression').fill('0 2 * * *');
    await dialog.getByLabel('Tool arguments').fill('{"message":"tick"}');
    return dialog;
  }

  const isSchedules = (pathname: string): boolean => pathname === '/api/schedules';

  test.describe('the execution key a session can bind', () => {
    test('an account session over an empty key list reads the note', async ({ page }) => {
      await seedCredential(page);
      await stubSession(page, accountSession);
      await stubKeyList(page, { keys: [] });
      await page.goto('/scheduling');

      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await expect(dialog.getByText(ACCOUNT_EMPTY_NOTE, { exact: true })).toBeVisible();
      await expect(dialog.getByRole('combobox', { name: 'Runs as' })).toHaveCount(0);
    });

    test.describe('', { tag: scheduled }, () => {
      test('a key session over an empty key list binds its own identity', async ({ page }) => {
        await seedCredential(page);
        await stubSession(page, keySession);
        await stubKeyList(page, { keys: [] });
        const name = `e2e-own-${String(Date.now())}`;
        await serveWrite(page, 'POST', isSchedules, { data: { schedule_name: name } });
        await page.goto('/scheduling');

        const dialog = await openScheduleFields(page, name);
        await pickExecutionKey(page, dialog, SESSION_KEY_ID);
        const write = nextRequest(page, 'POST', isSchedules);
        await dialog.getByRole('button', { name: 'Create schedule' }).click();

        expect(bodyOf(await write).runs_as).toBe(SESSION_KEY_ID);
      });

      test("a key session that leaves the key blank sends no key and reads the server's refusal under the picker", async ({
        page,
      }) => {
        const refusal = 'a schedule needs a key to run as: set runs_as';
        await seedCredential(page);
        await stubSession(page, keySession);
        await stubKeyList(page, { keys: [] });
        await serveWrite(page, 'POST', isSchedules, {
          status: 400,
          error: refusal,
          field: 'runs_as',
        });
        await page.goto('/scheduling');

        const dialog = await openScheduleFields(page, `e2e-blank-${String(Date.now())}`);
        const write = nextRequest(page, 'POST', isSchedules);
        await dialog.getByRole('button', { name: 'Create schedule' }).click();

        expect(bodyOf(await write)).not.toHaveProperty('runs_as');
        await expect(dialog.getByRole('combobox', { name: 'Runs as' })).toHaveAccessibleDescription(
          new RegExp(refusal),
        );
        await expect(dialog.getByText(refusal)).toHaveCount(1);
      });

      test('with access control off a door-contract jq is sent with no runs_as', async ({
        page,
      }) => {
        await seedCredential(page);
        await stubSession(page, gateOffSession);
        const name = `e2e-gate-off-${String(Date.now())}`;
        await serveWrite(page, 'POST', isSchedules, { data: { schedule_name: name } });
        await page.goto('/scheduling');

        const dialog = await openScheduleFields(page, name);
        await expect(dialog.getByText('Runs as', { exact: true })).toHaveCount(0);
        await dialog.getByRole('textbox', { name: 'Start', exact: true }).fill('.id');
        const create = dialog.getByRole('button', { name: 'Create schedule' });
        await expect(create).toBeEnabled();
        const write = nextRequest(page, 'POST', isSchedules);
        await create.click();

        const body = bodyOf(await write);
        expect(body).not.toHaveProperty('runs_as');
        expect(body.start_expr).toBeDefined();
      });

      test("a refused key list reads the note, offers no retry, and binds the session's identity", async ({
        page,
      }) => {
        await seedCredential(page);
        await stubSession(page, keySession);
        await stubKeyList(page, { status: 403, error: 'Forbidden' });
        const name = `e2e-no-grant-${String(Date.now())}`;
        await serveWrite(page, 'POST', isSchedules, { data: { schedule_name: name } });
        await page.goto('/scheduling');

        const dialog = await openScheduleFields(page, name);
        await expect(dialog.getByText(KEY_LIST_FORBIDDEN_NOTE, { exact: true })).toBeVisible();
        await expect(dialog.getByRole('button', { name: 'Retry' })).toHaveCount(0);
        await pickExecutionKey(page, dialog, SESSION_KEY_ID);
        const write = nextRequest(page, 'POST', isSchedules);
        await dialog.getByRole('button', { name: 'Create schedule' }).click();

        expect(bodyOf(await write).runs_as).toBe(SESSION_KEY_ID);
      });
    });
  });

  test.describe('the target a schedule reaches', () => {
    const OWNER = 'deployment';
    const AGENT_LINE =
      'Every run of this schedule reaches one session. It opens on the first run, and again when it has ended or you choose another agent.';
    const INPUT_LINE =
      '{text, attachments}: what the session receives on every run. With a start expression, what it builds from this is sent.';

    /** Serve the agents and `sessions` with access control off, then open the add dialog named and timed. */
    async function openTargetDialog(
      page: Page,
      sessions: readonly Record<string, unknown>[] = [callerSession(OWNER)],
    ): Promise<Locator> {
      await seedCredential(page);
      await stubSession(page, gateOffSession);
      await stubAgents(page, [callerAgent(OWNER)]);
      await stubCallerSessions(page, sessions);
      await page.goto('/scheduling');
      await page.getByRole('button', { name: 'Add schedule' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add schedule' });
      await dialog.getByLabel('Name').fill(`e2e-target-${String(Date.now())}`);
      await dialog.getByLabel('Cron expression').fill('0 9 * * *');
      return dialog;
    }

    async function pickKind(page: Page, dialog: Locator, kind: string): Promise<void> {
      await dialog.getByRole('combobox', { name: 'Target kind', exact: true }).click();
      await page.getByRole('option', { name: kind, exact: true }).click();
    }

    test('a schedule at an agent reads its line and sends the agent with its input alone', async ({
      page,
    }) => {
      const dialog = await openTargetDialog(page);
      await serveWrite(page, 'POST', isSchedules, { data: { schedule_name: 'e2e-target' } });
      await dialog.getByLabel('Tool arguments', { exact: true }).fill('{"message":"tick"}');

      await pickKind(page, dialog, 'Agent');
      const agent = dialog.getByRole('combobox', { name: 'Agent', exact: true });
      await expect(agent).toHaveAccessibleDescription(AGENT_LINE);
      await agent.click();
      await page.getByRole('option', { name: 'assistant v2', exact: true }).click();
      await expect(dialog.getByLabel('Tool arguments', { exact: true })).toHaveCount(0);
      const input = dialog.getByLabel('Input', { exact: true });
      await expect(input).toHaveAccessibleDescription(INPUT_LINE);
      await expect(
        dialog.getByText(
          "jq over the input building the session's input {text, attachments}; null starts no turn",
        ),
      ).toBeVisible();
      await input.fill('{"text": "Summarise the day."}');
      const write = nextRequest(page, 'POST', isSchedules);
      await dialog.getByRole('button', { name: 'Create schedule' }).click();

      const body = bodyOf(await write);
      expect(body.target_kind).toBe('agent');
      expect(body.target_name).toBe('assistant');
      expect(body.input).toEqual({ text: 'Summarise the day.' });
      for (const member of ['tool_kwargs', 'cancel_expr', 'resume_expr', 'extras_expr']) {
        expect(body).not.toHaveProperty(member);
      }
    });

    test('a schedule at a session lists the open sessions, holds an input that is no JSON object, and shows the refusal of its input under it', async ({
      page,
    }) => {
      const refusal = 'input carries neither text nor attachments';
      const dialog = await openTargetDialog(page, [
        callerSession(OWNER),
        callerSession(OWNER, { id: 'ses-ended', state: 'closed' }),
      ]);
      const writes: string[] = [];
      page.on('request', (request) => {
        if (request.method() === 'POST' && isSchedules(new URL(request.url()).pathname)) {
          writes.push(request.url());
        }
      });
      await serveWrite(page, 'POST', isSchedules, { status: 400, error: refusal, field: 'input' });

      await pickKind(page, dialog, 'Session');
      await expect(
        dialog.getByText('Every run of this schedule reaches this session.'),
      ).toBeVisible();
      await dialog.getByRole('combobox', { name: 'Session', exact: true }).click();
      const open = page.getByRole('option', { name: /^assistant v2 · idle · opened / });
      await expect(open).toBeVisible();
      await expect(page.getByRole('option', { name: /^assistant v2 · closed/ })).toHaveCount(0);
      await open.click();
      const input = dialog.getByLabel('Input', { exact: true });
      await input.fill('[1]');
      await dialog.getByRole('button', { name: 'Create schedule' }).click();
      await expect(dialog.getByText('Enter a JSON object.')).toBeVisible();
      expect(writes).toEqual([]);

      await input.fill('{}');
      const write = nextRequest(page, 'POST', isSchedules);
      await dialog.getByRole('button', { name: 'Create schedule' }).click();
      const body = bodyOf(await write);
      expect(body.target_kind).toBe('session');
      expect(body.target_name).toBe('ses-e2e');
      expect(body.input).toEqual({});
      await expect(input).toHaveAccessibleDescription(new RegExp(refusal));
      await expect(dialog.getByText(refusal)).toHaveCount(1);
    });

    test('a schedule’s Session picker with no open session says so and links to Agents', async ({
      page,
    }) => {
      const dialog = await openTargetDialog(page, [callerSession(OWNER, { state: 'closed' })]);

      await pickKind(page, dialog, 'Session');
      await expect(
        dialog.getByText('You have no open sessions. Open one from Agents first.', {
          exact: false,
        }),
      ).toBeVisible();
      await expect(dialog.getByRole('link', { name: 'Agents', exact: true })).toBeVisible();
    });
  });
});
