/**
 * Every route the shell mounts but the login page sits behind the session gate and the
 * capability boundary, and is walked by the whole-app browser audits. The routes are read from
 * the built router.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createMemoryHistory } from '@tanstack/react-router';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { PluginLoader } from './plugin-loader';
import { buildRouter } from './router';
import { FEATURE_TOKENS, PATH } from './routes';
import { meHandler, okPlugins, scoped } from './test-capabilities-support';
import { installServer, renderStudio, server } from './test-harness';

installServer();

const signedOut = {
  token: null,
  isAuthenticated: false,
  login: () => undefined,
  logout: () => undefined,
};

function mount() {
  return buildRouter({
    plugins: { ensureLoaded: () => Promise.resolve() } as PluginLoader,
    getAuth: () => signedOut,
    history: createMemoryHistory(),
  });
}

// The root and the signed-in layout hold the routes and are no page of their own.
const paths = Object.values(mount().routesById)
  .filter((route) => route.id !== '__root__' && route.id !== '/authed')
  .map((route): string => route.fullPath);
// `/login` is where a signed-out visitor signs in, so it is public.
const guarded = paths.filter((path) => path !== '/login');
const urlOf = (path: string): string => path.replaceAll(/\$\w*/g, 'x');

describe('the shell routes', () => {
  it('are enumerated from the router', () => {
    expect(guarded.length).toBeGreaterThan(FEATURE_TOKENS.length);
  });

  it.each(guarded)('%s sends a signed-out visitor to the login page', async (path) => {
    const router = mount();
    await router.navigate({ to: urlOf(path) });
    expect(router.state.location.pathname).toBe('/login');
  });

  // `/` only forwards to the first page the visitor's capabilities cover, and a plugin page
  // checks its own contribution's capabilities. Settings is open to every session.
  const openToAll = new Set(['/', '/plugins/$pluginId/$', PATH.settings]);
  // Each route below a page forwards to that page, so one more address below a page is opened.
  const withheld = [
    ...guarded.filter((path) => !openToAll.has(path)).map(urlOf),
    `${PATH.tools}/x`,
  ];
  it.each(withheld)(
    '%s is withheld from a session whose capabilities do not cover it',
    async (url) => {
      server.use(meHandler(scoped([])), okPlugins);
      renderStudio({ initialPath: url, sessionKey: 'k' });
      expect(await screen.findByText(/This area isn't available/)).toBeInTheDocument();
    },
  );

  it('are the routes the browser audits walk', () => {
    const helpers = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../e2e/tests/helpers.ts',
    );
    const list = /export const FEATURE_ROUTES = \[([^\]]*)\]/.exec(readFileSync(helpers, 'utf8'));
    const walked = [...(list?.[1] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1]);
    // `/` forwards to another page, and a `$` route needs a record to open.
    const pages = guarded.filter((path) => path !== '/' && !path.includes('$'));
    expect(walked.toSorted()).toEqual(pages.toSorted());
  });
});
