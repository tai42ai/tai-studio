/** The navigation harness the agent and channel picker tests share. */
import type { RenderResult } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';

import { NavigationProvider } from '../navigation/context';
import type { NavigationContextValue, RouteSearch, RouteToken } from '../navigation/types';
import { renderInRefreshBoundary } from './test-picker-reads';

function navigation(): NavigationContextValue {
  return {
    navigate: vi.fn(),
    resolvePath: <T extends RouteToken>(token: T, search?: RouteSearch<T>) => {
      const qs = search ? new URLSearchParams(search as Record<string, string>).toString() : '';
      return `/${token}${qs ? `?${qs}` : ''}`;
    },
    navigatePlugin: vi.fn(),
    resolvePluginPath: vi.fn(() => '/plugins'),
  };
}

export function renderWithNavigation(ui: ReactNode): RenderResult {
  return renderInRefreshBoundary(
    <NavigationProvider value={navigation()}>{ui}</NavigationProvider>,
  );
}
