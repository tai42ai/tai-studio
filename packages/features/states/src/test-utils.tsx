/**
 * Test harness for the states feature. `renderWithProviders` wraps the unit under
 * test in the exact provider stack the shell supplies at runtime — a retry-disabled
 * TanStack Query client, the SDK's raw `ApiProvider` (a stub client, passed via
 * `value=`), `ThemeProvider`, `SystemKindsProvider` (so `useFeatureOff('states')`
 * reads a seeded kind-status table), and a `NavigationProvider` whose `navigate` is a
 * spy. Only test dependencies are imported here; no production module is stubbed.
 *
 * A `projection` seeds the capability context to `ready` (a session key is set and
 * `getMe` answers it); with none `getMe` never settles, so the context stays `loading`.
 *
 * Every unit renders under the States screen's line of a failed re-read, as in the shell.
 */
import {
  type ApiClient,
  ApiError,
  type KindStatus,
  type MeProjection,
  type StateListItem,
} from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  FailedRefreshBoundary,
  type NavigationContextValue,
  NavigationProvider,
  SystemKindsProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { flushResizeObservers, setElementOverflow } from '@tai42/studio-sdk/testing';
import { refusalReaders } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, type RenderResult, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, type Mock, vi } from 'vitest';

/** A stub client: only the methods the unit under test calls need to be present. */
export type StubApiClient = Partial<ApiClient>;

export interface RenderWithProvidersResult extends RenderResult {
  readonly navigate: Mock;
  readonly navigatePlugin: Mock;
  readonly queryClient: QueryClient;
}

/** The ownership fields of a state or a template that its owner shares with nobody. */
export const unsharedOwnership = {
  owner: 'u-test',
  owner_display_name: 'Alice',
  enabled: true,
  transferred_by: null,
  transferred_at: null,
  visibility: 'private',
  shared_with: null,
} as const;

/** The ownership fields of a state or a template another person shares with the reader. */
export const sharedByAnother: Pick<StateListItem, keyof typeof unsharedOwnership> = {
  ...unsharedOwnership,
  owner: 'u-bob',
  owner_display_name: 'Bob',
  visibility: 'shared',
  shared_with: ['u-test'],
};

/** The session key `AuthProvider` seeds from, set so `SystemKindsProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

export function renderWithProviders(
  ui: ReactElement,
  {
    client,
    navigate: navigateOverride,
    systemKinds,
    projection,
    resolveHolderLink,
  }: {
    client: StubApiClient;
    navigate?: Mock;
    systemKinds?: readonly KindStatus[];
    projection?: MeProjection;
    resolveHolderLink?: NavigationContextValue['resolveHolderLink'];
  },
): RenderWithProvidersResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const navigate = navigateOverride ?? vi.fn();
  const navigatePlugin = vi.fn();
  // A `systemKinds` table drives the kind-status context to `ready`: seed a session
  // key so `AuthProvider` is authenticated and `SystemKindsProvider` fetches. With no
  // table the context stays `loading` and every feature reads not-off — the shape
  // every pre-gating test expects.
  if (systemKinds !== undefined || projection !== undefined) {
    globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  } else {
    globalThis.sessionStorage.removeItem(SESSION_KEY);
  }
  // The stub only implements the methods exercised by a given test; the cast asserts
  // the shape the SDK context expects.
  const apiClient = {
    ...refusalReaders,
    listPrincipals: () => Promise.resolve([]),
    getMyLimits: () => Promise.resolve({ share_with_everyone: true }),
    ...client,
    ...(systemKinds === undefined
      ? { getSystemKinds: client.getSystemKinds ?? (() => Promise.resolve([])) }
      : { getSystemKinds: () => Promise.resolve([...systemKinds]) }),
    getMe: () =>
      projection === undefined
        ? new Promise<MeProjection>(() => undefined)
        : Promise.resolve(projection),
  } as ApiClient;

  const result = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={apiClient}>
          <SystemKindsProvider>
            <CapabilityProvider>
              <ThemeProvider>
                <NavigationProvider
                  value={{
                    navigate,
                    resolvePath: () => '/x',
                    navigatePlugin,
                    resolvePluginPath: () => '/x',
                    ...(resolveHolderLink === undefined ? {} : { resolveHolderLink }),
                  }}
                >
                  <FailedRefreshBoundary noun="states">{ui}</FailedRefreshBoundary>
                </NavigationProvider>
              </ThemeProvider>
            </CapabilityProvider>
          </SystemKindsProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );

  return { ...result, navigate, navigatePlugin, queryClient };
}

/** A total (admin / gate-off) projection: every surface reachable. */
export function fullProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return {
    access_control_enabled: true,
    user_id: 'u-test',
    owner_user_id: null,
    principal: null,
    admin: true,
    public_resource_id: 'public',
    scopes: [],
    routes: [],
    route_patterns: [],
    sub_mcp: [],
    tools: [],
    mintable: false,
    ...overrides,
  };
}

