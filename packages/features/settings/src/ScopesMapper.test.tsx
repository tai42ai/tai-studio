import type { DndContextProps, DragEndEvent } from '@dnd-kit/core';
import { type ApiClient, ApiError, type AuthRoute } from '@tai42/api-client';
import type { WriteLineEnds } from '@tai42/studio-sdk';
import { cancelDialog, heldWrite, refocusWindow, unheldLineEnds } from '@tai42/test-support';
import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { authRoutesKey, publicRoutesKey, scopesKey, tokensPayloadKey } from './keys';
import type { ZoneRef } from './ScopeItemChip';
import { ScopesMapper } from './ScopesMapper';
import { decorBorderedControls, renderWithProviders } from './test-utils';

/** The mapper's own end of a drag, called as the drag library calls it. */
const drag = vi.hoisted(() => ({ end: undefined as ((event: DragEndEvent) => void) | undefined }));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...original,
    DndContext: (props: DndContextProps) => {
      drag.end = (event) => {
        props.onDragEnd?.(event);
      };
      return <original.DndContext {...props} />;
    },
  };
});

type Stub = Partial<Record<keyof ApiClient, unknown>>;
function stubClient(methods: Stub): ApiClient {
  return methods as unknown as ApiClient;
}

// The scope mapper reads path/methods/mapped/declared_public; the route catalog's
// feature-tag join fields (tags/summary/action/role_reach) and `declared_public: false`
// default here so a fixture states only what it tests.
type RouteInput = Pick<AuthRoute, 'path' | 'methods' | 'mapped'> & Partial<AuthRoute>;
function routes(...entries: RouteInput[]): AuthRoute[] {
  return entries.map((entry) => ({
    tags: [],
    summary: '',
    action: null,
    declared_public: false,
    role_reach: entry.declared_public === true ? ('public' as const) : null,
    ...entry,
  }));
}

/** A mapper stub: empty catalog/public/sub-MCP unless overridden. */
function mapperStub(overrides: Stub = {}): ApiClient {
  return stubClient({
    listAuthRoutes: vi.fn(() => Promise.resolve([] as AuthRoute[])),
    listPublicRoutes: vi.fn(() => Promise.resolve([] as string[])),
    listSubMcp: vi.fn(() => Promise.resolve({} as Record<string, Record<string, unknown>>)),
    ...overrides,
  });
}

/** A registered sub-MCP mount as `listSubMcp` serves it, at `/app/<slug>` unless overridden. */
function mount(slug: string, mountUrl = `/app/${slug}`) {
  return {
    tools: [],
    transport: 'http',
    mount_url: mountUrl,
    endpoint_url: mountUrl,
    access_pattern: `^${mountUrl}/.*$`,
  };
}

