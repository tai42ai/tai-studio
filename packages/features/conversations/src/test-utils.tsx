/**
 * Test harness: render a unit in the exact provider stack the shell supplies at
 * runtime — a retry-disabled TanStack Query client (so a rejected query surfaces
 * its error state immediately), the SDK's `ApiProvider` fed a stub client, the
 * auth + capability contexts (so a unit's write-gated affordances resolve), the
 * theme, and a `NavigationProvider` whose `navigate` is a spy so URL writes can
 * be asserted, and the Conversations screen's line of a failed re-read every unit renders
 * under. Only test dependencies are imported; no production module is stubbed.
 *
 * The write affordances (route/config create-edit-delete, thread delete, person
 * erasure) gate on the caller's capability projection. A test that exercises one
 * passes a `projection`: it seeds a session key so `CapabilityProvider` fetches it and
 * reaches `ready` (pass {@link fullProjection} to show every write, a scoped one to
 * assert it withdrawn). With NO projection the capability context stays `loading` and
 * every write affordance fails closed (hidden) — the shape every read-only test
 * expects, and the reason a render that never touches a write control drives no
 * capability fetch (so it schedules no late state update to warn about).
 */
import {
  type AgentListing,
  type ApiClient,
  type Channels,
  type ConversationMessage,
  type ConversationRouteView,
  type ConversationThread,
  type ConversationTranscriptPage,
  type MeProjection,
  schemas,
  servedConstants,
  type Session,
  type TargetConversationConfig,
  type TokensPayload,
  type ToolTagEntry,
} from '@tai42/api-client';
import type { NavigateOptions, NavigationContextValue, RouteSearch } from '@tai42/studio-sdk';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  FailedRefreshBoundary,
  NavigationProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { refusalReaders, toolTagRow } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult, screen, waitFor } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { type ReactElement, type ReactNode, useMemo, useState } from 'react';
import { expect, type Mock, vi } from 'vitest';

import { type PageEnds, usePageEnds } from './page-ends';
import type { ConversationsSearch } from './search';
import { PageWriteLine } from './write-line';

/** A stub client: only the methods the unit under test calls need to be present. */
export type StubApiClient = Partial<ApiClient>;

/** The session key `AuthProvider` seeds from, set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

/** A total (admin) projection: every write reachable — the behavioural-test default. */
export function fullProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, admin: true, ...overrides };
}

/** A scoped (non-admin) projection restricted to the given routes/patterns. */
export function scopedProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, ...overrides };
}

const baseProjection: MeProjection = {
  access_control_enabled: true,
  user_id: 'u-test',
  owner_user_id: null,
  principal: null,
  admin: false,
  public_resource_id: 'public',
  scopes: [],
  routes: [],
  route_patterns: [],
  sub_mcp: [],
  tools: [],
  mintable: false,
};

/**
 * Fold capability wiring into the stub. When a `projection` is given, seed the session
 * key and a `getMe` returning it so `AuthProvider` authenticates and `CapabilityProvider`
 * fetches to `ready` (a test may still override `getMe` in its own client). With no
 * projection, clear the key so the context stays `loading` and no fetch fires — no late
 * state update, so a read-only render schedules nothing outside the test's `act`.
 */
function withCapabilities(client: StubApiClient, projection: MeProjection | undefined): ApiClient {
  if (projection === undefined) {
    globalThis.sessionStorage.removeItem(SESSION_KEY);
    return { constants: servedConstants, ...refusalReaders, ...client } as ApiClient;
  }
  globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  return {
    constants: servedConstants,
    ...refusalReaders,
    getMe: () => Promise.resolve(projection),
    ...client,
  } as ApiClient;
}

export interface RenderWithProvidersResult extends RenderResult {
  readonly navigate: Mock;
  readonly queryClient: QueryClient;
}

