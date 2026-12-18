/**
 * The Sessions screen: the list and its two filters, and the dialog that opens a session.
 *
 * Legs over reads and writes served through `page.route`: a session of every state with its
 * row's facts; the ways into a session; the filters in the address and in the read; the empty,
 * loading and failed states; the dialog's fields, its refusal and its move to the session; the
 * dialog reached at `?open=<agent>` and from the Agents screen.
 *
 * One live leg opens a session of the built stack's scripted agent kind. No server reports its
 * agent kinds under `/api/system/kinds`, so against a target that leg always skips, whatever
 * kinds the target holds.
 */
import { type APIRequestContext, expect, type Locator, type Page } from '@playwright/test';

import { needs, test } from '../needs';
import {
  callerAgent,
  callerSession,
  openSessionDialog,
  sessionsOfEveryState,
  stubAgents,
  stubAgentVersions,
  stubCallerSessions,
  stubOpenSessionsLimit,
} from './agent-session-stubs';
import { API_KEY, gone, ok, seedCredential } from './helpers';
import {
  bodyOf,
  nextRequest,
  onlyReachSession,
  serveWrite,
  stubRead,
  stubSession,
} from './session-stubs';

needs();

const OWNER = 'p-e2e';

const isSessions = (pathname: string): boolean => pathname === '/api/sessions';

/** The value of the address's search parameter `key`. */
function searchParam(page: Page, key: string): () => string | null {
  return () => new URL(page.url()).searchParams.get(key);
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

/** Serve the Sessions page's reads: `sessions`, the limit, and the caller's agents. */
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

test.describe('the list', () => {
  test('shows each session with its label, agent, fork, state, compute and times', async ({
    page,
  }) => {
    await stubSessionsScreen(page, sessionsOfEveryState(OWNER));
    await page.goto('/sessions');

    await expect(page.getByRole('heading', { level: 1, name: 'Sessions' })).toBeVisible();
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
    await expect(page).toHaveURL(/\/sessions\?session=ses-idle$/);
  });

  test('opens a session by Enter on its label and by a click on its row', async ({ page }) => {
    await stubSessionsScreen(page, [callerSession(OWNER)]);
    await page.goto('/sessions');
    const row = sessionRow(page, 'ses-e2e');

    await row.getByRole('link').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/sessions\?session=ses-e2e$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/sessions$/);
    await row.getByRole('cell').nth(4).click();
    await expect(page).toHaveURL(/\/sessions\?session=ses-e2e$/);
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
    await page.goto('/sessions');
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
    await expect(page).toHaveURL(/\/sessions$/);
    await expect(rows).toHaveCount(3);

    // Each choice was a step of the reader's own.
    await page.goBack();
    await expect.poll(searchParam(page, 'state')).toBe('failed');
  });

  test('empty, it offers to open one to a session that may, and nothing to one that may not', async ({
    page,
  }) => {
    await stubSessionsScreen(page);
    await page.goto('/sessions');
    const empty = page.getByRole('status').filter({ hasText: 'No sessions yet' });
    await expect(empty).toContainText('Open one from an agent to work with it here.');
    await empty.getByRole('button', { name: 'Open a session' }).click();
    await expect(openDialog(page)).toBeVisible();

    await stubSession(
      page,
      onlyReachSession('e2e-reader', [{ path: '/api/sessions', methods: ['GET'] }]),
    );
    await page.goto('/sessions');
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
    await page.goto('/sessions');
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
    await page.goto('/sessions');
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
    await page.goto('/sessions');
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
    await page.goto('/sessions');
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
    await page.goto('/sessions?open=assistant');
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
    await expect(page).toHaveURL(/\/sessions\?session=ses-new$/);
    // Back is the list, not the dialog again.
    await page.goBack();
    await expect(page).toHaveURL(/\/sessions$/);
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
    await page.goto('/sessions?open=assistant');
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
    await page.goto('/sessions?open=assistant');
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
    await page.goto('/sessions?state=idle&open=ghost');
    const dialog = openDialog(page);
    await expect(
      dialog.getByText('No agent named ghost is among your agents.', { exact: true }),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Open', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/sessions\?state=idle$/);
  });

  test('with no agent it leads to the Agents screen', async ({ page }) => {
    await stubSessionsScreen(page);
    await stubAgents(page, []);
    await page.goto('/sessions?open=assistant');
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
    await expect(page).toHaveURL(/\/sessions\?open=assistant$/);
    await expect(openDialog(page).getByRole('combobox', { name: 'Agent', exact: true })).toHaveText(
      'assistant',
    );
  });

  test('opened by the button it leaves the address as it was', async ({ page }) => {
    await seedCredential(page);
    const dialog = await openSessionDialog(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/sessions$/);
  });
});

test.describe('on the built stack', () => {
  needs('kind:agent-kind');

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
    await gone(await request.delete(`/api/agents/${agent}`, { headers }), `delete agent ${agent}`);
  }

  test('a session opens from its agent and stands in the list', async ({ page }) => {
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
      expect(session.agent_version).toBe(1);
      await expect
        .poll(async () => (await sessionsOf(page.request, agent))[0]?.state, { timeout: 60_000 })
        .toBe('idle');

      await page.goto(`/sessions?agent=${agent}`);
      const row = sessionRow(page, session.id);
      await expect(row.getByRole('cell').nth(1)).toContainText(agent);
      await expect(row.getByText('Idle', { exact: true })).toBeVisible();
      await expect(page.getByText(/^[1-9]\d* of \d+ sessions open$/)).toBeVisible();
    } finally {
      await removeAgent(page.request, agent);
    }
  });
});