function zoneEl(domId: string): HTMLElement {
  const el = document.querySelector(`[data-zone="${domId}"]`);
  if (el === null) throw new Error(`zone ${domId} not rendered`);
  return el as HTMLElement;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ScopesMapper rendering', () => {
  const scopes = { '/a': 's1', '/b': 's1', '/app/x': 's2' };

  function renderMapper(overrides: Stub = {}, readOnly = false) {
    return renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={scopes}
        readOnly={readOnly}
        publicId="public"
      />,
      {
        client: mapperStub({
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(
              routes(
                { path: '/a', methods: ['GET'], mapped: 's1' },
                { path: '/b', methods: ['GET'], mapped: 's1' },
                { path: '/c', methods: ['POST'], mapped: null },
              ),
            ),
          ),
          listSubMcp: vi.fn(() => Promise.resolve({ x: mount('x'), y: mount('y') })),
          ...overrides,
        }),
      },
    );
  }

  it('groups mapped urls per scope and fills the unassigned bucket with unmapped routes and mounts', async () => {
    renderMapper();
    await screen.findByText('/a');

    const s1 = zoneEl('zone-scope-s1');
    const s2 = zoneEl('zone-scope-s2');
    const unassigned = zoneEl('zone-unassigned');

    expect(within(s1).getByText('/a')).toBeInTheDocument();
    // A chip is a TAG, so it wears the published pair rather than a local copy of
    // the shape — and with it the narrow-viewport wrapping that copy lacked.
    expect(within(s1).getByText('/a').closest('.tai-chip')).toHaveClass('tai-chip-static');
    expect(within(s1).getByText('/b')).toBeInTheDocument();
    expect(within(s2).getByText('/app/x')).toBeInTheDocument();

    // The per-zone header count reflects the chips in each zone.
    expect(within(s1).getByText('2 items')).toBeInTheDocument();
    expect(within(s2).getByText('1 item')).toBeInTheDocument();

    // The unassigned bucket holds EXACTLY the unmapped route (/c) and the
    // undiscovered mount (/app/y) — nothing already mapped.
    expect(within(unassigned).getByText('/c')).toBeInTheDocument();
    expect(within(unassigned).getByText('/app/y')).toBeInTheDocument();
    expect(within(unassigned).queryByText('/app/x')).not.toBeInTheDocument();
    expect(within(unassigned).queryByText('/a')).not.toBeInTheDocument();
  });

  it('never renders a scope zone for the reserved public marker', async () => {
    // A well-behaved backend never lists the marker as a scope, but if one leaks
    // in it must not become a "public" scope zone beside the Public surface.
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1', 'https://pub': 'public' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
        }),
      },
    );
    await screen.findByText('/a');
    expect(zoneEl('zone-scope-s1')).toBeInTheDocument();
    expect(document.querySelector('[data-zone="zone-scope-public"]')).toBeNull();
  });

  it('surfaces an unmapped mount at the URL the server serves it at', async () => {
    renderMapper({
      listSubMcp: vi.fn(() => Promise.resolve({ x: mount('x'), y: mount('y', '/mounted/y') })),
    });
    await screen.findByText('/a');
    const unassigned = zoneEl('zone-unassigned');
    expect(within(unassigned).getByText('/mounted/y')).toBeInTheDocument();
    expect(within(unassigned).queryByText('/app/y')).not.toBeInTheDocument();
  });

  it('reads an operator-set public marker', async () => {
    // The deployment renamed its public marker to `open`: a stray `open` entry in the
    // scope map is the Public surface, never a scope zone, and the Public zone renders.
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1', 'https://pub': 'open' }}
        readOnly={false}
        publicId="open"
      />,
      {
        client: mapperStub({
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
          listPublicRoutes: vi.fn(() => Promise.resolve(['/health'])),
        }),
      },
    );
    await screen.findByText('/health');
    expect(within(zoneEl('zone-public')).getByText('/health')).toBeInTheDocument();
    expect(document.querySelector('[data-zone="zone-scope-open"]')).toBeNull();
    expect(zoneEl('zone-scope-s1')).toBeInTheDocument();
  });

  it('shows a declared-public route as public and never offers it as an Unassigned chip', async () => {
    renderMapper({
      listAuthRoutes: vi.fn(() =>
        Promise.resolve(
          routes(
            { path: '/a', methods: ['GET'], mapped: 's1' },
            { path: '/c', methods: ['POST'], mapped: null },
            { path: '/health', methods: ['GET'], mapped: null, declared_public: true },
          ),
        ),
      ),
    });
    await screen.findByText('/c');

    // Not in the Unassigned bucket, where a chip is something to drag onto a scope.
    expect(within(zoneEl('zone-unassigned')).queryByText('/health')).not.toBeInTheDocument();
    // Listed among the routes public by declaration, with the reason, and not draggable.
    const declared = screen.getByRole('group', { name: 'Routes public by declaration, 1 item' });
    expect(within(declared).getByText('/health')).toBeInTheDocument();
    expect(within(declared).queryByRole('button')).not.toBeInTheDocument();
    expect(
      within(declared).getByText(
        'Declared public where they are registered: served without API-key authentication, whatever scope or pin they are given.',
      ),
    ).toBeInTheDocument();
  });

  it('renders no declared-public group when no route is declared public', async () => {
    renderMapper();
    await screen.findByText('/c');
    expect(screen.queryByRole('group', { name: /Routes public by declaration/ })).toBeNull();
  });

  it('renders public-pinned urls in the Public zone only', async () => {
    renderMapper({ listPublicRoutes: vi.fn(() => Promise.resolve(['/health'])) });
    await screen.findByText('/health');

    const publicZone = zoneEl('zone-public');
    expect(within(publicZone).getByText('/health')).toBeInTheDocument();
    expect(within(zoneEl('zone-unassigned')).queryByText('/health')).not.toBeInTheDocument();
    expect(within(zoneEl('zone-scope-s1')).queryByText('/health')).not.toBeInTheDocument();
  });

  it('hides every mutation affordance in readOnly mode', async () => {
    renderMapper({ listPublicRoutes: vi.fn(() => Promise.resolve(['/health'])) }, true);

    await screen.findByText('/a');
    expect(screen.queryByRole('button', { name: 'Add scope' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete scope s1' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Add route to s1')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove URL /a' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unpin /health' })).not.toBeInTheDocument();
  });

  it.each([
    ['invites to create one', false, 1],
    ['invites to nothing where the mapper is read-only', true, 0],
  ])('a mapper with no scope %s', async (_name, readOnly, invitations) => {
    renderWithProviders(
      <ScopesMapper lineEnds={unheldLineEnds} scopes={{}} readOnly={readOnly} publicId="public" />,
      { client: mapperStub() },
    );
    expect(await screen.findByText('No scopes')).toBeInTheDocument();
    expect(
      screen.queryAllByText('Create a scope, then drag routes onto it to map them.'),
    ).toHaveLength(invitations);
    expect(screen.queryAllByRole('button', { name: 'Add scope' })).toHaveLength(invitations);
  });

  it('draws the chip remove control with the contrast-safe border, never the decorative one', async () => {
    // `tokens.css`: the decorative border sits below 3:1 and may never be a
    // control's only boundary. Derived over the whole rendered mapper.
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub(),
      },
    );

    await screen.findByText('/a');
    expect(decorBorderedControls(document.body)).toEqual([]);
  });
});

