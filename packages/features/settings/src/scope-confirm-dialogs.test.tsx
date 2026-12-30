import { type ApiClient, ApiError } from '@tai42/api-client';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { authRoutesKey, publicRoutesKey, scopesKey, tokensPayloadKey } from './keys';
import {
  DeleteScopeDialog,
  PinPublicDialog,
  RemoveLastUrlDialog,
  UnpinPublicDialog,
} from './scope-confirm-dialogs';
import { renderWithProviders } from './test-utils';

type Stub = Partial<Record<keyof ApiClient, unknown>>;
function stubClient(methods: Stub): ApiClient {
  return methods as unknown as ApiClient;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PinPublicDialog', () => {
  it('states the enforcement effect and closes once pinned', async () => {
    const user = userEvent.setup();
    const pinRoutePublic = vi
      .fn()
      .mockResolvedValue({ url: '/c', emptied_scope: null, rewritten_keys: 0 });
    const onClose = vi.fn();
    renderWithProviders(
      <PinPublicDialog
        body={{ url: '/c' }}
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onClose={onClose}
      />,
      {
        client: stubClient({ pinRoutePublic }),
      },
    );

    expect(screen.getByText(/without API-key authentication/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pin public' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it.each([
    [{ url: '/c' }],
    [{ url: '/app/y', pattern: '^/app/y/.*$' }],
    [{ url: '/a', keep_pattern: true }],
  ])('sends the body it is given: %o', async (body) => {
    const user = userEvent.setup();
    const pinRoutePublic = vi
      .fn()
      .mockResolvedValue({ url: body.url, emptied_scope: null, rewritten_keys: 0 });
    renderWithProviders(
      <PinPublicDialog body={body} onFailed={vi.fn()} onNoted={vi.fn()} onClose={vi.fn()} />,
      {
        client: stubClient({ pinRoutePublic }),
      },
    );

    await user.click(screen.getByRole('button', { name: 'Pin public' }));
    await waitFor(() => {
      expect(pinRoutePublic).toHaveBeenCalledWith(body);
    });
  });

  it.each([
    [
      'notes the scope the pin emptied',
      { url: '/c', emptied_scope: 's1', rewritten_keys: 1 },
      [
        [
          {
            scope: 'pin route public',
            lines: ["Scope 's1' has no address left and was removed from 1 key(s)."],
          },
        ],
      ],
    ],
    [
      'notes nothing where it emptied none',
      { url: '/c', emptied_scope: null, rewritten_keys: 0 },
      [],
    ],
  ])('%s, and reads the API keys again', async (_c, answer, noted) => {
    const user = userEvent.setup();
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const onNoted = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(
      <PinPublicDialog
        body={{ url: '/c' }}
        onFailed={vi.fn()}
        onNoted={onNoted}
        onClose={onClose}
      />,
      {
        client: stubClient({ pinRoutePublic: vi.fn().mockResolvedValue(answer) }),
        queryClient,
      },
    );
    await user.click(screen.getByRole('button', { name: 'Pin public' }));
    await waitFor(() => {
      expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(
        tokensPayloadKey,
      );
    });
    expect(onNoted.mock.calls).toEqual(noted);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not pin when cancelled', async () => {
    const user = userEvent.setup();
    const pinRoutePublic = vi.fn();
    renderWithProviders(
      <PinPublicDialog
        body={{ url: '/c' }}
        onFailed={vi.fn()}
        onNoted={vi.fn()}
        onClose={vi.fn()}
      />,
      {
        client: stubClient({ pinRoutePublic }),
      },
    );

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(pinRoutePublic).not.toHaveBeenCalled();
  });
});

describe('UnpinPublicDialog', () => {
  it('unpins on confirm', async () => {
    const user = userEvent.setup();
    const unpinPublicRoute = vi.fn().mockResolvedValue({ url: '/c' });
    renderWithProviders(<UnpinPublicDialog url="/c" onFailed={vi.fn()} onClose={vi.fn()} />, {
      client: stubClient({ unpinPublicRoute }),
    });

    await user.click(screen.getByRole('button', { name: 'Unpin' }));
    await waitFor(() => {
      expect(unpinPublicRoute).toHaveBeenCalledWith('/c');
    });
  });

  it('surfaces a 404 (already unpinned) VERBATIM', async () => {
    const user = userEvent.setup();
    const unpinPublicRoute = vi
      .fn()
      .mockRejectedValue(new ApiError("url is not pinned public: '/c'", 404));
    renderWithProviders(<UnpinPublicDialog url="/c" onFailed={vi.fn()} onClose={vi.fn()} />, {
      client: stubClient({ unpinPublicRoute }),
    });

    await user.click(screen.getByRole('button', { name: 'Unpin' }));
    expect(await screen.findByText("url is not pinned public: '/c'")).toBeInTheDocument();
  });
});

describe('a refused write', () => {
  const refused = () => vi.fn().mockRejectedValue(new ApiError('bad gateway', 502));
  const ends = { onFailed: vi.fn(), onClose: vi.fn() };
  const LISTS = [scopesKey, authRoutesKey, publicRoutesKey];

  it.each([
    [
      'pin',
      'Pin public',
      'pinRoutePublic',
      <PinPublicDialog key="d" body={{ url: '/c' }} onNoted={vi.fn()} {...ends} />,
      [...LISTS, tokensPayloadKey],
    ],
    ['unpin', 'Unpin', 'unpinPublicRoute', <UnpinPublicDialog key="d" url="/c" {...ends} />, LISTS],
    [
      'last-url removal',
      'Remove URL',
      'removeUrlFromScope',
      <RemoveLastUrlDialog key="d" scopeId="s1" url="/c" {...ends} />,
      [...LISTS, tokensPayloadKey],
    ],
    [
      'scope delete',
      'Delete scope',
      'removeScope',
      <DeleteScopeDialog key="d" scopeId="s1" itemCount={1} {...ends} />,
      [...LISTS, tokensPayloadKey],
    ],
  ])(
    'of a %s reads the route lists again, the confirm staying open',
    async (_c, confirm, method, dialog, keys) => {
      const user = userEvent.setup();
      const queryClient = new QueryClient();
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
      renderWithProviders(dialog, { client: stubClient({ [method]: refused() }), queryClient });
      await user.click(screen.getByRole('button', { name: confirm }));
      expect(await screen.findByText('bad gateway')).toBeInTheDocument();
      expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(keys);
      expect(ends.onClose).not.toHaveBeenCalled();
    },
  );
});

describe('confirm dialog copy states the cascade', () => {
  it('DeleteScopeDialog names the key-policy rewrite', () => {
    renderWithProviders(
      <DeleteScopeDialog scopeId="s1" itemCount={3} onFailed={vi.fn()} onClose={vi.fn()} />,
      {
        client: stubClient({}),
      },
    );
    expect(screen.getByText(/removes the scope from every API key/)).toBeInTheDocument();
    expect(screen.getByText(/3 items/)).toBeInTheDocument();
  });

  it('RemoveLastUrlDialog names the key-policy rewrite', () => {
    renderWithProviders(
      <RemoveLastUrlDialog scopeId="s1" url="/a" onFailed={vi.fn()} onClose={vi.fn()} />,
      {
        client: stubClient({}),
      },
    );
    expect(screen.getByText(/stripped from every API key/)).toBeInTheDocument();
  });
});
