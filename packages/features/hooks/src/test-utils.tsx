/**
 * Test harness for the hooks feature. `renderWithProviders` wraps the unit under
 * test in the exact provider stack the shell supplies at runtime — a
 * retry-disabled TanStack Query client, `AuthProvider` + `CapabilityProvider` (so
 * the capability-gated trigger-links section resolves), the SDK's raw `ApiProvider`
 * (a stub client), `ThemeProvider`, and a `NavigationProvider` whose `navigate` is
 * a spy. Only test dependencies are imported here; no production module is stubbed.
 *
 * A `projection` seeds the capability context to `ready`: a session key is set so
 * `AuthProvider` is authenticated and `CapabilityProvider` fetches a stubbed
 * `getMe`. With no projection the context stays `loading`: the gated section stays
 * hidden (fail closed), the execution-key field is pending and the forms cannot submit.
 *
 * Every unit renders under the Hooks screen's line of a failed re-read, as in the shell.
 */
import {
  type ApiClient,
  apiRoutes,
  type HookParams,
  type MeProjection,
  type TokensPayload,
  type ToolTagEntry,
  type TriggerLinkRecord,
} from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  FailedRefreshBoundary,
  NavigationProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { expect, type Mock, vi } from 'vitest';

/** A stub client: only the methods the unit under test calls need to be present. */
export type StubApiClient = Partial<ApiClient>;

/** The session key `useAuth` reads/writes; set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

export interface RenderWithProvidersResult extends RenderResult {
  readonly navigate: Mock;
  readonly queryClient: QueryClient;
}

/**
 * The registered tools every render serves through `listTools` unless the test's
 * client stubs its own: the names the register and edit tests pick and prefill.
 */
export const HOOK_TOOLS: readonly string[] = ['notify', 'slack.post_message'];

/**
 * The declaration rows every render serves through `listToolTags` unless the test's
 * client stubs its own: one per {@link HOOK_TOOLS} name, `notify` carrying a description.
 */
export const HOOK_TOOL_TAGS: readonly ToolTagEntry[] = HOOK_TOOLS.map((name) => ({
  name,
  description: name === 'notify' ? 'Posts a short notice to a webhook' : null,
  tags: [],
  badges: [],
  hidden: false,
  owner: null,
  schedulable: false,
}));

export function renderWithProviders(
  ui: ReactElement,
  { client, projection }: { client: StubApiClient; projection?: MeProjection },
): RenderWithProvidersResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const navigate = vi.fn();

  if (projection !== undefined) {
    globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  } else {
    globalThis.sessionStorage.removeItem(SESSION_KEY);
  }
  // The stub only implements the methods exercised by a given test; the cast
  // asserts the shape the SDK context expects. A seeded projection stubs `getMe`
  // so `CapabilityProvider` resolves to `ready`.
  const withTools: StubApiClient = {
    ...refusalReaders,
    listTools: () => Promise.resolve([...HOOK_TOOLS]),
    listToolTags: () => Promise.resolve([...HOOK_TOOL_TAGS]),
    ...client,
  };
  const apiClient =
    projection !== undefined
      ? ({ ...withTools, getMe: () => Promise.resolve(projection) } as ApiClient)
      : (withTools as ApiClient);

  // The stack is a `wrapper`, not part of the rendered element: RTL's `rerender`
  // replaces only the element, so a wrapper keeps the providers (and the unit's own
  // state) alive across a re-render with new props.
  const wrapper = ({ children }: { readonly children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={apiClient}>
          <CapabilityProvider>
            <ThemeProvider>
              <NavigationProvider
                value={{
                  navigate,
                  resolvePath: () => '/x',
                  navigatePlugin: vi.fn(),
                  resolvePluginPath: () => '/x',
                }}
              >
                <FailedRefreshBoundary noun="hooks">{children}</FailedRefreshBoundary>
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

/** Build a full `HookParams` from a partial override. The gate strings default
 * to null; the `*_kwargs` maps default to {} (non-nullable in the contract). */
export function hook(overrides: Partial<HookParams> = {}): HookParams {
  return {
    name: 'notify-on-event',
    topic: 'events.created',
    target_kind: 'tool',
    target_name: 'slack.post_message',
    owner: 'alice',
    runs_as: 'svc-events',
    runs_as_fingerprint: 'fp-events',
    enabled: true,
    visibility: 'private',
    shared_with: null,
    transferred_at: null,
    transferred_by: null,
    tool_kwargs: {},
    input: null,
    run_max_attempts: null,
    retry: 'never_reached',
    subject: null,
    condition: null,
    start_expr: null,
    cancel_expr: null,
    resume_expr: null,
    extras_expr: null,
    state_binding: null,
    ...overrides,
  };
}

/** Build a full `TriggerLinkRecord` from a partial override. */
export function triggerLink(overrides: Partial<TriggerLinkRecord> = {}): TriggerLinkRecord {
  return {
    name: 'wall-poster',
    topic: 'events.created',
    // The base projection's own principal, so the owner's acts show.
    owner: 'u-test',
    runs_as: 'svc-events',
    trigger_auth: 'token',
    tool_kwargs: null,
    created_at: '2026-07-22T09:00:00Z',
    expires_at: null,
    token_hash_prefix: 'abc123def456',
    runs_as_fingerprint: 'fp-events',
    require_api_key: false,
    enabled: true,
    visibility: 'private',
    shared_with: null,
    transferred_at: null,
    transferred_by: null,
    ...overrides,
  };
}

/** One api-key payload row for the execution-key picker. */
export function apiKey(overrides: Partial<TokensPayload[number]> = {}): TokensPayload[number] {
  return {
    user_id: 'svc-events',
    description: 'Event service key',
    scopes: ['hooks'],
    // The server nests the mint fingerprint and the owner here; the picker reads both from here.
    policy_data: { key_fingerprint: 'kf-9f2c1d', owner_user_id: 'alice' },
    condition: null,
    principal: null,
    orphaned: false,
    ...overrides,
  };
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

/** A total (admin / gate-off) projection: every surface reachable. */
export function fullProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, admin: true, ...overrides };
}

/** A scoped (non-admin) projection restricted to the given slice. */
export function scopedProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, ...overrides };
}

