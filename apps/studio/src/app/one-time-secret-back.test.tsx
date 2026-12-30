/**
 * Back over the shell's real browser history while a write that answers a one-time secret runs:
 * neither a step inside the page nor one to another page drops the dialog the secret is shown in.
 */
import { goBack } from '@tai42/test-support';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { address, FULL_PROJECTION, installServer, renderInBrowser, server } from './test-harness';

installServer();

/** An answer the test lets go of. */
function gate(): { readonly open: () => void; readonly opened: Promise<void> } {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });

/** Back during the write, and again over the secret it answered; Done then lets Back through. */
async function expectKept(
  secret: string,
  entry: string,
  before: string,
  land: () => void,
): Promise<void> {
  await goBack();
  expect(address()).toBe(entry);
  expect(screen.getByRole('dialog')).toBeInTheDocument();

  land();
  expect(await screen.findByText(secret)).toBeInTheDocument();
  await goBack();
  expect(address()).toBe(entry);
  expect(screen.getByText(secret)).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await goBack();
  await waitFor(() => {
    expect(address()).toBe(before);
  });
}

/** The settings page's reads, the ones no test here needs refused. */
function settingsReads() {
  const admin = { user_id: 'u-admin', kind: 'human', display_name: 'Admin' };
  return [
    http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
    http.get('*/api/config/mode', () =>
      HttpResponse.json({ data: { config_mode: 'file', read_only: true } }),
    ),
    http.get('*/api/auth/me', () =>
      HttpResponse.json({ data: { ...FULL_PROJECTION, principal: admin } }),
    ),
    http.get('*/api/sub-mcp', () => HttpResponse.json({ data: {} })),
    http.get('*/api/storage', () => HttpResponse.json({ error: 'off' }, { status: 500 })),
    http.get('*/api/config/*', () => HttpResponse.json({ error: 'off' }, { status: 500 })),
    http.get('*/api/auth/capabilities', () =>
      HttpResponse.json({ data: { mintable: true, providers: [] } }),
    ),
    http.get('*/api/auth/tokens-payload', () => HttpResponse.json({ data: [] })),
    http.get('*/api/auth/principals', () => HttpResponse.json({ data: [] })),
    http.get('*/api/auth/scopes', () => HttpResponse.json({ data: { '/a': 'admin' } })),
    http.get('*/api/auth/routes', () => HttpResponse.json({ data: [] })),
    http.get('*/api/auth/public-routes', () => HttpResponse.json({ data: [] })),
  ];
}

describe('Back while a one-time secret is on its way', () => {
  it('keeps the route form over a step inside its page', async () => {
    const route = {
      route_name: 'chat',
      door: 'channel:relay',
      owner: 'u-admin',
      shared_with: null,
      enabled: true,
      transferred_at: null,
      transferred_by: null,
      target_kind: 'agent',
      target_name: 'assistant',
      start_expr: null,
      reply_expr: null,
      cancel_expr: null,
      resume_expr: null,
      extras_expr: null,
      initial_mode: 'agent',
      runs_as: 'svc-chat',
      our_identity: 'line-1',
      connection: null,
      connection_id: null,
      callback_url: null,
      turns_per_hour_override: null,
      reply_texts: null,
      runs_as_fingerprint: 'fp-1',
      locale: null,
      overlap: { running: 'continue', deliver: 'one', settle_seconds: 0 },
    };
    const answer = gate();
    let sent = false;
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
      http.get('*/api/conversations', () =>
        HttpResponse.json({ data: { items: [route], total: 1 } }),
      ),
      http.post('*/api/conversations/chat', async () => {
        sent = true;
        await answer.opened;
        return HttpResponse.json({
          data: { callback_secret: 'cb-once', created: false, route, route_name: 'chat' },
        });
      }),
      http.all('*/api/conversations/*', () => HttpResponse.json({ error: 'off' }, { status: 500 })),
    );
    renderInBrowser('/conversations?route=chat', '/conversations');
    await user.click(await screen.findByRole('button', { name: 'Edit route chat' }));
    await user.click(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(sent).toBe(true);
    });

    await expectKept('cb-once', '/conversations', '/conversations?route=chat', answer.open);
  });

  it('keeps the API key form over a step to another page', async () => {
    const answer = gate();
    let sent = false;
    server.use(
      ...settingsReads(),
      http.post('*/api/auth/api-keys', async () => {
        sent = true;
        await answer.opened;
        return HttpResponse.json({ data: { api_key: 'sk-once', key_fingerprint: 'kf-1' } });
      }),
    );
    renderInBrowser('/conversations', '/settings');
    await user.click(await screen.findByRole('tab', { name: 'API keys' }));
    await user.click(await screen.findByRole('button', { name: 'Create key' }));
    await user.type(screen.getByLabelText('Key user ID'), 'bob');
    await user.type(screen.getByLabelText('Description'), 'Bob key');
    await user.click(screen.getByRole('checkbox', { name: 'admin' }));
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => {
      expect(sent).toBe(true);
    });

    await expectKept('sk-once', address(), '/conversations', answer.open);
  });

  it('keeps a backup import over a step to another page', async () => {
    const answer = gate();
    let sent = false;
    const report = {
      ok: true,
      sections: {
        access_control: {
          created: 1,
          updated: 0,
          skipped: 0,
          errors: [],
          details: {
            skipped_existing: 0,
            new_api_keys: [
              { user_id: 'svc-alpha', description: 'Relay key', api_key: 'sk-restored' },
            ],
          },
          fanout: null,
          recycle: null,
          span_release_error: null,
          roll_deferred: false,
          roll_deferred_to: null,
          awaiting_respawn: [],
        },
      },
    };
    server.use(
      http.get('*/api/config/mode', () =>
        HttpResponse.json({ data: { config_mode: 'file', read_only: false } }),
      ),
      http.get('*/api/backup/sections', () =>
        HttpResponse.json({ data: [{ name: 'access_control', secret: true }] }),
      ),
      http.post('*/api/backup/import', async () => {
        sent = true;
        await answer.opened;
        return HttpResponse.json({ data: report });
      }),
      ...settingsReads(),
    );
    renderInBrowser('/conversations', '/settings');
    await user.click(await screen.findByRole('tab', { name: 'Backup' }));
    await user.upload(
      await screen.findByLabelText('Backup file'),
      new File(
        [
          JSON.stringify({
            version: 1,
            created_at: '2026-07-05T00:00:00Z',
            sections: { access_control: {} },
          }),
        ],
        'backup.json',
        { type: 'application/json' },
      ),
    );
    await user.click(await screen.findByRole('button', { name: 'Import selected' }));
    await waitFor(() => {
      expect(sent).toBe(true);
    });

    await expectKept('sk-restored', address(), '/conversations', answer.open);
  });
});