export function renderWithProviders(
  ui: ReactElement,
  {
    client,
    projection,
    seed,
  }: {
    readonly client: StubApiClient;
    readonly projection?: MeProjection;
    /** Fills the query cache before the first render, as another screen's earlier read would. */
    readonly seed?: (queryClient: QueryClient) => void;
  },
): RenderWithProvidersResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  seed?.(queryClient);
  const navigate = vi.fn();
  const apiClient = withCapabilities(client, projection);
  // Built ONCE, as the shell builds it — `createNavigation` runs at app assembly,
  // not per render. A fresh literal per render would hand every feature a new
  // `navigate` identity each time, which is a re-run of every effect that depends
  // on one and a fidelity the running app does not have.
  const navigation: NavigationContextValue = {
    navigate,
    resolvePath: () => '/conversations',
    navigatePlugin: vi.fn(),
    resolvePluginPath: () => '/conversations',
  };

  // The stack is a `wrapper`, not part of the rendered element: RTL's `rerender`
  // replaces only the element, so a wrapper keeps the providers (and the query
  // cache) alive across a re-render with new props.
  const wrapper = ({ children }: { readonly children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={apiClient}>
          <CapabilityProvider>
            <ThemeProvider>
              <NavigationProvider value={navigation}>
                <FailedRefreshBoundary noun="conversations">{children}</FailedRefreshBoundary>
              </NavigationProvider>
            </ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );

  const result = render(ui, { wrapper });

  return { ...result, navigate, queryClient };
}

export interface RenderWithLiveUrlResult extends RenderResult {
  /**
   * The committed session history, oldest entry first. A plain navigate APPENDS
   * (Back would return to the entry before it); one asking for `replace`
   * overwrites the last entry, leaving the depth where it was — which is what a
   * test asserting "this navigation is not a place Back can return to" measures.
   */
  readonly history: ConversationsSearch[];
}

/**
 * The same stack under a LIVE url: `navigate` writes the committed search back
 * into the `search` the page renders from, and records the history entry it
 * committed, exactly as the shell's router does. The spy harness above never
 * feeds a commit back, so a drill that depends on the URL it just wrote looks
 * inert there while working in the running app.
 */
export function renderWithLiveUrl(
  page: (search: ConversationsSearch) => ReactElement,
  {
    client,
    initialSearch,
    projection,
  }: {
    readonly client: StubApiClient;
    readonly initialSearch: ConversationsSearch;
    readonly projection?: MeProjection;
  },
): RenderWithLiveUrlResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const apiClient = withCapabilities(client, projection);
  const history: ConversationsSearch[] = [initialSearch];

  function Harness(): ReactElement {
    const [search, setSearch] = useState<ConversationsSearch>(initialSearch);
    const value = useMemo<NavigationContextValue>(
      () =>
        ({
          navigate: (
            _token: string,
            next?: RouteSearch<'conversations'>,
            options?: NavigateOptions,
          ) => {
            const committed = next ?? {};
            if (options?.replace === true) history[history.length - 1] = committed;
            else history.push(committed);
            setSearch(committed);
          },
          resolvePath: () => '/conversations',
          navigatePlugin: vi.fn(),
          resolvePluginPath: () => '/conversations',
        }) as NavigationContextValue,
      [],
    );
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ApiProvider value={apiClient}>
            <CapabilityProvider>
              <ThemeProvider>
                <NavigationProvider value={value}>{page(search)}</NavigationProvider>
              </ThemeProvider>
            </CapabilityProvider>
          </ApiProvider>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  return { ...render(<Harness />), history };
}

/**
 * Pin the viewport band `useBreakpoint` reads. jsdom ships no `matchMedia`, so
 * the hook resolves to `full` (two panes); a single-pane case installs one.
 * Returns the teardown.
 */
