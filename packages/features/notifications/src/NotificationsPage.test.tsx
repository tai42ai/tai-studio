import type { ApiClient, MeProjection } from '@tai42/api-client';
import { servedConstants } from '@tai42/api-client';
import {
  ApiProvider,
  AuthProvider,
  CapabilityProvider,
  NavigationProvider,
  ThemeProvider,
} from '@tai42/studio-sdk';
import { refocusWindow } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { NotificationsPage } from './NotificationsPage';

/** The session key `AuthProvider` seeds from, set so `CapabilityProvider` fetches. */
const SESSION_KEY = 'tai-studio.apiKey';

/**
 * Wrap UI in the full provider stack a feature page expects at runtime: a
 * retry-disabled QueryClient (so an error state lands on the first rejection
 * instead of after silent retries), the auth + capability contexts the page
 * projects on, the raw `ApiProvider` fed the stub client, the theme context the DS
 * reads, and a stub NavigationProvider. A `projection` drives the capability
 * context to `ready`; without one it stays `loading` and the page renders
 * unfiltered.
 */
function renderWithProviders(
  ui: ReactElement,
  {
    client,
    projection,
    getMe,
  }: {
    client: ApiClient;
    projection?: MeProjection;
    // A controllable `getMe`, for a test that must observe the projection RESOLVING.
    // Supersedes `projection`; supplying either authenticates the session.
    getMe?: ApiClient['getMe'];
  },
): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (projection !== undefined || getMe !== undefined) {
    globalThis.sessionStorage.setItem(SESSION_KEY, 'sk-test');
  } else {
    globalThis.sessionStorage.removeItem(SESSION_KEY);
  }
  const resolveMe =
    getMe ?? (projection !== undefined ? () => Promise.resolve(projection) : undefined);
  const apiClient = resolveMe !== undefined ? { ...client, getMe: resolveMe } : client;
  const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ApiProvider value={apiClient}>
          <CapabilityProvider>
            <ThemeProvider>
              <NavigationProvider
                value={{
                  navigate: vi.fn(),
                  resolvePath: () => '/x',
                  navigatePlugin: vi.fn(),
                  resolvePluginPath: () => '/x',
                }}
              >
                {children}
              </NavigationProvider>
            </ThemeProvider>
          </CapabilityProvider>
        </ApiProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  render(ui, { wrapper });
}

/**
 * A stub client exposing only what the page consumes: the notifications endpoint
 * and the `baseUrl` the media renderer reads (`''` == same-origin deployment).
 */
