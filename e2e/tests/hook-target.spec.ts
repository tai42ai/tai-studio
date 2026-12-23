/**
 * The register form's target at an agent and at a session: each kind's picker with its line,
 * the input in the place of the tool's arguments, what was typed under Tool kept out of the
 * registration, a blank input sent as none, the server's refusal of the target under its
 * picker, and the empty session picker. The hooks list, the agents, the caller's sessions and
 * the register write are served through `page.route`; access control is off.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

import { callerAgent, callerSession, stubAgents, stubCallerSessions } from './agent-session-stubs';
import { seedCredential } from './helpers';
import {
  bodyOf,
  gateOffSession,
  nextRequest,
  serveWrite,
  stubRead,
  stubSession,
} from './session-stubs';

const OWNER = 'deployment';

const AGENT_LINE =
  'Events with the same subject key reach one session; with no subject, every event reaches one. It opens on the first event, and again when it has ended or you choose another agent.';

const INPUT_LINE =
  "{text, attachments}. Blank: the event's payload as text. With a start expression, what it builds from the event is sent and this is not.";

const isHooks = (pathname: string): boolean => pathname === '/api/hooks';

/** Serve an empty hooks list, the agents and `sessions`, then open the Hooks page's create form. */
async function openRegisterForm(
  page: Page,
  sessions: readonly Record<string, unknown>[] = [callerSession(OWNER)],
): Promise<Locator> {
  await seedCredential(page);
  await stubSession(page, gateOffSession);
  await stubRead(page, '/api/hooks', {
    data: { items: [], total: 0, topic_verifiers: {}, trigger_auth: {} },
  });
  await stubAgents(page, [callerAgent(OWNER)]);
  await stubCallerSessions(page, sessions);
  await page.goto('/hooks');
  const form = page.getByRole('form', { name: 'Register hook' });
  await form.getByLabel('Name').fill('brief-on-event');
  await form.getByLabel('Topic').fill('events.created');
  return form;
}

async function pick(
  page: Page,
  form: Locator,
  name: string,
  option: RegExp | string,
): Promise<void> {
  await form.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: typeof option === 'string' }).click();
}

test.describe('', { tag: needs() }, () => {
  test('a hook at an agent reads its line and registers the agent with its input alone', async ({
    page,
  }) => {
    const form = await openRegisterForm(page);
    await serveWrite(page, 'POST', isHooks, { data: { registered: true, name: 'brief-on-event' } });
    await form.getByLabel('Tool arguments', { exact: true }).fill('{"channel": "ops"}');

    await pick(page, form, 'Target kind', 'Agent');
    await expect(
      form.getByRole('combobox', { name: 'Agent', exact: true }),
    ).toHaveAccessibleDescription(AGENT_LINE);
    await pick(page, form, 'Agent', 'assistant v2');
    await expect(form.getByLabel('Tool arguments', { exact: true })).toHaveCount(0);
    await expect(form.getByLabel('Input', { exact: true })).toHaveAccessibleDescription(INPUT_LINE);
    await form.getByLabel('Input', { exact: true }).fill('{"text": "A new event arrived."}');
    const write = nextRequest(page, 'POST', isHooks);
    await form.getByRole('button', { name: 'Register', exact: true }).click();

    const body = bodyOf(await write);
    expect(body.target_kind).toBe('agent');
    expect(body.target_name).toBe('assistant');
    expect(body.input).toEqual({ text: 'A new event arrived.' });
    for (const member of ['tool_kwargs', 'cancel_expr', 'resume_expr', 'extras_expr']) {
      expect(body).not.toHaveProperty(member);
    }
  });

  test('a hook at a session reads its line, lists the open sessions and sends a blank input as none', async ({
    page,
  }) => {
    const form = await openRegisterForm(page, [
      callerSession(OWNER),
      callerSession(OWNER, { id: 'ses-ended', state: 'closed' }),
    ]);
    await serveWrite(page, 'POST', isHooks, { data: { registered: true, name: 'brief-on-event' } });

    await pick(page, form, 'Target kind', 'Session');
    await expect(form.getByText('Every event reaches this session.')).toBeVisible();
    await form.getByRole('combobox', { name: 'Session', exact: true }).click();
    const open = page.getByRole('option', { name: /^assistant v2 · idle · opened / });
    await expect(open).toBeVisible();
    await expect(page.getByRole('option', { name: /^assistant v2 · closed/ })).toHaveCount(0);
    await open.click();
    const write = nextRequest(page, 'POST', isHooks);
    await form.getByRole('button', { name: 'Register', exact: true }).click();

    const body = bodyOf(await write);
    expect(body.target_kind).toBe('session');
    expect(body.target_name).toBe('ses-e2e');
    expect(body.input).toBeNull();
    expect(body).not.toHaveProperty('tool_kwargs');
  });

  test('a hook’s refused session target shows the server’s line under the Session picker', async ({
    page,
  }) => {
    const refusal = 'session ses-e2e is not yours';
    const form = await openRegisterForm(page);
    await serveWrite(page, 'POST', isHooks, { status: 400, error: refusal, field: 'target_name' });

    await pick(page, form, 'Target kind', 'Session');
    await pick(page, form, 'Session', /^assistant v2 · idle · opened /);
    await form.getByRole('button', { name: 'Register', exact: true }).click();

    await expect(
      form.getByRole('combobox', { name: 'Session', exact: true }),
    ).toHaveAccessibleDescription(new RegExp(refusal));
    await expect(form.getByText(refusal)).toHaveCount(1);
  });

  test('a hook’s Session picker with no open session says so and links to Agents', async ({
    page,
  }) => {
    const form = await openRegisterForm(page, [callerSession(OWNER, { state: 'closed' })]);

    await pick(page, form, 'Target kind', 'Session');
    await expect(
      form.getByText('You have no open sessions. Open one from Agents first.', { exact: false }),
    ).toBeVisible();
    await expect(form.getByRole('link', { name: 'Agents', exact: true })).toBeVisible();
  });
});