export function installViewportBand(band: 'compact' | 'full'): () => void {
  const original = Reflect.get(globalThis, 'matchMedia') as unknown;
  const matches = band === 'compact';
  Object.defineProperty(globalThis, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: matches && query.includes('1023'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
  return () => {
    if (original === undefined) {
      Reflect.deleteProperty(globalThis, 'matchMedia');
      return;
    }
    Object.defineProperty(globalThis, 'matchMedia', {
      configurable: true,
      writable: true,
      value: original,
    });
  };
}

// -- fixtures ----------------------------------------------------------------

export function makeRoute(overrides: Partial<ConversationRouteView> = {}): ConversationRouteView {
  // A fixture spreads door-specific overrides over a channel row, so the result is asserted
  // as the door union it stands for.
  return {
    route_name: 'chat',
    door: 'channel:whatsapp',
    // The caller's own route (the projections' `user_id`), so its owner acts show.
    owner: 'u-test',
    shared_with: null,
    enabled: true,
    transferred_at: null,
    transferred_by: null,
    target_kind: 'agent',
    target_name: 'assistant',
    retry: 'never_reached',
    start_expr: null,
    reply_expr: null,
    cancel_expr: null,
    resume_expr: null,
    extras_expr: null,
    initial_mode: 'agent',
    runs_as: 'svc-chat',
    our_identity: '+15550000000',
    connection: null,
    connection_id: null,
    callback_url: null,
    turns_per_hour_override: null,
    answer_retention_ttl_seconds: null,
    sync_wait_max_seconds: null,
    working_signal_max_seconds: null,
    max_outbound_chunks: null,
    pair_code_ttl_seconds: null,
    owed_greeting_ttl_seconds: null,
    reply_texts: null,
    runs_as_fingerprint: 'fp-1',
    locale: null,
    overlap: { running: 'continue', deliver: 'one', settle_seconds: 0 },
    ...overrides,
  } as ConversationRouteView;
}

/** One of the caller's connections, private and connected. */
export { connectionView as makeConnection } from '@tai42/test-support';

/** One of the caller's sessions, open until 2999: only the fields the route surfaces read. */
export function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'ses-1',
    agent: 'assistant',
    agent_version: 3,
    state: 'idle',
    owner: 'u-test',
    opened_at: '2026-12-01T09:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
    ...overrides,
  } as Session;
}

export function makeConfig(
  overrides: Partial<TargetConversationConfig> = {},
): TargetConversationConfig {
  return {
    target_kind: 'agent',
    target_name: 'assistant',
    multichannel: false,
    greeting_template: null,
    ...overrides,
  };
}

export function makeThread(overrides: Partial<ConversationThread> = {}): ConversationThread {
  return {
    thread_id: 'svc-chat/+15551234567',
    client_address: '+15551234567',
    last_activity_at: 1_800_000_000,
    message_count: 2,
    last_delivery_status: 'delivered',
    ...overrides,
  };
}

/** A record as the server may send it: its defaulted fields may be left out. */
type ConversationMessageInput = (typeof schemas.conversationMessage)['_zod']['input'];

export function makeMessage(
  overrides: Partial<ConversationMessageInput> = {},
): ConversationMessage {
  // Parsed through the record schema, so the fixture carries every field the server
  // publishes (the defaulted ones at their defaults).
  return schemas.conversationMessage.parse({
    message_id: 'm1',
    route_name: 'chat',
    door: 'channel',
    thread_id: 'svc-chat/+15551234567',
    client_address: '+15551234567',
    caller_principal: null,
    inbound_text: 'where is my request',
    inbound_attachments: null,
    answer_status: 'answered',
    answer: 'It completes tomorrow.',
    successor_id: null,
    origin: 'client',
    delivery_status: 'delivered',
    created_at: 1_800_000_000,
    updated_at: 1_800_000_001,
    ...overrides,
  });
}

/** One page of results, shaped as the paged read doors return it. */
export function page<T>(
  items: T[],
  nextCursor: string | null = null,
  truncated = false,
  examined = items.length,
) {
  return {
    items,
    total: items.length,
    page_size: 50,
    next_cursor: nextCursor,
    examined,
    truncated,
    unreadable: 0,
  };
}

/**
 * The number of the page read after `cursor`, for a stub that hands out the number
 * of each page it returns as that page's `next_cursor`.
 */
export function pageNumberAfter(cursor: string | undefined): number {
  return cursor === undefined ? 1 : Number(cursor) + 1;
}

/**
 * One transcript page. The door echoes the direction it was read in, and the
 * monitor always reads `desc` — the first page is the newest — so that is the
 * default here too.
 */
