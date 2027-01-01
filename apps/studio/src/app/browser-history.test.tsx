/**
 * The shell over a real browser history, which joins the updates of one tick into one entry:
 * each navigation a page makes is still its own step of Back.
 */
import {
  DirtyGuardBoundary,
  type PluginContext,
  STUDIO_PLUGIN_API_VERSION,
  useRegisterDirty,
} from '@tai42/studio-sdk';
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { goBack } from '@tai42/test-support';
import { createBrowserHistory } from '@tanstack/react-router';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import { describe, expect, it, onTestFinished } from 'vitest';

import { address, installServer, renderInBrowser, renderStudio, server } from './test-harness';

installServer();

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
    cpu: null,
    disk_class: null,
    expires_at: '2999-01-01T00:00:00Z',
    expiry_cause: 'lifetime',
    forked_from: null,
    holder: null,
    idle_seconds: 600,
    keep_running: false,
    key: null,
    kind: 'demo',
    kind_state_until: null,
    last_files_at: null,
    last_turn_at: null,
    last_work_at: null,
    lease_until: null,
    memory_mb: null,
    network: 'internal',
    open_work: {},
    opened_at: '2026-12-01T09:00:00Z',
    origin: null,
    owner: 'u-admin',
    removal_at: null,
    sandbox_profile: 'default',
    sandbox_session_id: null,
    started_builds: [],
    state: 'idle',
  };
  const limits = {
    max_open_sessions: { limit: 5, used: 1 },
    max_agents: { limit: 5, used: 1 },
    max_lifetime_seconds: 86400,
    network_reach: 'open',
    environment_reach: 'custom',
    share_with_everyone: true,
    max_publications: { limit: 20, used: 0 },
    max_apps: { limit: 5, used: 0 },
    max_publication_version_bytes: 104857600,
    publish_not_live: true,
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
    renderInBrowser('/interactions', '/agents?tab=sessions&state=idle&open=writer');
    await screen.findByRole('combobox', { name: 'Version' });
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => {
      expect(address()).toBe('/agents?tab=sessions&session=ses-9');
    });

    await goBack();
    expect(address()).toBe('/agents?tab=sessions&state=idle');
    expect(await screen.findByText('No sessions match these filters')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();

    await goBack();
    expect(address()).toBe('/interactions');
  });
});

describe('two navigations of one tick', () => {
  it('open the tab pressed over an edited search, and leave the search behind it', async () => {
    const publication = {
      name: 'board',
      kind: 'files',
      owner: 'u-admin',
      owner_display_name: 'Admin',
      visibility: 'private',
      shared_with: null,
      enabled: true,
      address: 'https://board.example.com',
      domain: null,
      live_version: 1,
      test_version: null,
      files: { count: 1, bytes: 1 },
      app_state: null,
    };
    const publishing = {
      domain: 'example.com',
      source: 'setting',
      scheme: 'https',
      platform_host: 'platform.example.com',
      base_url: 'https://platform.example.com',
      kinds: [],
    };
    server.use(
      http.get('*/api/plugins', () => HttpResponse.json({ data: [] })),
      http.get('*/api/publications', () => HttpResponse.json({ data: { items: [publication] } })),
      http.get('*/api/publishing', () => HttpResponse.json({ data: publishing })),
      http.get('*/api/me/limits', () => HttpResponse.json({ error: 'away' }, { status: 503 })),
      http.get('*/api/config/settings-schema', () => HttpResponse.json({ data: { groups: [] } })),
      http.get('*/api/config/mode', () =>
        HttpResponse.json({ data: { config_mode: 'managed', read_only: false } }),
      ),
    );
    renderInBrowser('/publishing');
    const search = await screen.findByRole('searchbox', { name: 'Search publications by name' });
    await userEvent.type(search, 'boa');
    await userEvent.click(screen.getByRole('tab', { name: 'Domain' }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Domain' })).toHaveAttribute('aria-selected', 'true');
    });
    expect(address()).toBe('/publishing?tab=domain');

    await goBack();
    expect(address()).toBe('/publishing?q=boa');
  });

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

describe('Back on an edited form', () => {
  function NoteForm() {
    const [note, setNote] = useState('');
    useRegisterDirty(note !== '');
    return (
      <input
        aria-label="Note"
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
    );
  }

  /**
   * The form over a real browser history, one page behind it, with "draft" typed into it, and
   * every path the router is told of from then on.
   */
  async function editTheForm(): Promise<{ field: HTMLElement; told: string[] }> {
    __resetContributions();
    __resetPluginHostState();
    server.use(
      http.get('*/api/plugins', () =>
        HttpResponse.json({
          data: [
            {
              name: 'acme',
              version: '1.0.0',
              api_version: STUDIO_PLUGIN_API_VERSION,
              mounts: {},
              entry: 'index.js',
              integrity: { 'index.js': 'sha384-abc' },
              contributions: { tool_panels: {}, pages: ['note'], settings_tabs: [] },
            },
          ],
        }),
      ),
    );
    const register = (ctx: PluginContext): void => {
      ctx.registerPage({
        path: 'note',
        title: 'Note',
        component: () => (
          <DirtyGuardBoundary>
            <NoteForm />
          </DirtyGuardBoundary>
        ),
      });
    };
    for (const entry of ['/interactions', '/plugins/acme/note']) {
      window.history.pushState({}, '', entry);
    }
    const history = createBrowserHistory();
    onTestFinished(() => {
      history.destroy();
    });
    renderStudio({
      history,
      sessionKey: 'k-browser',
      importModule: () => Promise.resolve({ register }),
    });
    const field = await screen.findByLabelText('Note');
    await userEvent.type(field, 'draft');
    const told: string[] = [];
    history.subscribe(({ location }) => told.push(location.pathname));
    return { field, told };
  }

  it('asks first, and keeps the form with its edits through the question and a Cancel', async () => {
    const { field, told } = await editTheForm();
    await goBack();
    // A browser lets the router act on a move before the next listener runs, which jsdom does
    // not: the form stays there only if the router is never told of the other page.
    expect(told).not.toContain('/interactions');
    expect(await screen.findByText('Discard unsaved changes?')).toBeVisible();
    expect(field).toBeInTheDocument();
    expect(field).toHaveValue('draft');
    expect(address()).toBe('/plugins/acme/note');

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Discard unsaved changes?')).toBeNull();
    expect(field).toBeInTheDocument();
    expect(field).toHaveValue('draft');
    expect(told).not.toContain('/interactions');
  });

  it('leaves for the page the Back led to once the edits are discarded', async () => {
    const { field } = await editTheForm();
    await goBack();
    await goBack();
    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => {
      expect(address()).toBe('/interactions');
    });
    expect(await screen.findByText('No pending questions')).toBeVisible();
    expect(field).not.toBeInTheDocument();
  });
});