describe('ScopesMapper create-scope', () => {
  function renderMapper(overrides: Stub = {}) {
    return renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
          ...overrides,
        }),
      },
    );
  }

  it('rejects the served public marker as a scope name, naming it', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="open"
      />,
      {
        client: mapperStub({
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
        }),
      },
    );
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('New scope name'), 'open');
    await user.click(screen.getByRole('button', { name: 'Add scope' }));

    expect(
      await screen.findByText(
        '“open” is the reserved public marker, not a scope. Use the Public zone.',
      ),
    ).toBeInTheDocument();
  });

  it("keeps a pending scope over a failed re-read of the routes, said on the screen's line", async () => {
    const user = userEvent.setup();
    let down = false;
    renderMapper({
      listAuthRoutes: vi.fn(() =>
        down
          ? Promise.reject(new ApiError('routes down', 502))
          : Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
      ),
    });
    await screen.findByText('/a');
    await user.type(screen.getByLabelText('New scope name'), 'ops');
    await user.click(screen.getByRole('button', { name: 'Add scope' }));
    expect(await screen.findByText('Saved when the first item is assigned.')).toBeInTheDocument();
    down = true;
    refocusWindow();
    expect(await screen.findByText('Could not refresh settings: routes down')).toBeInTheDocument();
    expect(screen.getByText('Saved when the first item is assigned.')).toBeInTheDocument();
    expect(screen.getByText('/a')).toBeInTheDocument();
  });

  it('rejects a duplicate scope name', async () => {
    const user = userEvent.setup();
    renderMapper();
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('New scope name'), 's1');
    await user.click(screen.getByRole('button', { name: 'Add scope' }));

    expect(await screen.findByText(/already exists/)).toBeInTheDocument();
  });

  it('adds a pending scope, then persists it on the first assignment', async () => {
    const user = userEvent.setup();
    const addUrlToScope = vi
      .fn()
      .mockResolvedValue({ scope_id: 'ops', url: '/ops', emptied_scope: null, rewritten_keys: 0 });
    renderMapper({ addUrlToScope });
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('New scope name'), 'ops');
    await user.click(screen.getByRole('button', { name: 'Add scope' }));

    // The pending zone appears with its persist-on-assign note.
    expect(await screen.findByText('Saved when the first item is assigned.')).toBeInTheDocument();

    // Assigning the first route persists it…
    await user.type(screen.getByLabelText('Add route to ops'), '/ops');
    await user.click(within(zoneEl('zone-scope-ops')).getByRole('button', { name: 'Add route' }));
    await waitFor(() => {
      expect(addUrlToScope).toHaveBeenCalledWith({ scope_id: 'ops', url: '/ops' });
    });
    // …and the scope leaves the pending set.
    await waitFor(() => {
      expect(screen.queryByText('Saved when the first item is assigned.')).not.toBeInTheDocument();
    });
  });
});

