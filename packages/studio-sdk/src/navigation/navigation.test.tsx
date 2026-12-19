import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AppLink } from './app-link';
import { NavigationProvider, useAppNavigate, usePluginNavigation } from './context';
import type { NavigationContextValue, PluginSearch, RouteSearch, RouteToken } from './types';

function makeNav(): NavigationContextValue {
  return {
    navigate: vi.fn(),
    resolvePath: vi.fn(<T extends RouteToken>(token: T, search?: RouteSearch<T>) => {
      const qs = search ? new URLSearchParams(search as Record<string, string>).toString() : '';
      return `/${token}${qs ? `?${qs}` : ''}`;
    }),
    navigatePlugin: vi.fn(),
    resolvePluginPath: vi.fn(
      (pluginId: string, pagePath: string, params?: string, search?: PluginSearch) => {
        const remainder = params !== undefined && params !== '' ? `/${params}` : '';
        const qs = search ? new URLSearchParams(search as Record<string, string>).toString() : '';
        return `/plugins/${pluginId}/${pagePath}${remainder}${qs ? `?${qs}` : ''}`;
      },
    ),
  };
}

function wrap(nav: NavigationContextValue, ui: React.ReactNode) {
  return render(<NavigationProvider value={nav}>{ui}</NavigationProvider>);
}

describe('navigation', () => {
  it('useAppNavigate calls the shell navigate with the token + typed search', async () => {
    const nav = makeNav();
    function Go() {
      const navigate = useAppNavigate();
      return (
        <button
          type="button"
          onClick={() => {
            navigate('tools', { tool: 'echo' });
          }}
        >
          go
        </button>
      );
    }
    wrap(nav, <Go />);
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(nav.navigate).toHaveBeenCalledWith('tools', { tool: 'echo' });
  });

  // A page rewriting its own URL asks for a REPLACE, and the provider must carry
  // that through: pushed, the rewritten URL sits one Back away and is rewritten
  // again, which is a page Back cannot leave.
  it('useAppNavigate carries the history option through to the shell navigate', async () => {
    const nav = makeNav();
    function Go() {
      const navigate = useAppNavigate();
      return (
        <button
          type="button"
          onClick={() => {
            navigate('tools', { tool: 'echo' }, { replace: true });
          }}
        >
          go
        </button>
      );
    }
    wrap(nav, <Go />);
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(nav.navigate).toHaveBeenCalledWith('tools', { tool: 'echo' }, { replace: true });
  });

  it('AppLink renders a real anchor with the resolved href', () => {
    const nav = makeNav();
    wrap(
      nav,
      <AppLink to="connections" search={{ connection: 'c1' }}>
        Open
      </AppLink>,
    );
    const link = screen.getByRole('link', { name: 'Open' });
    expect(link).toHaveAttribute('href', '/connections?connection=c1');
  });

  it('AppLink forwards aria-current onto the real anchor', () => {
    const nav = makeNav();
    wrap(
      nav,
      <AppLink to="tools" aria-current="page">
        Tools
      </AppLink>,
    );
    expect(screen.getByRole('link', { name: 'Tools' })).toHaveAttribute('aria-current', 'page');
  });

  it('plain left-click on AppLink drives a client-side transition (no full navigation)', async () => {
    const nav = makeNav();
    wrap(nav, <AppLink to="settings">Settings</AppLink>);
    await userEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(nav.navigate).toHaveBeenCalledWith('settings', undefined);
  });

  it('modifier-click falls through to the browser (no client transition)', () => {
    const nav = makeNav();
    wrap(nav, <AppLink to="settings">Settings</AppLink>);
    const link = screen.getByRole('link', { name: 'Settings' });
    const prevented = !fireEvent.click(link, { metaKey: true, button: 0 });
    expect(nav.navigate).not.toHaveBeenCalled();
    // The default is NOT prevented, so the browser performs the real navigation.
    expect(prevented).toBe(false);
  });

  it("AppLink runs the consumer's onClick before the transition", async () => {
    const nav = makeNav();
    const onClick = vi.fn(() => {
      expect(nav.navigate).not.toHaveBeenCalled();
    });
    wrap(
      nav,
      <AppLink to="settings" onClick={onClick}>
        Settings
      </AppLink>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(onClick).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'click' }));
    expect(nav.navigate).toHaveBeenCalledExactlyOnceWith('settings', undefined);
  });

  it("AppLink makes no transition when the consumer's onClick prevented default", async () => {
    const nav = makeNav();
    wrap(
      nav,
      <AppLink
        to="settings"
        onClick={(event) => {
          event.preventDefault();
        }}
      >
        Settings
      </AppLink>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('useAppNavigate throws loudly outside a NavigationProvider', () => {
    function Bare() {
      useAppNavigate();
      return null;
    }
    // Silence the expected React error boundary log for this render.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Bare />)).toThrow(/NavigationProvider/);
    spy.mockRestore();
  });

  it('usePluginNavigation drives navigatePlugin with the plugin path, params and search', async () => {
    const nav = makeNav();
    function Go() {
      const { navigatePlugin, resolvePluginPath } = usePluginNavigation();
      return (
        <button
          type="button"
          onClick={() => {
            navigatePlugin('reports', 'index', 'myreport', { dir: 'root' });
          }}
        >
          {resolvePluginPath('reports', 'index', 'myreport', { dir: 'root' })}
        </button>
      );
    }
    wrap(nav, <Go />);
    const button = screen.getByRole('button');
    // `resolvePluginPath` yields the deep-link href verbatim.
    expect(button).toHaveTextContent('/plugins/reports/index/myreport?dir=root');
    await userEvent.click(button);
    expect(nav.navigatePlugin).toHaveBeenCalledWith('reports', 'index', 'myreport', {
      dir: 'root',
    });
  });

  it('usePluginNavigation throws loudly outside a NavigationProvider', () => {
    function Bare() {
      usePluginNavigation();
      return null;
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Bare />)).toThrow(/NavigationProvider/);
    spy.mockRestore();
  });
});
