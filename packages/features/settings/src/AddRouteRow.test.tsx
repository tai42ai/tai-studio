/** A scope's "Add route" while its own add runs, and while another row's add does. */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { unheldLineEnds } from '@tai42/test-support';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { ScopesMapper } from './ScopesMapper';
import { renderWithProviders } from './test-utils';

function addButton(scopeId: string): HTMLElement {
  const zone = document.querySelector<HTMLElement>(`[data-zone="zone-scope-${scopeId}"]`);
  if (zone === null) throw new Error(`zone of ${scopeId} not rendered`);
  return within(zone).getByRole('button', { name: 'Add route' });
}

it('keeps the focus on the pressed "Add route" while it runs, and adds once', async () => {
  const user = userEvent.setup();
  const add = deferred<never>();
  const addUrlToScope = vi.fn(() => add.promise);
  const client: Partial<Record<keyof ApiClient, unknown>> = {
    listAuthRoutes: vi.fn(() => Promise.resolve([])),
    listPublicRoutes: vi.fn(() => Promise.resolve([])),
    listSubMcp: vi.fn(() => Promise.resolve({})),
    addUrlToScope,
  };
  renderWithProviders(
    <ScopesMapper
      lineEnds={unheldLineEnds}
      scopes={{ '/a': 's1', '/b': 's2' }}
      readOnly={false}
      publicId="public"
    />,
    { client: client as unknown as ApiClient },
  );
  await user.type(await screen.findByLabelText('Add route to s1'), '/x');
  const pressed = addButton('s1');
  const other = addButton('s2');
  pressed.focus();
  await user.keyboard('{Enter}');
  expect(addUrlToScope).toHaveBeenCalledTimes(1);

  expect(pressed).not.toHaveAttribute('disabled');
  expect(pressed).toHaveAttribute('aria-disabled', 'true');
  expect(pressed).toHaveAccessibleName('Saving…');
  expect(pressed).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(addUrlToScope).toHaveBeenCalledTimes(1);
  expect(other).toBeDisabled();
  expect(other).toHaveAccessibleName('Add route');

  await act(async () => {
    add.reject(new ApiError('refused', 400));
    await add.promise.catch(() => undefined);
  });
  expect(await screen.findByText('refused')).toBeInTheDocument();
  expect(addButton('s1')).toBe(pressed);
  expect(pressed).toBeEnabled();
  expect(pressed).toHaveFocus();
  expect(other).toBeEnabled();
});