describe('ScopesMapper add-route row', () => {
  function renderMapper(overrides: Stub = {}) {
    return renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
          ...overrides,
        }),
      },
    );
  }

  it('validates the leading slash', async () => {
    const user = userEvent.setup();
    const addUrlToScope = vi.fn();
    renderMapper({ addUrlToScope });
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('Add route to s1'), 'noslash');
    await user.click(within(zoneEl('zone-scope-s1')).getByRole('button', { name: 'Add route' }));

    expect(await screen.findByText(/must start with/)).toBeInTheDocument();
    expect(addUrlToScope).not.toHaveBeenCalled();
  });

  it('sends a pattern when the dynamic-pattern toggle is on', async () => {
    const user = userEvent.setup();
    const addUrlToScope = vi
      .fn()
      .mockResolvedValue({ scope_id: 's1', url: '/x', emptied_scope: null, rewritten_keys: 0 });
    renderMapper({ addUrlToScope });
    await screen.findByText('/a');

    const s1 = zoneEl('zone-scope-s1');
    await user.type(within(s1).getByLabelText('Add route to s1'), '/x');
    await user.click(within(s1).getByRole('checkbox', { name: 'Dynamic pattern' }));
    await user.type(within(s1).getByLabelText('Pattern (regex) for route added to s1'), '^/x/.*$');
    await user.click(within(s1).getByRole('button', { name: 'Add route' }));

    await waitFor(() => {
      expect(addUrlToScope).toHaveBeenCalledWith({
        scope_id: 's1',
        url: '/x',
        pattern: '^/x/.*$',
      });
    });
  });

  it('names every disambiguated control with the words its own label shows (WCAG 2.5.3)', async () => {
    // A `Field`'s `<label for>` is what the operator READS; an `aria-label` on the
    // child REPLACES it as the accessible name. Where a scope-disambiguated name is
    // needed, that name must still carry the visible label's words, or speech input
    // ("Pattern") reaches nothing. Derived over the rendered zone rather than a list
    // of call sites, so a control added later is judged by the same rule.
    const user = userEvent.setup();
    renderMapper({});
    await screen.findByText('/a');

    const s1 = zoneEl('zone-scope-s1');
    await user.click(within(s1).getByRole('checkbox', { name: 'Dynamic pattern' }));

    const pairs = [...s1.querySelectorAll<HTMLElement>('[aria-label][id]')]
      .map((node) => ({
        node,
        visible: s1.querySelector<HTMLLabelElement>(`label[for="${node.id}"]`)?.textContent,
        name: node.getAttribute('aria-label') ?? '',
      }))
      .filter(
        (pair): pair is { node: HTMLElement; visible: string; name: string } =>
          typeof pair.visible === 'string',
      );

    // The gate is only as good as what it looks at: an empty list would pass.
    expect(pairs.map((pair) => pair.visible).sort()).toEqual(['Add route', 'Pattern (regex)']);
    expect(
      pairs.filter((pair) => !pair.name.includes(pair.visible)).map((pair) => pair.name),
    ).toEqual([]);
  });

  it('surfaces a 4xx from the assignment VERBATIM in the error strip', async () => {
    const user = userEvent.setup();
    const addUrlToScope = vi.fn().mockRejectedValue(new ApiError('scope_id must be a string', 400));
    renderMapper({ addUrlToScope });
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('Add route to s1'), '/x');
    await user.click(within(zoneEl('zone-scope-s1')).getByRole('button', { name: 'Add route' }));

    expect(await screen.findByText('scope_id must be a string')).toBeInTheDocument();
  });

  it('after a refused add, an add the row blocks shows the slash error, and the refusal nowhere', async () => {
    const user = userEvent.setup();
    const refusal = 'scope_id must be a string';
    const addUrlToScope = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    renderMapper({ addUrlToScope });
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('Add route to s1'), '/x');
    await user.click(within(zoneEl('zone-scope-s1')).getByRole('button', { name: 'Add route' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Add route to s1'));
    await user.type(screen.getByLabelText('Add route to s1'), 'noslash');
    await user.click(within(zoneEl('zone-scope-s1')).getByRole('button', { name: 'Add route' }));

    expect(await screen.findByText(/must start with/)).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(addUrlToScope).toHaveBeenCalledOnce();
  });

  it('reads the route lists and the API keys again after a map', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const addUrlToScope = vi
      .fn()
      .mockResolvedValue({ scope_id: 's1', url: '/x', emptied_scope: null, rewritten_keys: 0 });
    renderMapper({ addUrlToScope });
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('Add route to s1'), '/x');
    await user.click(within(zoneEl('zone-scope-s1')).getByRole('button', { name: 'Add route' }));
    await waitFor(() => {
      expect(addUrlToScope).toHaveBeenCalled();
    });

    const invalidated = spy.mock.calls.map((call) => call[0]?.queryKey);
    expect(invalidated).toContainEqual(scopesKey);
    expect(invalidated).toContainEqual(authRoutesKey);
    expect(invalidated).toContainEqual(publicRoutesKey);
    expect(invalidated).toContainEqual(tokensPayloadKey);
  });

  it('reads the route lists and the API keys again after a refused map, which may stand', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const addUrlToScope = vi.fn().mockRejectedValue(new ApiError('bad gateway', 502));
    renderMapper({ addUrlToScope });
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('Add route to s1'), '/x');
    await user.click(within(zoneEl('zone-scope-s1')).getByRole('button', { name: 'Add route' }));

    expect(await screen.findByText('bad gateway')).toBeInTheDocument();
    expect(spy.mock.calls.map((call) => call[0]?.queryKey)).toEqual([
      scopesKey,
      authRoutesKey,
      publicRoutesKey,
      tokensPayloadKey,
    ]);
  });
});

