/**
 * The Sessions tab of the Agents screen: the list and its two filters, the dialog that opens a
 * session, and the page of one session.
 *
 * Legs over reads and writes served through `page.route`: a session of every state with its
 * row's facts; the ways into a session; the filters in the address and in the read; the empty,
 * loading and failed states; the dialog's fields, its refusal and its move to the session; the
 * dialog reached at `?open=<agent>` and from the Agents tab; a session's page at its own
 * address, in every state, its timeline, record and workspace, what is published of the
 * workspace, its acts, its composer and its question cards.
 *
 * Two live legs open a session of the built stack's scripted agent kind, one to find it in the
 * list and one to work with it. Only a stack the run builds loads that kind, so those legs never
 * run against a target.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { placeholderPng } from '../scripts/placeholder-png.mjs';
import {
  askEntry,
  callerAgent,
  callerSession,
  type LogEntry,
  openSessionDialog,
  openWaitingSession,
  type SessionLog,
  type SessionPageStubs,
  sessionQuestion,
  sessionsOfEveryState,
  stubAgents,
  stubAgentVersions,
  stubCallerSessions,
  stubOpenSessionsLimit,
  stubSessionLog,
  stubSessionPage,
  stubSessionRecord,
  stubWorkspaceListing,
  turnEntries,
} from './agent-session-stubs';
import {
  API_KEY,
  gone,
  horizontalOverflow,
  ok,
  onAgentsPage,
  seedCredential,
  SESSIONS_ROUTE,
} from './helpers';
import { publicationVersion, stubPublishing } from './publishing-stubs';
import {
  bodyOf,
  nextRequest,
  onlyReachSession,
  serveWrite,
  stubRead,
  stubSession,
} from './session-stubs';

const OWNER = 'p-e2e';

const isSessions = (pathname: string): boolean => pathname === '/api/sessions';

/** The value of the address's search parameter `key`. */
function searchParam(page: Page, key: string): () => string | null {
  return () => new URL(page.url()).searchParams.get(key);
}

/** Whether an address is the Sessions tab's, with `members` beside the tab and nothing else. */
function onSessionsTab(members: Readonly<Record<string, string>> = {}): (url: URL) => boolean {
  return onAgentsPage({ tab: 'sessions', ...members });
}

/** The row whose label link opens the session `id`. */
function sessionRow(page: Page, id: string): Locator {
  return page
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: new RegExp(`^Open session ${id},`) }) });
}

function openDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Open a session' });
}

/** Choose `option` in the picker `name` of `scope`; the list is drawn outside the scope. */
async function choose(page: Page, scope: Locator, name: string, option: string): Promise<void> {
  await scope.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** Serve the Sessions tab's reads: `sessions`, the limit, and the caller's agents. */
async function stubSessionsScreen(
  page: Page,
  sessions: readonly Record<string, unknown>[] = [],
): Promise<void> {
  await seedCredential(page);
  await stubCallerSessions(page, sessions);
  await stubOpenSessionsLimit(page, 5, 20);
  await stubAgents(page, [
    callerAgent(OWNER),
    callerAgent(OWNER, { name: 'reader', kind: 'other' }),
    callerAgent(OWNER, { name: 'retired', enabled: false }),
  ]);
  await stubAgentVersions(page, 'assistant', [
    { version: 1 },
    { version: 2, active: true, tags: ['stable', 'team'] },
    { version: 3, tags: ['beta'], keepRunning: true },
  ]);
}

/** Read every stale read on the page again, as the window's return to the foreground does. */
async function regainFocus(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('visibilitychange'));
  });
}