/** The routes of a role that edits, shares and deletes hooks. */
const HOOK_WRITE_ROUTES: MeProjection['routes'] = [
  { path: apiRoutes.post_api_hooks.path, methods: ['GET', 'POST'] },
  { path: apiRoutes.delete_api_hooks_name.path, methods: ['DELETE'] },
  { path: apiRoutes.post_api_hooks_name_share.path, methods: ['POST'] },
];

const ALICE = { user_id: 'alice', display_name: 'Alice', kind: 'human' } as const;

/** A non-admin key session that writes hooks: the api key `alice-key`, owned by the account `alice`. */
export function keySessionProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    ...baseProjection,
    user_id: 'alice-key',
    owner_user_id: 'alice',
    principal: ALICE,
    routes: HOOK_WRITE_ROUTES,
    ...overrides,
  };
}

/** A non-admin account session that writes hooks: the account `alice` itself, which the key picker cannot offer. */
export function accountSessionProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    ...baseProjection,
    user_id: 'alice',
    owner_user_id: null,
    principal: ALICE,
    routes: HOOK_WRITE_ROUTES,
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

/**
 * Opens a named combobox once its option list has loaded. A picker backed by an
 * async query renders disabled while the query is pending; clicking then lands on
 * an inert control and no listbox opens, so wait for the enabled state the field
 * emits before opening it.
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

/** Choose `tool` in the register form's Tool picker. */
export async function pickTool(
  user: ReturnType<typeof userEvent.setup>,
  tool: string,
): Promise<void> {
  await openSelect(user, 'Tool');
  await user.click(await screen.findByRole('option', { name: tool }));
}

/**
 * The nearest concrete `pointer-events` declaration blocks interaction — walking
 * from `element` up, the first ancestor that declares a real value decides, and
 * `none` there means blocked. This is the exact gate user-event asserts before a
 * pointer interaction, so a control that clears it here cannot then throw.
 */
function pointerEventsBlocked(element: Element): boolean {
  const view = element.ownerDocument.defaultView ?? globalThis;
  for (let el: Element | null = element; el?.ownerDocument; el = el.parentElement) {
    const declared = view.getComputedStyle(el).pointerEvents;
    if (declared && declared !== 'inherit' && declared !== 'unset') {
      return declared === 'none';
    }
  }
  return false;
}

/**
 * Clicks a control once it is truly interactable. A Radix Dialog marks the rest of
 * the page inert the moment it opens — `pointer-events: none` on `document.body` —
 * and re-enables its own panel on a following commit; a click fired in that gap
 * lands on a control that still inherits `pointer-events: none`, which user-event
 * refuses. Awaiting both the enabled state and a cleared pointer-events gate closes
 * that window, so a dialog button clicked right after the dialog opens (or right
 * after a mutation re-enables it) is deterministic rather than timing-dependent.
 */
export async function clickWhenInteractable(
  user: ReturnType<typeof userEvent.setup>,
  element: HTMLElement,
): Promise<void> {
  await waitFor(() => {
    expect(element).toBeEnabled();
    expect(pointerEventsBlocked(element)).toBe(false);
  });
  await user.click(element);
}