describe('ScopesMapper: a write that takes the last address of a scope', () => {
  const LINE = "Scope 's1' has no address left and was removed from 2 key(s).";
  const EMPTIED = { url: '/a', emptied_scope: 's1', rewritten_keys: 2 };
  const EMPTIED_NONE = { url: '/a', emptied_scope: null, rewritten_keys: 0 };

  async function renderMapper(methods: Stub) {
    const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    renderWithProviders(
      <ScopesMapper
        lineEnds={lineEnds}
        scopes={{ '/a': 's1', '/b': 's2' }}
        readOnly={false}
        publicId="public"
      />,
      { client: mapperStub(methods) },
    );
    await screen.findByText('/a');
    return { lineEnds, invalidate };
  }

  /** Drop the chip of `/a`, from `s1`, on `zone`. */
  function drop(zone: ZoneRef): void {
    act(() => {
      drag.end?.({
        active: {
          data: {
            current: {
              url: '/a',
              itemType: 'route',
              accessPattern: null,
              origin: { kind: 'scope', scopeId: 's1' },
              methods: [],
            },
          },
        },
        over: { data: { current: { zone } } },
      } as unknown as DragEndEvent);
    });
  }

  const ACTS: readonly [string, 'addUrlToScope' | 'pinRoutePublic', string, () => Promise<void>][] =
    [
      [
        'a drop on a scope',
        'addUrlToScope',
        'assign URL',
        () => {
          drop({ kind: 'scope', scopeId: 's2' });
          return Promise.resolve();
        },
      ],
      [
        'an "Add route"',
        'addUrlToScope',
        'assign URL',
        async () => {
          const user = userEvent.setup();
          await user.type(screen.getByLabelText('Add route to s2'), '/a');
          await user.click(
            within(zoneEl('zone-scope-s2')).getByRole('button', { name: 'Add route' }),
          );
        },
      ],
      [
        'a confirmed pin',
        'pinRoutePublic',
        'pin route public',
        async () => {
          drop({ kind: 'public' });
          await userEvent.click(await screen.findByRole('button', { name: 'Pin public' }));
        },
      ],
    ];

  it('moves a dropped chip to its new scope with the pattern its url holds', async () => {
    const addUrlToScope = vi.fn().mockResolvedValue(EMPTIED_NONE);
    await renderMapper({ addUrlToScope });
    drop({ kind: 'scope', scopeId: 's2' });
    await waitFor(() => {
      expect(addUrlToScope).toHaveBeenCalledWith({
        scope_id: 's2',
        url: '/a',
        keep_pattern: true,
      });
    });
  });

  it('pins a dropped chip public with the pattern its url holds', async () => {
    const pinRoutePublic = vi.fn().mockResolvedValue(EMPTIED_NONE);
    await renderMapper({ pinRoutePublic });
    drop({ kind: 'public' });
    await userEvent.click(await screen.findByRole('button', { name: 'Pin public' }));
    await waitFor(() => {
      expect(pinRoutePublic).toHaveBeenCalledWith({ url: '/a', keep_pattern: true });
    });
  });

  it.each(ACTS)(
    "says it on the page's line after %s, and reads the API keys again",
    async (_act, method, scope, send) => {
      const { lineEnds, invalidate } = await renderMapper({
        [method]: vi.fn().mockResolvedValue(EMPTIED),
      });
      await send();
      await waitFor(() => {
        expect(lineEnds.noted.mock.calls).toEqual([[{ scope, lines: [LINE] }]]);
      });
      await waitFor(() => {
        expect(invalidate.mock.calls.map((call) => call[0]?.queryKey)).toContainEqual(
          tokensPayloadKey,
        );
      });
    },
  );

  it.each(ACTS)('says nothing after %s that emptied none', async (_act, method, _scope, send) => {
    const { lineEnds, invalidate } = await renderMapper({
      [method]: vi.fn().mockResolvedValue(EMPTIED_NONE),
    });
    await send();
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalled();
    });
    expect(lineEnds.noted).not.toHaveBeenCalled();
  });

  it('says nothing after the removal its dialog warned of', async () => {
    const { lineEnds, invalidate } = await renderMapper({
      removeUrlFromScope: vi.fn().mockResolvedValue(EMPTIED),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Remove URL /a' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove URL' }));
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalled();
    });
    expect(lineEnds.noted).not.toHaveBeenCalled();
  });

  it("keeps a dropped chip's refused pattern in the strip", async () => {
    const refusal = "pattern '(' does not compile: missing )";
    await renderMapper({
      addUrlToScope: vi
        .fn()
        .mockRejectedValue(
          new ApiError(refusal, 400, undefined, undefined, { error: refusal, field: 'pattern' }),
        ),
    });
    drop({ kind: 'scope', scopeId: 's2' });
    expect(await screen.findByText(refusal)).toBeInTheDocument();
  });
});