test.describe('', { tag: needs() }, () => {
  test.describe('the list', () => {
    test('shows each session with its label, agent, fork, state, compute and times', async ({
      page,
    }) => {
      await stubSessionsScreen(page, sessionsOfEveryState(OWNER));
      await page.goto(SESSIONS_ROUTE);

      await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Sessions', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.getByText('5 of 20 sessions open', { exact: true })).toBeVisible();
      await expect(page.getByRole('columnheader')).toHaveText([
        'Label',
        'Agent',
        'Forked from',
        'State',
        'Compute',
        'Opened',
        'Last turn',
      ]);
      // The rows keep the server's order; a record's key labels the session it opened, and the
      // agent's name one no record opened.
      for (const [index, [id, label, state, compute]] of (
        [
          ['ses-opening', 'assistant', 'Opening', 'Starting'],
          ['ses-running', '+15550000001', 'Running', 'Up'],
          ['ses-waiting', 'nightly', 'Waiting', 'Asleep'],
          ['ses-idle', 'acme', 'Idle', 'Up'],
          ['ses-failed', 'assistant', 'Failed', 'Off'],
          ['ses-expired', 'assistant', 'Expired', 'Off'],
          ['ses-closing', 'assistant', 'Closing', 'Up'],
          ['ses-closed', 'assistant', 'Closed', 'Off'],
        ] as const
      ).entries()) {
        const row = page.getByRole('row').nth(index + 1);
        await expect(
          row.getByRole('link', { name: `Open session ${id}, ${label}`, exact: true }),
        ).toBeVisible();
        const cells = row.getByRole('cell');
        await expect(cells.nth(0)).toContainText(id);
        await expect(cells.nth(1)).toContainText('assistant');
        await expect(cells.nth(1).getByText('v2', { exact: true })).toBeVisible();
        await expect(cells.nth(3)).toHaveText(state);
        await expect(cells.nth(4)).toHaveText(compute);
        await expect(cells.nth(5)).not.toHaveText('—');
      }
      await expect(sessionRow(page, 'ses-running').getByRole('cell').nth(6)).not.toHaveText('—');
      await expect(sessionRow(page, 'ses-idle').getByRole('cell').nth(6)).toHaveText('—');

      const forkOf = (id: string) => sessionRow(page, id).getByRole('cell').nth(2);
      await expect(forkOf('ses-failed')).toHaveText('ses-idle before turn 3');
      await expect(forkOf('ses-expired')).toHaveText('ses-idle as it stood');
      await expect(forkOf('ses-idle')).toHaveText('—');
      await forkOf('ses-failed').getByRole('link', { name: 'ses-idle', exact: true }).click();
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-idle' }));
    });

    test('opens a session by Enter on its label and by a click on its row', async ({ page }) => {
      await stubSessionsScreen(page, [callerSession(OWNER)]);
      await page.goto(SESSIONS_ROUTE);
      const row = sessionRow(page, 'ses-e2e');

      await row.getByRole('link').focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-e2e' }));

      await page.goBack();
      await expect(page).toHaveURL(onSessionsTab());
      await row.getByRole('cell').nth(4).click();
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-e2e' }));
    });

    test('its filters are the address and the read, and clear together', async ({ page }) => {
      await stubSessionsScreen(page);
      const sessions = [
        callerSession(OWNER, { id: 'ses-a', state: 'waiting' }),
        callerSession(OWNER, { id: 'ses-b', state: 'waiting', agent: 'reader' }),
        callerSession(OWNER, { id: 'ses-c' }),
      ];
      await page.route(
        (url) => isSessions(url.pathname),
        async (route) => {
          const asked = new URL(route.request().url()).searchParams;
          const items = sessions.filter((session) =>
            [...asked].every(([field, value]) => session[field] === value),
          );
          await route.fulfill({ json: { data: { items, total: items.length } } });
        },
      );
      await page.goto(SESSIONS_ROUTE);
      const filters = page.getByRole('group', { name: 'Filter sessions' });
      const rows = page.getByRole('link', { name: /^Open session / });
      await expect(rows).toHaveCount(3);
      await expect(filters.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);

      await choose(page, filters, 'State', 'Waiting');
      await expect.poll(searchParam(page, 'state')).toBe('waiting');
      await expect(rows).toHaveCount(2);

      await choose(page, filters, 'Agent', 'reader');
      await expect.poll(searchParam(page, 'agent')).toBe('reader');
      await expect.poll(searchParam(page, 'state')).toBe('waiting');
      await expect(rows).toHaveCount(1);
      await expect(sessionRow(page, 'ses-b')).toBeVisible();

      await choose(page, filters, 'State', 'Failed');
      const empty = page.getByRole('status').filter({ hasText: 'No sessions match these filters' });
      await expect(empty).toBeVisible();
      await empty.getByRole('button', { name: 'Clear filters' }).click();
      await expect(page).toHaveURL(onSessionsTab());
      await expect(rows).toHaveCount(3);

      // Each choice was a step of the reader's own.
      await page.goBack();
      await expect.poll(searchParam(page, 'state')).toBe('failed');
    });

    test('empty, it offers to open one to a session that may, and nothing to one that may not', async ({
      page,
    }) => {
      await stubSessionsScreen(page);
      await page.goto(SESSIONS_ROUTE);
      const empty = page.getByRole('status').filter({ hasText: 'No sessions yet' });
      await expect(empty).toContainText('Open one from an agent to work with it here.');
      await empty.getByRole('button', { name: 'Open a session' }).click();
      await expect(openDialog(page)).toBeVisible();

      await stubSession(
        page,
        onlyReachSession('e2e-reader', [{ path: '/api/sessions', methods: ['GET'] }]),
      );
      await page.goto(SESSIONS_ROUTE);
      await expect(empty).toBeVisible();
      await expect(page.getByRole('button', { name: 'Open a session' })).toHaveCount(0);
    });

    test('holds three rows while it loads, and shows a failed read with its Retry', async ({
      page,
    }) => {
      await stubSessionsScreen(page);
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(
        (url) => isSessions(url.pathname),
        async (route) => {
          await held;
          await route.fulfill({ status: 503, json: { error: 'sessions are away' } });
        },
      );
      await page.goto(SESSIONS_ROUTE);
      await expect(page.getByText('5 of 20 sessions open', { exact: true })).toBeVisible();
      await expect(page.locator('#main-content .tai-skeleton')).toHaveCount(3);

      release();
      const failed = page.getByRole('alert').filter({ hasText: 'sessions are away' });
      await expect(failed).toBeVisible();
      await stubCallerSessions(page, [callerSession(OWNER)]);
      await failed.getByRole('button', { name: 'Retry' }).click();
      await expect(sessionRow(page, 'ses-e2e')).toBeVisible();
      await expect(failed).toHaveCount(0);
    });

    test('a failed limit or agents read leaves the rows, each with its text and Retry', async ({
      page,
    }) => {
      await stubSessionsScreen(page, [callerSession(OWNER)]);
      await stubRead(page, '/api/me/limits', { status: 503, error: 'limits are away' });
      await stubRead(page, '/api/agents', { status: 503, error: 'agents are away' });
      await page.goto(SESSIONS_ROUTE);
      await expect(sessionRow(page, 'ses-e2e')).toBeVisible();

      const filters = page.getByRole('group', { name: 'Filter sessions' });
      const agent = filters.getByRole('combobox', { name: 'Agent', exact: true });
      await expect(agent).toBeDisabled();
      await expect(agent).toHaveAccessibleDescription('agents are away');
      await stubAgents(page, [callerAgent(OWNER)]);
      await filters.getByRole('button', { name: 'Retry' }).click();
      await expect(agent).toBeEnabled();

      const limits = page.getByRole('alert').filter({ hasText: 'limits are away' });
      await expect(limits).toBeVisible();
      await stubOpenSessionsLimit(page, 1, 20);
      await limits.getByRole('button', { name: 'Retry' }).click();
      await expect(page.getByText('1 of 20 sessions open', { exact: true })).toBeVisible();
    });

    test('a failed re-read keeps the rows under one line with Retry', async ({ page }) => {
      await stubSessionsScreen(page, [callerSession(OWNER)]);
      await page.goto(SESSIONS_ROUTE);
      const row = sessionRow(page, 'ses-e2e');
      await expect(row).toBeVisible();

      await stubRead(page, '/api/sessions', { status: 503, error: 'sessions are away' });
      await regainFocus(page);
      const line = page
        .getByRole('alert')
        .filter({ hasText: 'Could not refresh sessions: sessions are away' });
      await expect(line).toBeVisible();
      await expect(row).toBeVisible();

      await stubCallerSessions(page, [callerSession(OWNER)]);
      await line.getByRole('button', { name: 'Retry' }).click();
      await expect(line).toHaveCount(0);
    });
  });

  test.describe('the open dialog', () => {
    test('starts in the Agent field and lists the agents, a disabled one not choosable', async ({
      page,
    }) => {
      await stubSessionsScreen(page);
      await page.goto(SESSIONS_ROUTE);
      await page.getByRole('button', { name: 'Open a session' }).first().click();
      const dialog = openDialog(page);
      const agent = dialog.getByRole('combobox', { name: 'Agent', exact: true });
      await expect(agent).toBeFocused();
      await expect(agent).toHaveText('Search agents');
      await expect(dialog.getByText('Version', { exact: true })).toHaveCount(0);
      await expect(dialog.getByRole('checkbox')).toBeDisabled();
      await expect(dialog.getByRole('button', { name: 'Open', exact: true })).toBeDisabled();

      await agent.click();
      await expect(
        page.getByRole('option', { name: 'reader', exact: true }),
      ).toHaveAccessibleDescription('other');
      await expect(page.getByRole('option', { name: 'retired (disabled)' })).toBeDisabled();
    });

    test('takes the active version, shows a chosen one’s own box and sends neither until touched', async ({
      page,
    }) => {
      await stubSessionsScreen(page);
      await page.goto(`${SESSIONS_ROUTE}&open=assistant`);
      const dialog = openDialog(page);
      const version = dialog.getByRole('combobox', { name: 'Version', exact: true });
      const keepRunning = dialog.getByRole('checkbox', { name: 'Keep running between turns' });
      await expect(version).toHaveText('v2 (active) (stable, team)');
      await expect(keepRunning).toBeEnabled();
      await expect(keepRunning).not.toBeChecked();
      await expect(keepRunning).toHaveAccessibleDescription(
        "The agent's engine stays up while the session is idle, until its idle shutdown.",
      );
      await version.click();
      await expect(page.getByRole('option')).toHaveText([
        'v3 (beta)',
        'v2 (active) (stable, team)',
        'v1',
      ]);
      await page.getByRole('option', { name: 'v3 (beta)' }).click();
      await expect(keepRunning).toBeChecked();

      // A refusal shows the server's text and keeps the choices.
      const refusal = 'you have 20 open sessions; the limit is 20. Close one to open another.';
      await serveWrite(page, 'POST', isSessions, { status: 429, error: refusal });
      const refused = nextRequest(page, 'POST', isSessions);
      await dialog.getByRole('button', { name: 'Open', exact: true }).click();
      expect(bodyOf(await refused)).toEqual({ agent: 'assistant', agent_version: 3 });
      await expect(dialog.getByText(refusal, { exact: true })).toBeVisible();
      await expect(version).toHaveText('v3 (beta)');

      // A touched box is sent, and the opened session is moved to.
      await keepRunning.click();
      await serveWrite(page, 'POST', isSessions, {
        data: callerSession(OWNER, { id: 'ses-new', agent_version: 3, state: 'opening' }),
      });
      const accepted = nextRequest(page, 'POST', isSessions);
      await dialog.getByRole('button', { name: 'Open', exact: true }).click();
      expect(bodyOf(await accepted)).toEqual({
        agent: 'assistant',
        agent_version: 3,
        keep_running: false,
      });
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-new' }));
      // Back is the list, not the dialog again.
      await page.goBack();
      await expect(page).toHaveURL(onSessionsTab());
      await expect(dialog).toHaveCount(0);
    });

    test('with the versions unread it says so and still opens, naming no version', async ({
      page,
    }) => {
      await stubSessionsScreen(page);
      await stubRead(page, '/api/agents/assistant/versions', {
        status: 503,
        error: 'versions are away',
      });
      await serveWrite(page, 'POST', isSessions, { data: callerSession(OWNER) });
      await page.goto(`${SESSIONS_ROUTE}&open=assistant`);
      const dialog = openDialog(page);
      const failed = dialog.getByRole('alert').filter({ hasText: 'versions are away' });
      await expect(failed.getByRole('button', { name: 'Retry' })).toBeVisible();

      const write = nextRequest(page, 'POST', isSessions);
      await dialog.getByRole('button', { name: 'Open', exact: true }).click();
      expect(bodyOf(await write)).toEqual({ agent: 'assistant' });
    });

    test('disables the box under the text of a failed version read, until its Retry lands', async ({
      page,
    }) => {
      await stubSessionsScreen(page);
      await stubRead(page, '/api/agents/assistant/versions/2', {
        status: 503,
        error: 'the version is away',
      });
      await page.goto(`${SESSIONS_ROUTE}&open=assistant`);
      const dialog = openDialog(page);
      const failed = dialog.getByRole('alert').filter({ hasText: 'the version is away' });
      await expect(failed).toBeVisible();
      await expect(dialog.getByRole('checkbox')).toBeDisabled();

      await stubAgentVersions(page, 'assistant', [{ version: 2, active: true }]);
      await failed.getByRole('button', { name: 'Retry' }).click();
      await expect(dialog.getByRole('checkbox')).toBeEnabled();
      await expect(failed).toHaveCount(0);
    });

    test('at an address naming no agent of the caller’s it says so, and Escape leaves the filters', async ({
      page,
    }) => {
      await stubSessionsScreen(page);
      await page.goto(`${SESSIONS_ROUTE}&state=idle&open=ghost`);
      const dialog = openDialog(page);
      await expect(
        dialog.getByText('No agent named ghost is among your agents.', { exact: true }),
      ).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Open', exact: true })).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(onSessionsTab({ state: 'idle' }));
    });

    test('with no agent it leads to the Agents screen', async ({ page }) => {
      await stubSessionsScreen(page);
      await stubAgents(page, []);
      await page.goto(`${SESSIONS_ROUTE}&open=assistant`);
      const dialog = openDialog(page);
      await expect(
        dialog.getByText('You have no agents. Create one on the Agents screen.', { exact: true }),
      ).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Open', exact: true })).toBeDisabled();
      await dialog.getByRole('link', { name: 'Agents screen' }).click();
      await expect(page).toHaveURL(/\/agents$/);
    });

    test('opens from an agent on the Agents screen, and from no disabled one', async ({ page }) => {
      await stubSessionsScreen(page);
      await page.goto('/agents');
      const act = page.getByRole('link', { name: /^Open a session with / });
      await expect(act).toHaveCount(2);
      await expect(page.getByRole('link', { name: 'Open a session with retired' })).toHaveCount(0);
      await page.getByRole('link', { name: 'Open a session with assistant', exact: true }).click();
      await expect(page).toHaveURL(onSessionsTab({ open: 'assistant' }));
      await expect(
        openDialog(page).getByRole('combobox', { name: 'Agent', exact: true }),
      ).toHaveText('assistant');
    });

    test('opened by the button it leaves the address as it was', async ({ page }) => {
      await seedCredential(page);
      const dialog = await openSessionDialog(page);
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(onSessionsTab());
    });
  });

  const isWrite =
    (act: string) =>
    (pathname: string): boolean =>
      pathname === `/api/sessions/ses-e2e/${act}`;

  /** The two whole turns a session's log holds. */
  const TWO_TURNS: readonly LogEntry[] = [
    ...turnEntries(1, 'Summarise the alerts of today.', 'Three alerts, **one** needs a person.'),
    ...turnEntries(2, 'Which one?', 'The relay of line two.'),
  ];

  /** Open the page of `ses-e2e` with `overrides` on its record, every read of it served here. */
  async function openStubbedSession(
    page: Page,
    overrides: Record<string, unknown> = {},
    shown: SessionPageStubs = { entries: TWO_TURNS },
  ): Promise<SessionLog> {
    await seedCredential(page);
    const log = await stubSessionPage(page, callerSession(OWNER, overrides), shown);
    await page.goto(`${SESSIONS_ROUTE}&session=ses-e2e`);
    await expect(sessionTitle(page, 2)).toBeVisible();
    return log;
  }

  function sessionTitle(page: Page, version: number): Locator {
    return page.getByRole('heading', { level: 1, name: `assistant v${String(version)}` });
  }

  /** The line that says what the session does now. */
  function stateLine(page: Page): Locator {
    return page.locator('#main-content p[role="status"]');
  }

  /** The acts the header offers, in their order. */
  function headerActs(page: Page): Locator {
    return page.getByRole('button', { name: /^(Stop|Fork…|Move to version…|Close…)$/ });
  }

  /** The value of the fact `label` in the panels beside the conversation. */
  function fact(page: Page, label: string): Locator {
    return page.locator(`dt:text-is("${label}") + dd`);
  }

  /** The divider a turn opens with, its two acts in it. */
  function turnDivider(page: Page, turn: number): Locator {
    return page
      .locator('#main-content .tai-row')
      .filter({ hasText: new RegExp(`^Turn ${String(turn)}(?!\\d)`) })
      .filter({ has: page.getByRole('button', { name: 'Fork from here' }) });
  }

  /** Every turn's divider, with or without its acts. */
  function turnDividerText(page: Page): Locator {
    return page.locator('#main-content').getByText(/^Turn \d+$/);
  }

  /** Give `files` to the picker the button `name` opens. */
  async function pickThrough(page: Page, name: string, files: string): Promise<void> {
    const opened = page.waitForEvent('filechooser');
    await page.getByRole('button', { name, exact: true }).click();
    await (await opened).setFiles(files);
  }

  test.describe('the page of a session', () => {
    test('opens at the session’s own address, and leads back to the list as it was filtered', async ({
      page,
    }) => {
      await stubSessionsScreen(page, [callerSession(OWNER)]);
      await stubSessionPage(page, callerSession(OWNER), { entries: TWO_TURNS });
      await page.goto('/sessions/ses-e2e');
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-e2e' }));
      await expect(sessionTitle(page, 2)).toBeVisible();

      await page.goto(`${SESSIONS_ROUTE}&session=ses-e2e&state=idle`);
      await page.getByRole('link', { name: 'Back to sessions' }).click();
      await expect(page).toHaveURL(onSessionsTab({ state: 'idle' }));
      await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeFocused();

      await sessionRow(page, 'ses-e2e').getByRole('link').click();
      await expect(sessionTitle(page, 2)).toBeFocused();
    });

    test('shows the timeline, the record and the usage', async ({ page }) => {
      await openStubbedSession(
        page,
        {
          forked_from: { session: 'ses-notes', turn: 3 },
          origin: { record: { kind: 'route', name: 'line-1' }, key: '+15550000001' },
          last_turn_at: '2026-12-02T09:00:00Z',
        },
        {
          entries: [
            ...TWO_TURNS,
            {
              event: 'background.started',
              turn: 2,
              data: { work_id: 'w-1', label: 'Index notes' },
            },
            {
              event: 'background.finished',
              turn: 2,
              work_id: 'w-1',
              data: {
                work_id: 'w-1',
                ok: true,
                result: 'Indexed 12 files',
                result_path: '.results/w-1.txt',
              },
            },
            { event: 'error', data: { code: 'credential_unresolved', message: 'no sign-in' } },
            { event: 'relay.moved', data: { to: 'line-2' } },
          ],
        },
      );
      const main = page.locator('#main-content');
      await expect(main.getByText('Session opened', { exact: true })).toBeVisible();
      await expect(turnDivider(page, 1)).toBeVisible();
      await expect(turnDivider(page, 2)).toBeVisible();
      await expect(main.getByText('Summarise the alerts of today.', { exact: true })).toBeVisible();
      await expect(main.getByText('read_alerts', { exact: true })).toHaveCount(2);
      await expect(main.getByText('3 alerts', { exact: true })).toHaveCount(2);
      await expect(main.locator('strong', { hasText: /^one$/ })).toBeVisible();
      await expect(main.getByText('in 1,234', { exact: true })).toHaveCount(2);
      await expect(main.getByText('Turn 2 ended · 1.2s', { exact: true })).toBeVisible();
      await expect(main.getByText('Index notes', { exact: true })).toBeVisible();
      await expect(main.getByRole('button', { name: '.results/w-1.txt' })).toBeVisible();
      await expect(main.getByRole('link', { name: 'Open Connectors' })).toBeVisible();
      await expect(main.getByText('Unknown event', { exact: true })).toBeVisible();

      for (const [label, value] of [
        ['State', 'Idle'],
        ['Compute', 'Up'],
        ['Agent', 'assistant v2'],
        ['Origin', '+15550000001 via route line-1'],
        ['Forked from', 'ses-notes before turn 3'],
        ['Sign-in', 'Not signed in Sign in'],
        [
          'Sandbox profile',
          'default — egress · default cpu · default MiB · default disk class · idle 1800 s',
        ],
        ['Turns', '2'],
        ['Input tokens', '2,468'],
        ['Cost', '$0.024'],
      ] as const) {
        await expect(fact(page, label)).toHaveText(value);
      }
    });

    test('reads the history again from its start where the stream cannot resume it', async ({
      page,
    }) => {
      const log = await openStubbedSession(page);
      const ended = page.getByText('Turn 2 ended · 1.2s', { exact: true });
      await expect(ended).toBeVisible();
      log.refuseCursor();
      await expect(page.getByText('The history was replayed from the start.')).toBeVisible();
      await expect(ended).toHaveCount(1);
    });

    test('says which session the caller has not, and offers no Retry', async ({ page }) => {
      await seedCredential(page);
      const missing = { status: 404, error: 'no session ses-gone' };
      await stubRead(page, '/api/sessions/ses-gone', missing);
      await stubRead(page, '/api/sessions/ses-gone/events', missing);
      await page.goto(`${SESSIONS_ROUTE}&session=ses-gone`);
      await expect(page.getByRole('heading', { level: 1, name: 'Session' })).toBeVisible();
      const refusal = page.getByRole('alert').filter({ hasText: 'no session ses-gone' });
      await expect(refusal).toBeVisible();
      await expect(refusal.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    });

    test('a record that fails to open is read again by Retry', async ({ page }) => {
      await seedCredential(page);
      await stubSessionPage(page, callerSession(OWNER), { entries: TWO_TURNS });
      await stubRead(page, '/api/sessions/ses-e2e', { status: 503, error: 'the record is away' });
      // An empty log: its events would have the record read again beside the Retry.
      await stubSessionLog(page, 'ses-e2e', []);
      await page.goto(`${SESSIONS_ROUTE}&session=ses-e2e`);
      const failed = page.getByRole('alert').filter({ hasText: 'the record is away' });
      await expect(failed).toBeVisible();
      await stubSessionRecord(page, callerSession(OWNER));
      await failed.getByRole('button', { name: 'Retry' }).click();
      await expect(sessionTitle(page, 2)).toBeVisible();
      await expect(failed).toHaveCount(0);
    });
  });

  /** What a session's page says and offers in one state. */
  interface StateCase {
    readonly title: string;
    readonly record: Record<string, unknown>;
    readonly entries?: readonly LogEntry[];
    readonly line: string | RegExp;
    readonly acts: readonly string[];
    /** The composer's placeholder; `null` where the session takes no more messages. */
    readonly composer: string | null;
    readonly composerDisabled?: boolean;
    /** What stands in the workspace's panel. */
    readonly workspace: string;
    /** Whether the workspace takes files. */
    readonly uploads: boolean;
  }

  const MESSAGE = 'Message the agent';
  const ASLEEP = 'The workspace is asleep. Listing it wakes the sandbox.';
  const OFF = 'The sandbox is off. Listing the workspace starts it.';
  const REMOVED = 'The workspace was removed with the close.';

  const STATE_CASES: readonly StateCase[] = [
    {
      title: 'opening',
      record: { state: 'opening', compute: 'creating' },
      line: 'The session is being prepared.',
      acts: ['Fork…', 'Close…'],
      composer: MESSAGE,
      composerDisabled: true,
      workspace: 'The workspace is being prepared.',
      uploads: true,
    },
    {
      title: 'idle with its sandbox up',
      record: {},
      line: '',
      acts: ['Fork…', 'Move to version…', 'Close…'],
      composer: MESSAGE,
      workspace: 'report.md',
      uploads: true,
    },
    {
      title: 'idle with its sandbox starting',
      record: { compute: 'creating' },
      line: 'The sandbox is starting.',
      acts: ['Fork…', 'Move to version…', 'Close…'],
      composer: MESSAGE,
      workspace: 'The sandbox is starting…',
      uploads: true,
    },
    {
      title: 'idle with its sandbox asleep',
      record: {
        compute: 'asleep',
        compute_cause: 'recovered',
        compute_detail: 'the host went away',
      },
      line: 'The sandbox is asleep. Your next message wakes it. It was put to sleep by a recovery: the host went away.',
      acts: ['Fork…', 'Move to version…', 'Close…'],
      composer: MESSAGE,
      workspace: ASLEEP,
      uploads: true,
    },
    {
      title: 'idle with its sandbox off',
      record: { compute: 'none' },
      line: 'The sandbox is off. Your next message starts it.',
      acts: ['Fork…', 'Move to version…', 'Close…'],
      composer: MESSAGE,
      workspace: OFF,
      uploads: true,
    },
    {
      title: 'running',
      record: { state: 'running' },
      line: 'The agent is working. A message you send now runs as the next turn.',
      acts: ['Stop', 'Fork…', 'Move to version…', 'Close…'],
      composer: MESSAGE,
      workspace: 'report.md',
      uploads: true,
    },
    {
      title: 'waiting',
      record: { state: 'waiting' },
      line: 'The agent asked a question. Answer it on its card; a message you send now runs as the next turn.',
      acts: ['Stop', 'Fork…', 'Move to version…', 'Close…'],
      composer: MESSAGE,
      workspace: 'report.md',
      uploads: true,
    },
    {
      title: 'failed',
      record: { state: 'failed', compute: 'none' },
      entries: [
        { event: 'session.failed', data: { code: 'start_failed', message: 'the engine is away' } },
      ],
      line: 'The session failed: the engine is away. Your next message retries.',
      acts: ['Fork…', 'Move to version…', 'Close…'],
      composer: 'Send a message to retry',
      workspace: OFF,
      uploads: true,
    },
    {
      title: 'expired',
      record: {
        state: 'expired',
        compute: 'asleep',
        expires_at: '2026-12-02T09:00:00Z',
        removal_at: '2027-01-01T09:00:00Z',
      },
      entries: [
        {
          event: 'session.expired',
          data: { expires_at: '2026-12-02T09:00:00Z', cause: 'lifetime' },
        },
      ],
      line: /^Expired .+: the session reached its longest session of 1 day\. .+ It still counts toward your open sessions\.$/,
      acts: ['Fork…', 'Close…'],
      composer: null,
      workspace: ASLEEP,
      uploads: false,
    },
    {
      title: 'closing',
      record: { state: 'closing' },
      line: 'Closing…',
      acts: [],
      composer: null,
      workspace: REMOVED,
      uploads: false,
    },
    {
      title: 'closed',
      record: { state: 'closed', compute: 'none', closed_at: '2026-12-03T09:00:00Z' },
      entries: [{ event: 'session.closed', data: { by: 'alice', forced: true } }],
      line: /^Closed by alice on .+ with force$/,
      acts: [],
      composer: null,
      workspace: REMOVED,
      uploads: false,
    },
  ];

  test.describe('the page of a session says what it does and offers what it takes', () => {
    for (const state of STATE_CASES) {
      test(state.title, async ({ page }) => {
        await openStubbedSession(page, state.record, {
          entries: [...TWO_TURNS, ...(state.entries ?? [])],
        });
        await expect(turnDividerText(page)).toHaveCount(2);
        await expect(stateLine(page)).toHaveText(state.line);
        await expect(headerActs(page)).toHaveText(state.acts);

        const message = page.getByRole('textbox', { name: 'Message' });
        if (state.composer === null) {
          await expect(message).toHaveCount(0);
        } else {
          await expect(message).toHaveAttribute('placeholder', state.composer);
          await expect(message).toBeEnabled({ enabled: state.composerDisabled !== true });
        }

        await expect(
          page.locator('#main-content').getByText(state.workspace, { exact: true }),
        ).toBeVisible();
        await expect(page.getByRole('button', { name: 'Upload files…', exact: true })).toHaveCount(
          state.uploads ? 1 : 0,
        );
      });
    }

    test('a closed session’s stream has ended', async ({ page }) => {
      await openStubbedSession(
        page,
        { state: 'closed', compute: 'none', closed_at: '2026-12-03T09:00:00Z' },
        { entries: [{ event: 'session.closed', data: { by: 'alice', forced: false } }] },
      );
      await expect(page.getByText('Ended: the session is closed.', { exact: true })).toBeVisible();
    });
  });

  test.describe('the acts on a session', () => {
    test('Stop stops the running turn, and a refusal stands under the header', async ({ page }) => {
      await openStubbedSession(page, { state: 'running' });
      await serveWrite(page, 'POST', isWrite('stop'), { status: 409, error: 'no turn is running' });
      await page.getByRole('button', { name: 'Stop', exact: true }).click();
      const refusal = page.getByRole('alert').filter({ hasText: 'no turn is running' });
      await expect(refusal).toBeVisible();

      await serveWrite(page, 'POST', isWrite('stop'), { data: { turn: 2 } });
      const stopped = nextRequest(page, 'POST', isWrite('stop'));
      await page.getByRole('button', { name: 'Stop', exact: true }).click();
      await stopped;
      await expect(refusal).toHaveCount(0);
    });

    test('Fork opens the new session, of the whole conversation or from a turn', async ({
      page,
    }) => {
      await openStubbedSession(page);
      const forked = callerSession(OWNER, {
        id: 'ses-fork',
        forked_from: { session: 'ses-e2e', turn: null },
      });
      await stubSessionPage(page, forked);
      await serveWrite(page, 'POST', isWrite('fork'), { data: forked });

      await page.getByRole('button', { name: 'Fork…', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Fork session' });
      let sent = nextRequest(page, 'POST', isWrite('fork'));
      await dialog.getByRole('button', { name: 'Fork', exact: true }).click();
      expect(bodyOf(await sent)).toEqual({});
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-fork' }));
      await expect(fact(page, 'Forked from')).toHaveText('ses-e2e as it stood');

      await fact(page, 'Forked from').getByRole('link').click();
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-e2e' }));
      await turnDivider(page, 2).getByRole('button', { name: 'Fork from here' }).click();
      await expect(dialog).toContainText('from before turn 2?');
      sent = nextRequest(page, 'POST', isWrite('fork'));
      await dialog.getByRole('button', { name: 'Fork', exact: true }).click();
      expect(bodyOf(await sent)).toEqual({ turn: 2 });
      await expect(page).toHaveURL(onSessionsTab({ session: 'ses-fork' }));
    });

    test('a move is under way until the stream says it is done', async ({ page }) => {
      const log = await openStubbedSession(page);
      await serveWrite(page, 'POST', isWrite('agent-version'), { data: callerSession(OWNER) });
      await page.getByRole('button', { name: 'Move to version…', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Move to a version' });
      await expect(dialog.getByRole('combobox', { name: 'Version', exact: true })).toHaveText(
        'v3 (active)',
      );
      const sent = nextRequest(page, 'POST', isWrite('agent-version'));
      await dialog.getByRole('button', { name: 'Move', exact: true }).click();
      expect(bodyOf(await sent)).toEqual({ version: 3 });
      await expect(dialog).toHaveCount(0);
      await expect(stateLine(page)).toHaveText('Moving to v3…');

      await stubSessionRecord(page, callerSession(OWNER, { agent_version: 3 }));
      log.append({ event: 'session.agent_version', data: { from: 2, to: 3 } });
      await expect(page.getByText('Moved to v3 from v2', { exact: true })).toBeVisible();
      await expect(sessionTitle(page, 3)).toBeVisible();
      await expect(stateLine(page)).toHaveText('');
    });

    test('a rewind drops the turns from the one it names', async ({ page }) => {
      const log = await openStubbedSession(page);
      await serveWrite(page, 'POST', isWrite('rewind'), { data: callerSession(OWNER) });
      await turnDivider(page, 2).getByRole('button', { name: 'Rewind to here' }).click();
      const dialog = page.getByRole('dialog', { name: 'Rewind session' });
      const sent = nextRequest(page, 'POST', isWrite('rewind'));
      await dialog.getByRole('button', { name: 'Rewind', exact: true }).click();
      expect(bodyOf(await sent)).toEqual({ turn: 2 });
      await expect(stateLine(page)).toHaveText('Rewinding to before turn 2…');

      log.append({ event: 'session.rewound', data: { turn: 2, files_restored: false } });
      await expect(
        page.getByText('Rewound to before turn 2 · files left as they were', { exact: true }),
      ).toBeVisible();
      await expect(page.getByText('dropped by the rewind to before turn 2')).toBeVisible();
      await expect(turnDivider(page, 2)).toHaveCount(0);
      await expect(turnDivider(page, 1)).toBeVisible();
      await expect(stateLine(page)).toHaveText('');
    });

    test('a close refused for a running turn is made with force', async ({ page }) => {
      const log = await openStubbedSession(page, { state: 'running' });
      await serveWrite(page, 'POST', isWrite('close'), {
        status: 409,
        error: 'a turn is running; close with force to stop it',
        code: 'close_refused',
      });
      await page.getByRole('button', { name: 'Close…', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Close session' });
      const plain = nextRequest(page, 'POST', isWrite('close'));
      await dialog.getByRole('button', { name: 'Close session', exact: true }).click();
      expect(bodyOf(await plain)).toEqual({});
      await expect(
        dialog.getByText('a turn is running; close with force to stop it'),
      ).toBeVisible();

      const closing = callerSession(OWNER, { state: 'closing' });
      await stubSessionRecord(page, closing);
      await serveWrite(page, 'POST', isWrite('close'), { data: closing });
      const forced = nextRequest(page, 'POST', isWrite('close'));
      await dialog.getByRole('button', { name: 'Close with force', exact: true }).click();
      expect(bodyOf(await forced)).toEqual({ force: true });
      await expect(dialog).toHaveCount(0);
      await expect(stateLine(page)).toHaveText('Closing…');
      await expect(headerActs(page)).toHaveCount(0);

      await stubSessionRecord(
        page,
        callerSession(OWNER, {
          state: 'closed',
          compute: 'none',
          closed_at: '2026-12-03T09:00:00Z',
        }),
      );
      log.append({ event: 'session.closed', data: { by: 'alice', forced: true } });
      await expect(stateLine(page)).toHaveText(/^Closed by alice on .+ with force$/);
      await expect(page.getByText('Ended: the session is closed.', { exact: true })).toBeVisible();
    });
  });

  test.describe('the composer', () => {
    const isMedia = (pathname: string): boolean => pathname === '/api/media';

    test('sends a message with what is attached to it, which the timeline then shows', async ({
      page,
    }, testInfo) => {
      const log = await openStubbedSession(page);
      const file = testInfo.outputPath('alerts.txt');
      writeFileSync(file, 'relay-2 down\n');
      const message = page.getByRole('textbox', { name: 'Message' });
      const send = page.getByRole('button', { name: 'Send', exact: true });
      const attachments = page.getByRole('list', { name: 'Attachments' });
      await expect(send).toBeDisabled();

      await serveWrite(page, 'POST', isMedia, { status: 415, error: 'the file is not taken' });
      await message.fill('Read this first');
      await pickThrough(page, 'Attach', file);
      await expect(attachments.getByRole('alert')).toHaveText('the file is not taken');
      await expect(send).toBeDisabled();
      await attachments.getByRole('button', { name: 'Remove alerts.txt' }).click();
      await expect(attachments).toHaveCount(0);

      await serveWrite(page, 'POST', isMedia, {
        data: { media_id: 'media-1', kind: 'document', mime: 'text/plain' },
      });
      await pickThrough(page, 'Attach', file);
      await expect(attachments.getByRole('listitem')).toContainText('document');
      await serveWrite(page, 'POST', isWrite('input'), { data: { input_id: 'in-3', turn: null } });
      const sent = nextRequest(page, 'POST', isWrite('input'));
      await message.press('Enter');
      expect(bodyOf(await sent)).toEqual({ text: 'Read this first', attachments: ['media-1'] });
      await expect(message).toHaveValue('');
      await expect(attachments).toHaveCount(0);

      log.append({
        event: 'input.received',
        data: {
          input_id: 'in-3',
          text: 'Read this first',
          attachments: ['media-1'],
          door: 'api:sessions',
        },
      });
      await expect(page.getByText('Read this first', { exact: true })).toBeVisible();
      await expect(page.getByText('1 attachment', { exact: true })).toBeVisible();
    });

    test('keeps a refused message, with the refusal under it', async ({ page }) => {
      await openStubbedSession(page);
      await serveWrite(page, 'POST', isWrite('input'), {
        status: 409,
        error: 'the session takes no input now',
      });
      const message = page.getByRole('textbox', { name: 'Message' });
      await message.fill('Are you there?');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(page.getByText('the session takes no input now')).toBeVisible();
      await expect(message).toHaveValue('Are you there?');
    });
  });

  test.describe('the workspace of a session', () => {
    const pathLinks = (page: Page): Locator =>
      page.getByRole('navigation', { name: 'Workspace path' }).getByRole('button');

    test('opens its folders, leads back up and saves its files', async ({ page }) => {
      await openStubbedSession(page);
      await stubWorkspaceListing(page, 'ses-e2e', 'notes', []);
      const report = page.getByRole('row').filter({ hasText: 'report.md' });
      await expect(report.getByRole('cell').nth(1)).toHaveText('1.5 KB');

      await page.getByRole('button', { name: 'notes', exact: true }).click();
      await expect(page.getByText('This folder is empty.', { exact: true })).toBeVisible();
      await expect(pathLinks(page)).toHaveText(['/workspace', 'notes']);
      await pathLinks(page).first().click();
      await expect(report).toBeVisible();

      await page.route(
        (url) => url.pathname === '/api/sessions/ses-e2e/files/report.md',
        (route) => route.fulfill({ contentType: 'application/octet-stream', body: 'All is well.' }),
      );
      const saved = page.waitForEvent('download');
      await report.getByRole('button', { name: 'Download', exact: true }).click();
      const download = await saved;
      expect(download.suggestedFilename()).toBe('report.md');
      expect(readFileSync(await download.path(), 'utf8')).toBe('All is well.');
    });

    test('takes a file where it stands, and skills where the kind reads them', async ({
      page,
    }, testInfo) => {
      await openStubbedSession(page);
      await stubWorkspaceListing(page, 'ses-e2e', '.demo/skills', [
        { name: 'review', kind: 'dir', bytes: 0 },
      ]);
      const isPut = (pathname: string): boolean =>
        pathname.startsWith('/api/sessions/ses-e2e/files/');
      const skills = testInfo.outputPath('my-skills');
      mkdirSync(join(skills, 'review'), { recursive: true });
      writeFileSync(join(skills, 'review', 'SKILL.md'), '# Review\n');

      await serveWrite(page, 'PUT', isPut, { status: 413, error: 'the file is too large' });
      const file = join(skills, 'review', 'SKILL.md');
      const refused = nextRequest(page, 'PUT', isPut);
      await pickThrough(page, 'Upload files…', file);
      expect(new URL((await refused).url()).pathname).toBe('/api/sessions/ses-e2e/files/SKILL.md');
      const uploads = page.getByRole('list', { name: 'Uploads' });
      await expect(uploads.getByRole('alert')).toHaveText('the file is too large');

      await serveWrite(page, 'PUT', isPut, { data: { path: 'SKILL.md', bytes: 9 } });
      await uploads.getByRole('button', { name: 'Retry' }).click();
      await expect(uploads).toHaveCount(0);

      const placed = nextRequest(page, 'PUT', isPut);
      await pickThrough(page, 'Upload skills…', skills);
      expect(new URL((await placed).url()).pathname).toBe(
        '/api/sessions/ses-e2e/files/.demo/skills/review/SKILL.md',
      );
      await expect(pathLinks(page)).toHaveText(['/workspace', '.demo', 'skills']);
      await expect(page.getByRole('button', { name: 'review', exact: true })).toBeVisible();
    });

    test('publishes the folder it shows, and asks for a path at its root', async ({ page }) => {
      await stubPublishing(page, []);
      await openStubbedSession(page);
      await stubWorkspaceListing(page, 'ses-e2e', 'notes', []);
      const isPublish = (pathname: string): boolean =>
        pathname === '/api/publications/status/versions';
      await serveWrite(page, 'POST', isPublish, {
        data: {
          ...publicationVersion('status', 1, { is_live: true }),
          address: 'https://status.example.com',
        },
      });
      const publish = page.getByRole('button', { name: 'Publish…', exact: true });

      // The panel's own act stands before those of its files.
      await publish.first().click();
      const root = page.getByRole('dialog', { name: 'Publish from this session', exact: true });
      await expect(root.getByRole('textbox', { name: 'Path', exact: true })).toHaveValue('');
      await root.getByRole('textbox', { name: 'Name', exact: true }).fill('status');
      await expect(root.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();
      await root.getByRole('button', { name: 'Cancel' }).click();

      await page.getByRole('button', { name: 'notes', exact: true }).click();
      await expect(page.getByText('This folder is empty.', { exact: true })).toBeVisible();
      await publish.click();
      const folder = page.getByRole('dialog', { name: 'Publish notes', exact: true });
      await expect(folder.getByRole('textbox', { name: 'Path', exact: true })).toHaveValue('notes');
      await folder.getByRole('textbox', { name: 'Name', exact: true }).fill('status');
      const sent = nextRequest(page, 'POST', isPublish);
      await folder.getByRole('button', { name: 'Publish', exact: true }).click();
      expect(bodyOf(await sent)).toEqual({ session: 'ses-e2e', path: 'notes', kind: 'files' });
      await expect(
        folder.getByText('Published v1 at https://status.example.com', { exact: true }),
      ).toBeVisible();
    });

    test('publishes a file from its row', async ({ page }) => {
      await stubPublishing(page, []);
      await openStubbedSession(page);
      await page
        .getByRole('row')
        .filter({ hasText: 'report.md' })
        .getByRole('button', { name: 'Publish…', exact: true })
        .click();
      const dialog = page.getByRole('dialog', { name: 'Publish report.md', exact: true });
      await expect(dialog.getByRole('textbox', { name: 'Path', exact: true })).toHaveValue(
        'report.md',
      );
    });

    test('asleep it is listed only once asked for', async ({ page }) => {
      await openStubbedSession(page, { compute: 'asleep' });
      const entry = page.getByText('report.md', { exact: true });
      const list = page.getByRole('button', { name: 'List files', exact: true });
      await expect(list).toBeVisible();
      await expect(entry).toHaveCount(0);
      await list.click();
      await expect(entry).toBeVisible();
    });

    test.describe('at 320 px', () => {
      test.use({ viewport: { width: 320, height: 800 } });

      test('scrolls a long file name in its own region, never the page', async ({ page }) => {
        const name = 'a'.repeat(120);
        await openStubbedSession(page);
        await stubWorkspaceListing(page, 'ses-e2e', '', [{ name, kind: 'file', bytes: 1536 }]);
        await page.getByRole('button', { name: 'Refresh', exact: true }).click();

        const region = page
          .locator('.tai-scroll-region')
          .filter({ has: page.getByRole('cell', { name, exact: true }) });
        await expect(region.locator('table')).toBeVisible();
        expect(
          await region.evaluate((box) => box.scrollWidth - box.clientWidth),
          'the files table does not overflow its region',
        ).toBeGreaterThan(0);
        expect(
          await horizontalOverflow(page),
          'the files table pushed the document sideways',
        ).toBeLessThanOrEqual(0);
      });
    });
  });

  test.describe('the questions a session waits on', () => {
    const isAnswer =
      (id: string) =>
      (pathname: string): boolean =>
        pathname === `/api/interactions/${id}/answer`;

    test('are answered on their card, which leaves once the session has the answer', async ({
      page,
    }) => {
      await seedCredential(page);
      const log = await openWaitingSession(page);
      const card = page.getByTestId('interaction-card');
      const answer = card.getByRole('textbox', { name: 'Your answer' });
      await expect(card).toContainText('Which relay do I restart?');
      await expect(answer).toBeFocused();
      await expect(
        page.getByText('Pending — answer it on the card below', { exact: true }),
      ).toBeVisible();

      await serveWrite(page, 'POST', isAnswer('ask-1'), {
        data: { interaction_id: 'ask-1', status: 'answered' },
      });
      const sent = nextRequest(page, 'POST', isAnswer('ask-1'));
      await answer.fill('relay-2');
      await card.getByRole('button', { name: 'Submit', exact: true }).click();
      expect(bodyOf(await sent)).toEqual({ answer: 'relay-2' });

      await stubSessionRecord(page, callerSession(OWNER, { state: 'running' }));
      log.append({ event: 'ask.answered', turn: 2, data: { ask_id: 'ask-1', by: 'alice' } });
      await expect(card).toHaveCount(0);
      await expect(page.getByText('Answered by alice', { exact: true })).toBeVisible();
      await expect(stateLine(page)).toHaveText(/^The agent is working\./);
    });

    test('stand one card each, every one with its own answer', async ({ page }) => {
      const first = sessionQuestion('ask-1', 'Which relay first?');
      const second = sessionQuestion('ask-2', 'May I restart relay-2?', {
        answer_format: 'confirm',
      });
      await openStubbedSession(
        page,
        { state: 'waiting' },
        {
          entries: [...TWO_TURNS, askEntry(2, first), askEntry(2, second)],
          questions: [first, second],
        },
      );
      const cards = page.getByTestId('interaction-card');
      await expect(cards).toHaveCount(2);
      await expect(cards.nth(0)).toContainText('Which relay first?');
      await serveWrite(page, 'POST', isAnswer('ask-2'), {
        data: { interaction_id: 'ask-2', status: 'answered' },
      });
      const sent = nextRequest(page, 'POST', isAnswer('ask-2'));
      await cards.nth(1).getByRole('button', { name: 'Yes', exact: true }).click();
      expect(bodyOf(await sent)).toEqual({ answer: true });
    });
  });

  test.describe('on the built stack', { tag: needs('setting:scripted-agent-kind') }, () => {
    const headers = { 'x-api-key': API_KEY };

    interface LiveSession {
      readonly id: string;
      readonly agent_version: number;
      readonly state: string;
    }

    async function sessionsOf(
      request: APIRequestContext,
      agent: string,
    ): Promise<readonly LiveSession[]> {
      const response = await request.get('/api/sessions', { headers, params: { agent } });
      await ok(response, `list the sessions of ${agent}`);
      return ((await response.json()) as { data: { items: LiveSession[] } }).data.items;
    }

    /** Close every session of `agent`, then delete it: an agent with an open session is not deleted. */
    async function removeAgent(request: APIRequestContext, agent: string): Promise<void> {
      for (const { id } of await sessionsOf(request, agent)) {
        const response = await request.post(`/api/sessions/${id}/close`, {
          headers,
          data: { force: true },
        });
        await ok(response, `close session ${id}`);
      }
      await expect
        .poll(
          async () =>
            (await sessionsOf(request, agent)).filter(({ state }) => state !== 'closed').length,
          { timeout: 60_000 },
        )
        .toBe(0);
      await gone(
        await request.delete(`/api/agents/${agent}`, { headers }),
        `delete agent ${agent}`,
      );
    }

    /** Run `work` on a session opened from a new agent, its page shown; then remove both. */
    async function withOpenedSession(
      page: Page,
      work: (agent: string, session: LiveSession) => Promise<void>,
    ): Promise<void> {
      const agent = `e2e-open-${Date.now().toString(36)}`;
      await ok(
        await page.request.post('/api/agents', {
          headers,
          data: { name: agent, kind: 'e2e-fake-kind', instructions: 'Answer in one line.' },
        }),
        `create agent ${agent}`,
      );
      try {
        await seedCredential(page);
        await page.goto(`/agents?q=${agent}`);
        await page.getByRole('link', { name: `Open a session with ${agent}`, exact: true }).click();
        const dialog = openDialog(page);
        await expect(dialog.getByRole('combobox', { name: 'Version', exact: true })).toHaveText(
          'v1 (active)',
        );
        await dialog.getByRole('button', { name: 'Open', exact: true }).click();
        await expect(dialog).toHaveCount(0);

        const [session] = await sessionsOf(page.request, agent);
        if (session === undefined) throw new Error(`no session of ${agent} was opened`);
        await expect.poll(searchParam(page, 'session')).toBe(session.id);
        await expect
          .poll(async () => (await sessionsOf(page.request, agent))[0]?.state, { timeout: 60_000 })
          .toBe('idle');
        await work(agent, session);
      } finally {
        await removeAgent(page.request, agent);
      }
    }

    test('a session opens from its agent and stands in the list', async ({ page }) => {
      await withOpenedSession(page, async (agent, session) => {
        expect(session.agent_version).toBe(1);
        await page.goto(`${SESSIONS_ROUTE}&agent=${agent}`);
        const row = sessionRow(page, session.id);
        await expect(row.getByRole('cell').nth(1)).toContainText(agent);
        await expect(row.getByText('Idle', { exact: true })).toBeVisible();
        await expect(page.getByText(/^[1-9]\d* of \d+ sessions open$/)).toBeVisible();
      });
    });

    test('a session answers a message and closes', async ({ page }) => {
      await withOpenedSession(page, async (agent) => {
        await expect(page.getByRole('heading', { level: 1, name: `${agent} v1` })).toBeVisible();
        await expect(page.getByText('Live', { exact: true })).toBeVisible();

        // The boot has no storage for a media: the server says so on the file, which holds the send.
        const message = page.getByRole('textbox', { name: 'Message' });
        const send = page.getByRole('button', { name: 'Send', exact: true });
        const attachments = page.getByRole('list', { name: 'Attachments' });
        const chosen = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'Attach', exact: true }).click();
        await (
          await chosen
        ).setFiles({ name: 'shot.png', mimeType: 'image/png', buffer: placeholderPng(24, 15) });
        await message.fill('Are you there?');
        await expect(attachments.getByRole('alert')).toContainText(
          'no blob provider is registered',
        );
        await expect(send).toBeDisabled();
        await attachments.getByRole('button', { name: 'Remove shot.png' }).click();
        await send.click();
        await expect(page.getByText('echo: Are you there?', { exact: true })).toBeVisible({
          timeout: 60_000,
        });
        await expect(page.getByText(/^Turn 1 ended · /)).toBeVisible();
        // Idle again, on its agent's one version: no turn to stop and none to move to.
        await expect(headerActs(page)).toHaveText(['Fork…', 'Close…']);

        await page.getByRole('button', { name: 'Close…', exact: true }).click();
        await page
          .getByRole('dialog', { name: 'Close session' })
          .getByRole('button', { name: 'Close session', exact: true })
          .click();
        await expect(stateLine(page)).toHaveText(/^Closed by .+ on /, { timeout: 60_000 });
        // The server ends the stream once a read of it brings nothing, seconds after the close.
        await expect(page.getByText('Ended: the session is closed.', { exact: true })).toBeVisible({
          timeout: 60_000,
        });
      });
    });
  });
});
