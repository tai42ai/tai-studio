/** The Variables page under the shell's providers, over a stub client. */
import type { ApiClient, MeProjection, Variable } from '@tai42/api-client';
import { ApiProvider, AuthProvider, CapabilityProvider, ThemeProvider } from '@tai42/studio-sdk';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { vi } from 'vitest';

import { VariablesPage } from './VariablesPage';

/** A plain variable of Alice's, the caller every page is rendered for. */
export function variable(overrides: Partial<Variable> = {}): Variable {
  return {
    name: 'REPORT_REGION',
    value: 'north',
    secret: false,
    has_value: true,
    owner: 'u-alice',
    owner_display_name: 'Alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    transferred_by: null,
    transferred_at: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

export const secretVariable = (overrides: Partial<Variable> = {}): Variable =>
  variable({ name: 'API_KEY', value: null, secret: true, ...overrides });

/** A member whose role writes. */
export const EDITOR: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-alice',
  owner_user_id: null,
  principal: null,
  admin: false,
  public_resource_id: 'public',
  scopes: [],
  routes: [
    { path: '/api/variables', methods: ['GET', 'POST'] },
    { path: '/api/variables/{name}', methods: ['GET', 'PUT', 'DELETE'] },
    { path: '/api/variables/{name}/share', methods: ['POST'] },
    { path: '/api/variables/{name}/unshare', methods: ['POST'] },
  ],
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

/** A member whose role reads alone. */
export const VIEWER: MeProjection = {
  ...EDITOR,
  routes: [{ path: '/api/variables', methods: ['GET'] }],
};

export type ListVariables = ApiClient['listVariables'];

export const listing = (...items: Variable[]) =>
  vi.fn<ListVariables>(() => Promise.resolve({ items }));

export function renderPage(
  listVariables: ListVariables,
  { projection = EDITOR, ...client }: Partial<ApiClient> & { projection?: MeProjection } = {},
): void {
  globalThis.sessionStorage.setItem('tai-studio.apiKey', 'sk-test');
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const api = {
    ...refusalReaders,
    getMe: () => Promise.resolve(projection),
    listPrincipals: () => Promise.resolve([]),
    getMyLimits: () => Promise.resolve({ share_with_everyone: true }),
    listVariables,
    ...client,
  } as unknown as ApiClient;
  const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={api}>
          <CapabilityProvider>
            <ThemeProvider>{children}</ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  render(<VariablesPage search={{}} />, { wrapper });
}

export async function rowOf(name: string): Promise<HTMLElement> {
  const row = (await screen.findByText(name)).closest('tr');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

/** Pick `act` in the menu of `name`; the dialog it opens. */
export async function pickAct(user: UserEvent, name: string, act: string): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  await user.click(screen.getByRole('menuitem', { name: act }));
  return screen.findByRole('dialog');
}
