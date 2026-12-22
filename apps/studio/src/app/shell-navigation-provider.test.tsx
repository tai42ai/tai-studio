/**
 * The end of the plugins' load reaches what is already on screen: a holder drawn as text
 * becomes a link to the page its plugin registered, and the form beside it is not touched.
 */
import { type PluginContext, STUDIO_PLUGIN_API_VERSION } from '@tai42/studio-sdk';
import { __resetContributions, __resetPluginHostState } from '@tai42/studio-sdk/testing';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { FULL_PROJECTION, installServer, renderStudio, server } from './test-harness';

installServer();

beforeEach(() => {
  __resetContributions();
  __resetPluginHostState();
});

const PRESET = {
  name: 'paris_weather',
  base_tool: 'weather',
  description: 'The weather of one city.',
  active_version: 1,
  conflicted: false,
  conflicted_reason: null,
  extensions: [],
  input_map: null,
  input_schema: null,
  output_map: null,
  output_schema: null,
  owner: FULL_PROJECTION.user_id,
  used_by: [],
  uses: [],
};

const PLUGIN = {
  name: 'acme',
  version: '1.0.0',
  api_version: STUDIO_PLUGIN_API_VERSION,
  mounts: {},
  entry: 'index.js',
  integrity: { 'index.js': 'sha384-abc' },
  contributions: { tool_panels: {}, pages: ['reports'], settings_tabs: [] },
};

/** Serve one plugin, and one preset held by a thing of the plugin's own kind. */
function serveHeldPreset(): void {
  server.use(
    http.get('*/api/plugins', () => HttpResponse.json({ data: [PLUGIN] })),
    http.get('*/api/presets', () => HttpResponse.json({ data: [PRESET] })),
    http.get('*/api/presets/paris_weather', () =>
      HttpResponse.json({ data: { ...PRESET, fixed_kwargs: {} } }),
    ),
    http.get('*/api/presets/paris_weather/versions', () => HttpResponse.json({ data: [] })),
    http.get('*/api/presets/paris_weather/referees', () =>
      HttpResponse.json({
        data: {
          action: 'rename',
          holders: [
            { kind: 'report', tag: 'reports', name: 'daily', locator: {}, summary: 'report daily' },
          ],
        },
      }),
    ),
  );
}

const register = (ctx: PluginContext): void => {
  ctx.registerPage({
    path: 'reports',
    title: 'Reports',
    component: () => <div>reports page</div>,
    params: { parseParams: (remainder) => ({ report: remainder }) },
  });
  ctx.registerHolderLink({
    kind: 'report',
    resolve: (holder) => ({ pagePath: 'reports', params: holder.name }),
  });
};

describe('the end of the plugins’ load', () => {
  it('links a holder already drawn as text, and keeps the text and the focus of the form beside it', async () => {
    serveHeldPreset();
    let serveBundle!: (bundle: unknown) => void;
    const bundle = new Promise<unknown>((resolve) => {
      serveBundle = resolve;
    });
    const user = userEvent.setup();
    renderStudio({
      initialPath: '/presets?preset=paris_weather',
      sessionKey: 'k-holder',
      importModule: () => bundle,
    });

    await user.click(await screen.findByRole('button', { name: 'Rename preset paris_weather' }));
    const holders = await screen.findByRole('list', { name: 'Holders of paris_weather' });
    const newName = screen.getByRole('textbox', { name: 'New name' });
    await user.type(newName, 'london_wea');
    expect(within(holders).getByText('report daily')).toBeVisible();
    expect(within(holders).queryByRole('link')).toBeNull();

    await act(async () => {
      serveBundle({ register });
      await bundle;
    });

    expect(await within(holders).findByRole('link', { name: 'report daily' })).toHaveAttribute(
      'href',
      '/plugins/acme/reports/daily',
    );
    expect(newName).toHaveFocus();
    await user.keyboard('ther');
    expect(screen.getByRole('textbox', { name: 'New name' })).toBe(newName);
    expect(newName).toHaveValue('london_weather');
  });
});