export function transcriptPage<T>(
  items: T[],
  {
    nextCursor = null,
    order = 'desc',
    truncated = false,
    examined,
    personId = null,
    personAddresses = null,
  }: {
    nextCursor?: string | null;
    order?: 'asc' | 'desc';
    truncated?: boolean;
    examined?: number;
    personId?: string | null;
    personAddresses?: ConversationTranscriptPage['person_addresses'];
  } = {},
) {
  return {
    ...page(items, nextCursor, truncated, examined),
    order,
    person_id: personId,
    person_addresses: personAddresses,
  };
}

// -- execution-key sessions and picker reads ---------------------------------

const ALICE = { user_id: 'alice', display_name: 'Alice', kind: 'human' } as const;

/** A non-admin key session: the api key `alice-key`, owned by the account `alice`. */
export function keySessionProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    ...baseProjection,
    user_id: 'alice-key',
    owner_user_id: 'alice',
    principal: ALICE,
    ...overrides,
  };
}

/** A non-admin account session: the account `alice` itself, which the key picker cannot offer. */
export function accountSessionProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    ...baseProjection,
    user_id: 'alice',
    owner_user_id: null,
    principal: ALICE,
    ...overrides,
  };
}

/** An admin key session: the api key `root-key`, owned by the account `root`. */
export function adminKeySessionProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    ...baseProjection,
    admin: true,
    user_id: 'root-key',
    owner_user_id: 'root',
    principal: { user_id: 'root', display_name: 'Root', kind: 'human' },
    ...overrides,
  };
}

/** A deployment with access control off: every session is the deployment's own principal. */
export function gateOffProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    ...baseProjection,
    access_control_enabled: false,
    user_id: 'deployment',
    admin: true,
    ...overrides,
  };
}

/** One row of the api-key list: a key of `alice`, the key session's owner. */
export function apiKey(overrides: Partial<TokensPayload[number]> = {}): TokensPayload[number] {
  return {
    user_id: 'svc-events',
    description: '',
    scopes: [],
    policy_data: { owner_user_id: 'alice' },
    condition: null,
    principal: null,
    orphaned: false,
    ...overrides,
  };
}

/** The agents list holding a template of each of `names`. */
export function agentListing(names: readonly string[]): AgentListing {
  return {
    items: names.map((name) => ({
      name,
      kind: 'claude-code',
      version: 1,
      owner: 'alice',
      visibility: 'private',
      shared_with: null,
      enabled: true,
    })),
    total: names.length,
  };
}

/** One tool's declaration row (`listToolTags`), carrying only the description under test. */
export function toolTag(name: string, description: string | null): ToolTagEntry {
  return toolTagRow(name, { description });
}

/**
 * The installed-channel list: each entry a name, its declared identity hint, and the connector
 * its accounts are connected with (none by default).
 */
export function channelListing(
  entries: readonly (readonly [name: string, hint: string | null, connectorId?: string | null])[],
): Channels {
  return {
    channels: entries.map(([name, hint, connectorId = null]) => ({
      name,
      connector_id: connectorId,
      identity_hint: hint,
    })),
  };
}

/**
 * Opens a named combobox once it is enabled: a picker over a pending read renders a
 * disabled control, and a click on it opens no listbox.
 */
export async function openSelect(
  user: ReturnType<typeof userEvent.setup>,
  name: RegExp | string,
): Promise<HTMLElement> {
  const combobox = await screen.findByRole('combobox', { name });
  await waitFor(() => {
    expect(combobox).toBeEnabled();
  });
  await user.click(combobox);
  return combobox;
}

/** Opens a named combobox and picks the named option. */
export async function pickOption(
  user: ReturnType<typeof userEvent.setup>,
  name: RegExp | string,
  option: RegExp | string,
): Promise<void> {
  await openSelect(user, name);
  await user.click(await screen.findByRole('option', { name: option }));
}

/**
 * Hosts a component under the Conversations page's write ends for the view `route` and
 * `thread` name, with the page's line above it, as the page does; for a test that renders
 * one of the page's writers alone.
 */
export function PageWriteEnds({
  route,
  thread,
  children,
}: {
  readonly route?: string;
  readonly thread?: string;
  readonly children: (ends: PageEnds) => ReactNode;
}): ReactNode {
  const { view, ends } = usePageEnds(route, thread);
  return (
    <>
      <PageWriteLine line={ends.line.line} view={view} />
      {children(ends)}
    </>
  );
}
