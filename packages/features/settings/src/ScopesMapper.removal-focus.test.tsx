/**
 * Where the focus stands around what leaves the mapper: a chip's remove button through its
 * write, a discarded pending scope, and a chip moved to another scope.
 */
import type { ApiClient } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { unheldLineEnds } from '@tai42/test-support';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

import { ScopesMapper } from './ScopesMapper';
import { renderWithProviders } from './test-utils';

const SCOPES = { '/a': 's1', '/b': 's1' };

/** The mapper over scopes the test re-reads, as its host does once a write has landed. */
function renderMapper(client: Partial<Record<keyof ApiClient, unknown>> = {}) {
  let show: (scopes: Record<string, string>) => void = () => undefined;
  function Host() {
    const [scopes, setScopes] = useState<Record<string, string>>(SCOPES);
    show = setScopes;
    return (
      <ScopesMapper lineEnds={unheldLineEnds} scopes={scopes} readOnly={false} publicId="public" />
    );
  }
  renderWithProviders(<Host />, {
    client: {
      listAuthRoutes: () => Promise.resolve([]),
      listPublicRoutes: () => Promise.resolve([]),
      listSubMcp: () => Promise.resolve({}),
      ...client,
    } as unknown as ApiClient,
  });
  return {
    show: (scopes: Record<string, string>) => {
      act(() => {
        show(scopes);
      });
    },
  };
}

it('keeps the focus on "Remove URL" while its write runs, then in its zone', async () => {
  const user = userEvent.setup();
  const write = deferred<{ url: string }>();
  const removeUrlFromScope = vi.fn(() => write.promise);
  const { show } = renderMapper({ removeUrlFromScope });
  const remove = await screen.findByRole('button', { name: 'Remove URL /a' });
  remove.focus();
  await user.keyboard('{Enter}');

  await waitFor(() => {
    expect(remove).toHaveAttribute('aria-disabled', 'true');
  });
  expect(remove).toBeInTheDocument();
  expect(remove).toHaveFocus();
  expect(remove).not.toHaveAttribute('disabled');
  await user.keyboard('{Enter}');
  expect(removeUrlFromScope).toHaveBeenCalledOnce();

  write.resolve({ url: '/a' });
  await waitFor(() => {
    expect(remove).not.toHaveAttribute('aria-disabled');
  });
  show({ '/b': 's1' });
  await waitFor(() => {
    expect(remove).not.toBeInTheDocument();
  });
  expect(screen.getByRole('group', { name: /s1/ })).toContainElement(
    document.activeElement as HTMLElement,
  );
});

it('leaves "Remove URL" focused and free after a refusal', async () => {
  const user = userEvent.setup();
  const write = deferred<{ url: string }>();
  renderMapper({ removeUrlFromScope: () => write.promise });
  const remove = await screen.findByRole('button', { name: 'Remove URL /a' });
  remove.focus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('status', { name: 'Saving' })).toBeInTheDocument();
  write.reject(new Error('refused'));

  expect(await screen.findByText('refused')).toBeInTheDocument();
  expect(remove).toBeInTheDocument();
  expect(remove).toHaveFocus();
  expect(remove).toBeEnabled();
  expect(remove).not.toHaveAttribute('aria-disabled');
});

it('keeps the focus in the page as each pending scope is discarded', async () => {
  const user = userEvent.setup();
  renderMapper();
  for (const scope of ['s2', 's3']) {
    await user.type(await screen.findByLabelText('New scope name'), scope);
    await user.click(screen.getByRole('button', { name: 'Add scope' }));
  }
  for (const name of ['Discard pending scope s3', 'Discard pending scope s2']) {
    screen.getByRole('button', { name }).focus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name })).toBeNull();
    expect(document.body).not.toHaveFocus();
  }
});

it('keeps the focus in the zone a chip leaves with the focus on its drag handle', async () => {
  const { show } = renderMapper();
  const handle = await screen.findByRole('button', { name: '/a' });
  handle.focus();
  show({ '/a': 's2', '/b': 's1' });

  await waitFor(() => {
    expect(handle).not.toBeInTheDocument();
  });
  expect(document.body).not.toHaveFocus();
  expect(screen.getByRole('group', { name: /s1/ })).toContainElement(
    document.activeElement as HTMLElement,
  );
});