/** {@link renderWithProviders} for a caller who may use every route, unless `options` says otherwise. */
export function renderWithFullAccess(
  ui: ReactElement,
  options: Parameters<typeof renderWithProviders>[1],
): RenderWithProvidersResult {
  return renderWithProviders(ui, { projection: fullProjection(), ...options });
}

/** The projection of a caller whose grant admits exactly `routes`, each by its method. */
export function grantedProjection(
  ...routes: readonly { readonly method: string; readonly path: string }[]
): MeProjection {
  return fullProjection({
    admin: false,
    routes: routes.map(({ method, path }) => ({ path, methods: [method] })),
  });
}

/** A kind-status row marking `states` OFF, for the feature-disabled gating tests. */
export function statesOffKind(detail = 'No state store is configured.'): KindStatus {
  return { kind: 'states', state: 'off', plugin: null, detail };
}

/** The first hidden file input under `container` (throws if absent — no assertion needed). */
export function fileInput(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (el === null) throw new Error('no file input found');
  return el;
}

/** The last hidden file input under `container` (the template upload sits after the list one). */
export function lastFileInput(container: HTMLElement): HTMLInputElement {
  const els = container.querySelectorAll<HTMLInputElement>('input[type="file"]');
  const el = els[els.length - 1];
  if (el === undefined) throw new Error('no file input found');
  return el;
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

/** A write whose answer waits: `refuse` answers it with the server's refusal. */
export interface HeldWrite {
  readonly write: Mock;
  readonly refuse: () => Promise<void>;
}

export function heldWrite(message = 'the store is locked'): HeldWrite {
  let reject: (error: unknown) => void = () => undefined;
  const write = vi.fn().mockReturnValue(
    new Promise((_resolve, no) => {
      reject = no;
    }),
  );
  return {
    write,
    refuse: () =>
      act(async () => {
        reject(new ApiError(message, 409));
        await Promise.resolve();
      }),
  };
}

/** Presses `confirm` in the open dialog: its `cancelLabel` is held until `held`'s write is answered. */
export async function expectCancelHeld(
  user: ReturnType<typeof userEvent.setup>,
  confirm: string,
  held: HeldWrite,
  cancelLabel = 'Cancel',
): Promise<void> {
  const dialog = within(await screen.findByRole('dialog'));
  const cancel = dialog.getByRole('button', { name: cancelLabel });
  expect(cancel).toBeEnabled();
  await clickWhenInteractable(user, dialog.getByRole('button', { name: confirm }));
  await waitFor(() => {
    expect(held.write).toHaveBeenCalledOnce();
  });
  expect(cancel).toBeDisabled();
  await held.refuse();
  expect(await dialog.findByText('the store is locked')).toBeInTheDocument();
  expect(cancel).toBeEnabled();
}

/** `table` stands in a scroll region of its own, named `name` once the table is wider than it. */
export function expectInScrollRegion(table: HTMLElement, name: string): void {
  const region = table.closest<HTMLElement>('.tai-scroll-region');
  if (region === null) throw new Error(`the ${name} table stands in no scroll region`);
  setElementOverflow(region, true);
  act(() => {
    flushResizeObservers();
  });
  expect(screen.getByRole('region', { name })).toBe(region);
}