describe('ScopesMapper remove/delete', () => {
  it('reads the route lists and the token payloads again after a refused removal, which may stand', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1', '/b': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          removeUrlFromScope: vi.fn().mockRejectedValue(new ApiError('bad gateway', 502)),
        }),
      },
    );
    await user.click(await screen.findByRole('button', { name: 'Remove URL /a' }));

    expect(await screen.findByText('bad gateway')).toBeInTheDocument();
    expect(spy.mock.calls.map((call) => call[0]?.queryKey)).toEqual([
      scopesKey,
      authRoutesKey,
      publicRoutesKey,
      tokensPayloadKey,
    ]);
  });

  it('removes a non-last url without a confirm and invalidates the token payloads', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const removeUrlFromScope = vi
      .fn()
      .mockResolvedValue({ url: '/a', emptied_scope: null, rewritten_keys: 0 });
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1', '/b': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          removeUrlFromScope,
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(
              routes(
                { path: '/a', methods: ['GET'], mapped: 's1' },
                { path: '/b', methods: ['GET'], mapped: 's1' },
              ),
            ),
          ),
        }),
      },
    );
    await screen.findByText('/a');

    await user.click(screen.getByRole('button', { name: 'Remove URL /a' }));
    await waitFor(() => {
      expect(removeUrlFromScope).toHaveBeenCalledWith({ url: '/a' });
    });
    // Unmapping a url cascades key policies, so the token payloads refetch too.
    await waitFor(() => {
      const invalidated = spy.mock.calls.map((call) => call[0]?.queryKey);
      expect(invalidated).toContainEqual(tokensPayloadKey);
    });
  });

  it('after a refused add, a successful remove leaves the refusal nowhere', async () => {
    const user = userEvent.setup();
    const refusal = 'scope_id must be a string';
    const addUrlToScope = vi.fn().mockRejectedValue(new ApiError(refusal, 400));
    const removeUrlFromScope = vi
      .fn()
      .mockResolvedValue({ url: '/a', emptied_scope: null, rewritten_keys: 0 });
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1', '/b': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          addUrlToScope,
          removeUrlFromScope,
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(
              routes(
                { path: '/a', methods: ['GET'], mapped: 's1' },
                { path: '/b', methods: ['GET'], mapped: 's1' },
              ),
            ),
          ),
        }),
      },
    );
    await screen.findByText('/a');

    await user.type(screen.getByLabelText('Add route to s1'), '/x');
    await user.click(within(zoneEl('zone-scope-s1')).getByRole('button', { name: 'Add route' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove URL /a' }));
    await waitFor(() => {
      expect(removeUrlFromScope).toHaveBeenCalledWith({ url: '/a' });
    });
    await waitFor(() => {
      expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    });
  });

  it('confirms removing the last url of a scope before unmapping it', async () => {
    const user = userEvent.setup();
    const removeUrlFromScope = vi
      .fn()
      .mockResolvedValue({ url: '/a', emptied_scope: null, rewritten_keys: 0 });
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          removeUrlFromScope,
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
        }),
      },
    );
    await screen.findByText('/a');

    await user.click(screen.getByRole('button', { name: 'Remove URL /a' }));
    // A confirm dialog naming the cascade appears first.
    expect(await screen.findByText(/last URL of scope/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove URL' }));
    await waitFor(() => {
      expect(removeUrlFromScope).toHaveBeenCalledWith({ url: '/a' });
    });
  });

  it('deletes a scope after confirming and invalidates the token payloads too', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const removeScope = vi.fn().mockResolvedValue({ scope_id: 's1', rewritten_keys: 2 });
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          removeScope,
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
        }),
      },
    );
    await screen.findByText('/a');

    await user.click(screen.getByRole('button', { name: 'Delete scope s1' }));
    expect(await screen.findByText(/removes the scope from every API key/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete scope' }));
    await waitFor(() => {
      expect(removeScope).toHaveBeenCalledWith('s1');
    });

    const invalidated = spy.mock.calls.map((call) => call[0]?.queryKey);
    expect(invalidated).toContainEqual(tokensPayloadKey);
  });
});

