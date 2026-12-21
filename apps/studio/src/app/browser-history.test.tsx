/**
 * The shell over a real browser history, which joins the updates of one tick into one entry:
 * each navigation a page makes is still its own step of Back.
 */
import { createBrowserHistory } from '@tanstack/react-router';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, onTestFinished } from 'vitest';

import { installServer, renderStudio, server } from './test-harness';

installServer();

/** The shell on the last of `entries`, the earlier ones behind Back. */
function renderInBrowser(...entries: string[]) {
  for (const entry of entries) window.history.pushState({}, '', entry);
  const history = createBrowserHistory();
  onTestFinished(() => {
    history.destroy();
  });
  return renderStudio({ history, sessionKey: 'k-browser' });
}

const address = (): string => window.location.pathname + window.location.search;

async function goBack(): Promise<void> {
  await act(async () => {
    const moved = new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true });
    });
    window.history.back();
    await moved;
  });
}

describe('Back from a session opened by an address that names its agent', () => {
  const version = {
    version: 1,
    body: { kind: 'demo', instructions: 'Write.', keep_running: false },
    created_at: '2026-12-01T09:00:00Z',
    is_current: true,
    tags: [],
  };
  const session = {
    id: 'ses-9',
    agent: 'writer',
    agent_version: 1,
    built_version: null,
    closed_at: null,
    compute: 'running',
    disk_class: null,
    expires_at: '2999-01-01T00:00:00Z',
    expiry_cause: 'lifetime',
    forked_from: null,
    holder: null,
    idle_shutdown_seconds: 600,
    keep_running: false,
    key: null,
    kind: 'demo',
    kind_state_until: null,
    last_files_at: null,
    last_turn_at: null,
    last_work_at: null,
    lease_until: null,
    network: 'internal',
    open_work: {},
    opened_at: '2026-12-01T09:00:00Z',
    origin: null,
    owner: 'u-admin',
    removal_at: null,
    sandbox_session_id: null,
    started_builds: [],
    state: 'idle',
  };
  const limits = {
    max_open_sessions: { limit: 5, used: 1 },
    max_agents: { limit: 5, used: 1 },
    max_lifetime_seconds: 86400,
    idle_shutdown_seconds: 600,
    network_reach: 'open',
    environment_reach: 'custom',
    disk_class: null,
  };
  const agent = {
    name: 'writer',
    kind: 'demo',
    version: 1,
    owner: 'u-admin',
    visibility: 'private',
    shared_with: null,
    enabled: true,
  };

  it('is the list without the dialog, then the page before it', async () => {
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
      http.get('*/api/sessions', () => HttpResponse.json({ data: { items: [], total: 0 } })),
      http.post('*/api/sessions', () => HttpResponse.json({ data: session })),
      http.get('*/api/me/limits', () => HttpResponse.json({ data: limits })),
      http.get('*/api/agents', () => HttpResponse.json({ data: { items: [agent], total: 1 } })),
      http.get('*/api/agents/writer/versions', () => HttpResponse.json({ data: [version] })),
      http.get('*/api/agents/writer/versions/1', () => HttpResponse.json({ data: version })),
    );
    renderInBrowser('/interactions', '/sessions?state=idle&open=writer');
    await screen.findByRole('combobox', { name: 'Version' });
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => {
      expect(address()).toBe('/sessions?session=ses-9');
    });

    await goBack();
    expect(address()).toBe('/sessions?state=idle');
    expect(await screen.findByText('No sessions match these filters')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();

    await goBack();
    expect(address()).toBe('/interactions');
  });
});

describe('two navigations of one tick', () => {
  it('leave the state a plugin page wrote on its entry behind the next one', async () => {
    server.use(http.get('*/api/plugins', () => HttpResponse.json({ data: [] })));
    const { studio } = renderInBrowser('/plugins/acme/reports');
    await waitFor(() => {
      expect(studio.router.state.location.pathname).toBe('/plugins/acme/reports');
    });
    act(() => {
      studio.navigation.updatePluginEntryState?.('acme', { row: 4 });
      studio.navigation.navigatePlugin('acme', 'reports', 'detail');
    });
    await waitFor(() => {
      expect(address()).toBe('/plugins/acme/reports/detail');
    });

    await goBack();
    expect(address()).toBe('/plugins/acme/reports');
    expect(window.history.state).toMatchObject({ studioPluginEntryState: { acme: { row: 4 } } });
  });
});