function stubClient(listNotifications: ApiClient['listNotifications']): ApiClient {
  return { listNotifications, baseUrl: '', constants: servedConstants } as unknown as ApiClient;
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

/** A total (admin) projection: every surface reachable. */
function fullProjection(): MeProjection {
  return { ...baseProjection, admin: true };
}

/** A scoped (non-admin) projection restricted to the given slice. */
function scopedProjection(overrides: Partial<MeProjection> = {}): MeProjection {
  return { ...baseProjection, ...overrides };
}

/** A hand-resolved projection promise, so a test can drive `getMe` past a barrier. */
function deferredProjection(): {
  promise: Promise<MeProjection>;
  resolve: (projection: MeProjection) => void;
} {
  let resolve!: (projection: MeProjection) => void;
  const promise = new Promise<MeProjection>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const record = {
  id: 'n1',
  message: 'Backup completed',
  recipient: 'ops',
  audience: null,
  media: null,
  template: null,
  options: null,
  created_at: '2026-07-11T00:00:00Z',
};

describe('NotificationsPage', () => {
  it('renders a card per notification, newest-first as served', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          record,
          {
            ...record,
            id: 'n2',
            message: 'Disk low',
            recipient: null,
            created_at: '2026-07-10T00:00:00Z',
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const list = await screen.findByTestId('notifications-list');
    const cards = within(list).getAllByTestId('notification-card');
    expect(cards).toHaveLength(2);
    // Served order is preserved (newest-first is the server's contract).
    expect(cards[0]).toHaveAttribute('data-notification-id', 'n1');
    expect(cards[1]).toHaveAttribute('data-notification-id', 'n2');
    expect(within(list).getByText('Backup completed')).toBeInTheDocument();
    expect(within(list).getByText('Disk low')).toBeInTheDocument();
    expect(within(list).getByText('Recipient: ops')).toBeInTheDocument();
  });

  it("keeps the cards over a failed re-read, said on the page's line under its header", async () => {
    const client = stubClient(
      vi
        .fn()
        .mockResolvedValueOnce({ notifications: [record] })
        .mockRejectedValue(new Error('feed down')),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });
    const list = await screen.findByTestId('notifications-list');
    expect(within(list).getByText('Backup completed')).toBeInTheDocument();
    refocusWindow();
    const line = await screen.findByText('Could not refresh notifications: feed down');
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Backup completed')).toBeInTheDocument();
  });

  it('renders the full rich shape: an inline image, a link, options and audience', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          {
            ...record,
            id: 'rich',
            message: 'Release shipped',
            recipient: null,
            audience: 'u-42',
            media: [
              { kind: 'image', url: 'https://cdn.example.com/ship.png', caption: 'The ship' },
              { kind: 'link', url: 'https://example.com/notes', caption: 'Release notes' },
            ],
            options: [
              { kind: 'reply', id: null, text: 'Acknowledge', description: null },
              { kind: 'link', label: 'Snooze', url: 'https://example.com/snooze' },
            ],
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const card = await screen.findByTestId('notification-card');
    // The image renders as a real <img> with its caption as alt text.
    const image = within(card).getByRole('img', { name: 'The ship' });
    expect(image).toHaveAttribute('src', 'https://cdn.example.com/ship.png');
    // The link renders through the safe external-link button, labelled by its caption.
    expect(within(card).getByText('Release notes')).toBeInTheDocument();
    // A reply renders as an inert chip, a link opens its address.
    const options = within(card).getByTestId('notification-options');
    expect(within(options).getByText('Acknowledge')).toBeInTheDocument();
    expect(within(options).queryByRole('button')).toBeNull();
    expect(within(options).getByRole('link', { name: 'Snooze' })).toHaveAttribute(
      'href',
      'https://example.com/snooze',
    );
    // The addressed identity shows in the metadata.
    expect(within(card).getByText('Audience: u-42')).toBeInTheDocument();
  });

  /** The one card of a feed holding `fields` over the plain record. */
  async function cardOf(fields: object): Promise<HTMLElement> {
    const client = stubClient(
      vi.fn().mockResolvedValue({ notifications: [{ ...record, ...fields }] }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });
    return screen.findByTestId('notification-card');
  }

  it('keeps a link option whose address is not trusted as text', async () => {
    const card = await cardOf({
      options: [{ kind: 'link', label: 'Open report', url: 'javascript:alert(1)' }],
    });
    expect(within(card).getByText('Open report')).toBeInTheDocument();
    expect(within(card).queryByRole('link')).toBeNull();
  });

  it('draws the header above the message, and the footer under the options', async () => {
    const card = await cardOf({
      message: 'Pick a slot',
      header: { kind: 'image', url: 'https://cdn.example.com/top.png', caption: 'Banner' },
      options: [{ kind: 'reply', text: 'Morning' }],
      footer: 'Reply by Friday',
    });
    const banner = within(card).getByRole('img', { name: 'Banner' });
    const message = within(card).getByText('Pick a slot');
    const option = within(card).getByText('Morning');
    const footer = within(card).getByText('Reply by Friday');
    for (const [above, below] of [
      [banner, message],
      [message, option],
      [option, footer],
    ] as const) {
      expect(above.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('draws a location that came with no text: its name, address and coordinates', async () => {
    const card = await cardOf({
      message: '',
      location: { latitude: 48.8584, longitude: 2.2945, name: 'Tower', address: '5 Example Ave' },
    });
    const location = within(card).getByTestId('notification-location');
    expect(within(location).getByText('Tower')).toBeInTheDocument();
    expect(within(location).getByText('5 Example Ave')).toBeInTheDocument();
    expect(within(location).getByText('48.8584, 2.2945')).toBeInTheDocument();
    expect(card.querySelector('p')).toBeNull();
  });

  it('draws the option sections: each title over its rows and their descriptions', async () => {
    const card = await cardOf({
      sections: [
        { title: 'Today', rows: [{ kind: 'reply', text: 'Noon', description: 'Half an hour' }] },
        { title: 'Tomorrow', rows: [{ kind: 'reply', text: 'Nine', description: null }] },
      ],
    });
    const today = within(card).getByRole('list', { name: 'Today' });
    expect(within(today).getByText('Noon')).toBeInTheDocument();
    expect(within(today).getByText('Half an hour')).toBeInTheDocument();
    expect(
      within(within(card).getByRole('list', { name: 'Tomorrow' })).getByText('Nine'),
    ).toBeInTheDocument();
  });

  const STORED = `/api/interactions/media/${'A'.repeat(43)}`;

  it('opens a stored document by its file name', async () => {
    const card = await cardOf({
      media: [{ kind: 'document', url: STORED, filename: 'report.pdf', caption: 'The report' }],
    });
    expect(within(card).getByRole('link', { name: 'report.pdf' })).toHaveAttribute('href', STORED);
  });

  it.each(['audio', 'video'])(
    'plays a stored %s, and says one that fails to load',
    async (kind) => {
      const card = await cardOf({ media: [{ kind, url: STORED, caption: 'Recording' }] });
      const player = within(card).getByLabelText('Recording');
      expect(player.tagName.toLowerCase()).toBe(kind);
      expect(player).toHaveAttribute('src', STORED);
      fireEvent.error(player);
      const failed = await within(card).findByTestId('notification-media-failed');
      expect(failed).toHaveTextContent('Media item 1 failed to load.');
      expect(within(card).queryByLabelText('Recording')).toBeNull();
    },
  );

  it.each(['audio', 'video'])('links a remote %s, which the player does not load', async (kind) => {
    const url = `https://cdn.example.com/clip-${kind}`;
    const card = await cardOf({ media: [{ kind, url, caption: 'Clip' }] });
    expect(within(card).getByRole('link', { name: 'Clip' })).toHaveAttribute('href', url);
  });

  it.each(['document', 'audio', 'video'])(
    'never makes a %s of an untrusted address live',
    async (kind) => {
      const card = await cardOf({ media: [{ kind, url: 'javascript:alert(1)' }] });
      expect(within(card).getByText('javascript:alert(1)')).toBeInTheDocument();
      expect(within(card).queryByRole('link')).toBeNull();
      expect(card.querySelector('audio, video')).toBeNull();
    },
  );

  it('renders an inline data:image (the sink stores media raw)', async () => {
    const dataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCA';
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          { ...record, id: 'd', media: [{ kind: 'image', url: dataUri, caption: 'inline' }] },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const image = await screen.findByRole('img', { name: 'inline' });
    expect(image).toHaveAttribute('src', dataUri);
    expect(screen.queryByTestId('media-item-blocked')).not.toBeInTheDocument();
  });

  it('blocks a disallowed image scheme loudly, never as a live src', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          {
            ...record,
            id: 'b',
            media: [{ kind: 'image', url: 'http://insecure.example/x.png', caption: 'nope' }],
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const blocked = await screen.findByTestId('media-item-blocked');
    expect(within(blocked).getByText('http://insecure.example/x.png')).toBeInTheDocument();
    // The blocked url is escaped text, never an image element.
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it.each([
    ['a non-image data uri', 'data:text/html,<script>1</script>'],
    ['a javascript url', 'javascript:alert(1)'],
  ])('blocks %s loudly, never as a live src', async (_label, url) => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [{ ...record, id: 'b', media: [{ kind: 'image', url, caption: 'nope' }] }],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const blocked = await screen.findByTestId('media-item-blocked');
    expect(within(blocked).getByText(url)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows a loud per-item notice for a malformed media item without dropping the record', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          {
            ...record,
            id: 'm',
            message: 'Still visible',
            media: [{ kind: 'image' }, { kind: 'link', url: 'https://ok.example', caption: 'ok' }],
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    expect(await screen.findByTestId('notification-media-malformed')).toBeInTheDocument();
    // The record itself — and its good item — still render.
    expect(screen.getByText('Still visible')).toBeInTheDocument();
    expect(screen.getByText('ok')).toBeInTheDocument();
  });

  it('replaces an image that fails to load with the loud failure notice', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          {
            ...record,
            id: 'f',
            media: [{ kind: 'image', url: 'https://cdn.example/gone.png', caption: 'gone' }],
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const image = await screen.findByRole('img', { name: 'gone' });
    fireEvent.error(image);

    const failed = await screen.findByTestId('media-image-error');
    expect(within(failed).getByText('Image failed to load')).toBeInTheDocument();
    expect(within(failed).getByText('https://cdn.example/gone.png')).toBeInTheDocument();
    // The broken element is gone — the notice replaces it, loudly.
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('admits a served-media url, defaults captions, and keeps a raw unparseable timestamp', async () => {
    const servedId = 'A'.repeat(43);
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          {
            ...record,
            id: 's',
            created_at: 'not-a-timestamp',
            media: [
              // Served-media route (no caption → the default content alt).
              { kind: 'image', url: `/api/interactions/media/${servedId}` },
              // Whitespace-only caption falls back the same way.
              { kind: 'image', url: 'https://cdn.example/pic.png', caption: '   ' },
              // A caption-less link labels itself with its url.
              { kind: 'link', url: 'https://docs.example/page' },
            ],
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const images = await screen.findAllByRole('img', { name: 'Attached image' });
    expect(images).toHaveLength(2);
    const link = screen.getByTestId('notification-media-link');
    expect(within(link).getByText('https://docs.example/page')).toBeInTheDocument();
    // An unparseable stored timestamp renders raw rather than "Invalid Date".
    expect(screen.getByText(/not-a-timestamp/)).toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
  });

  it('renders a stored template block', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          {
            ...record,
            id: 't',
            template: { name: 'status_update', language: 'en', parameters: null },
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const template = await screen.findByTestId('notification-template');
    expect(within(template).getByText('status_update')).toBeInTheDocument();
    expect(within(template).getByText('en')).toBeInTheDocument();
  });

  it('renders a template with opaque parameters without exposing their values', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          {
            ...record,
            id: 'tp',
            template: { name: 'welcome', language: 'he', parameters: { body: ['A-42', 'sent'] } },
          },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const template = await screen.findByTestId('notification-template');
    expect(within(template).getByText('welcome')).toBeInTheDocument();
    expect(within(template).queryByText(/A-42/)).not.toBeInTheDocument();
  });

  it('reveals more with the "Show more" control when the feed exceeds one page', async () => {
    const notifications = Array.from({ length: 25 }, (_unused, index) => ({
      ...record,
      id: `n${String(index)}`,
      message: `Notice ${String(index)}`,
    }));
    const client = stubClient(vi.fn().mockResolvedValue({ notifications }));
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const list = await screen.findByTestId('notifications-list');
    // The first page (20) is shown; the tail waits behind the reveal.
    expect(within(list).getAllByTestId('notification-card')).toHaveLength(20);
    const more = screen.getByRole('button', { name: /Show more \(5\)/ });
    await userEvent.click(more);
    await waitFor(() => {
      expect(within(list).getAllByTestId('notification-card')).toHaveLength(25);
    });
    // Fully revealed — the control is gone.
    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument();
  });

  it('renders the empty state when the feed is empty', async () => {
    const client = stubClient(vi.fn().mockResolvedValue({ notifications: [] }));
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    expect(await screen.findByText('No notifications')).toBeInTheDocument();
    expect(screen.queryByTestId('notifications-list')).not.toBeInTheDocument();
  });

  it("a person's empty page reads the one text of what they read", async () => {
    const client = stubClient(vi.fn().mockResolvedValue({ notifications: [] }));
    renderWithProviders(<NotificationsPage search={{}} />, {
      client,
      projection: scopedProjection({ routes: [{ path: '/api/notifications', methods: ['GET'] }] }),
    });

    expect(
      await screen.findByText(
        'Notifications addressed to you, sent by your things or about them, appear here.',
      ),
    ).toBeInTheDocument();
  });

  it("a key's empty page says that it reads its own acts and runs, not its owner's notifications", async () => {
    const client = stubClient(vi.fn().mockResolvedValue({ notifications: [] }));
    renderWithProviders(<NotificationsPage search={{}} />, {
      client,
      projection: scopedProjection({ user_id: 'key-1', owner_user_id: 'u-test' }),
    });
    expect(
      await screen.findByText(
        "Notifications of this key's own acts and runs appear here. Its owner's appear only where the owner is an administrator.",
      ),
    ).toBeInTheDocument();
  });

  it("an administrator's empty page also names the deployment's records once the role resolves", async () => {
    // Drive `getMe` through a deferred and only assert AFTER resolving it to the
    // administrator's projection, so the assertion exercises the ready+administrator
    // branch, not the line shown while the projection loads.
    const client = stubClient(vi.fn().mockResolvedValue({ notifications: [] }));
    const deferred = deferredProjection();
    renderWithProviders(<NotificationsPage search={{}} />, {
      client,
      getMe: () => deferred.promise,
    });

    await act(async () => {
      deferred.resolve(fullProjection());
    });

    expect(
      await screen.findByText(
        "Notifications addressed to you, sent by your things or about them, and the deployment's appear here.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        'Notifications addressed to you, sent by your things or about them, appear here.',
      ),
    ).not.toBeInTheDocument();
  });

  it('names what a record is about in its meta row: a registered kind and name, or a run', async () => {
    const client = stubClient(
      vi.fn().mockResolvedValue({
        notifications: [
          { ...record, id: 'thing', about: { kind: 'preset', name: 'nightly-digest' } },
          { ...record, id: 'run', about: { run: 'Zq3vK8mP2xL9wT4nR7bY1c' } },
          { ...record, id: 'none', about: null },
        ],
      }),
    );
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const metas = await screen.findAllByTestId('notification-meta');
    expect(metas).toHaveLength(3);
    expect(metas[0]).toHaveTextContent('About: preset nightly-digest');
    expect(metas[1]).toHaveTextContent('About: run Zq3vK8mP2xL9wT4nR7bY1c');
    expect(metas[2]).not.toHaveTextContent('About:');
  });

  it('surfaces a loud error state when the feed request rejects', async () => {
    const client = stubClient(vi.fn().mockRejectedValue(new Error('notifications fetch failed')));
    renderWithProviders(<NotificationsPage search={{}} />, { client });

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('notifications fetch failed')).toBeInTheDocument();
  });
});