describe('ScopesMapper public surface interactions', () => {
  it('opens the unpin confirm from a public chip and unpins verbatim on 404', async () => {
    const user = userEvent.setup();
    const unpinPublicRoute = vi
      .fn()
      .mockRejectedValue(new ApiError("url is not pinned public: '/health'", 404));
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          unpinPublicRoute,
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
          listPublicRoutes: vi.fn(() => Promise.resolve(['/health'])),
        }),
      },
    );
    await screen.findByText('/health');

    await user.click(screen.getByRole('button', { name: 'Unpin /health' }));
    await user.click(screen.getByRole('button', { name: 'Unpin' }));
    expect(await screen.findByText("url is not pinned public: '/health'")).toBeInTheDocument();
  });

  function renderPinned(overrides: Stub, lineEnds: WriteLineEnds = unheldLineEnds) {
    renderWithProviders(
      <ScopesMapper
        lineEnds={lineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      {
        client: mapperStub({
          listAuthRoutes: vi.fn(() =>
            Promise.resolve(routes({ path: '/a', methods: ['GET'], mapped: 's1' })),
          ),
          listPublicRoutes: vi.fn(() => Promise.resolve(['/health'])),
          ...overrides,
        }),
      },
    );
  }

  it('leaves the confirm opened since where a cancelled one lands', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const unpin = heldWrite();
    renderPinned({ unpinPublicRoute: unpin.write });
    await user.click(await screen.findByRole('button', { name: 'Unpin /health' }));
    await user.click(screen.getByRole('button', { name: 'Unpin' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: 'Delete scope s1' }));

    await unpin.land({});
    expect(screen.getByRole('dialog', { name: 'Delete scope' })).toBeInTheDocument();
  });

  it("tells the page's line the refusal of a cancelled confirm, and the next act it opens", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const unpin = heldWrite();
    const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
    renderPinned({ unpinPublicRoute: unpin.write }, lineEnds);
    await user.click(await screen.findByRole('button', { name: 'Unpin /health' }));
    expect(lineEnds.opened).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Unpin' }));
    await cancelDialog(screen.getByRole('dialog'));

    const error = new ApiError('route store is read-only', 409);
    await unpin.refuse(error);
    expect(lineEnds.failed.mock.calls).toEqual([
      [{ error, scope: 'unpin public route', about: 'unpin /health' }],
    ]);
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Delete scope s1' }));
    expect(lineEnds.opened).toHaveBeenCalledTimes(2);
  });
});
