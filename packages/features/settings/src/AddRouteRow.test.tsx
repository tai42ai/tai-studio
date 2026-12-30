/** A scope's "Add route" while its own add runs, and while another row's add does. */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { heldWrite, unheldLineEnds } from '@tai42/test-support';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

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

describe('the route of an add', () => {
  async function pressAdd() {
    const user = userEvent.setup();
    const add = heldWrite();
    const client: Partial<Record<keyof ApiClient, unknown>> = {
      listAuthRoutes: vi.fn(() => Promise.resolve([])),
      listPublicRoutes: vi.fn(() => Promise.resolve([])),
      listSubMcp: vi.fn(() => Promise.resolve({})),
      addUrlToScope: add.write,
    };
    renderWithProviders(
      <ScopesMapper
        lineEnds={unheldLineEnds}
        scopes={{ '/a': 's1' }}
        readOnly={false}
        publicId="public"
      />,
      { client: client as unknown as ApiClient },
    );
    await user.type(await screen.findByLabelText('Add route to s1'), '/x');
    await user.click(screen.getByRole('checkbox', { name: 'Dynamic pattern' }));
    await user.type(screen.getByLabelText('Pattern (regex) for route added to s1'), '^/x/');
    await user.click(addButton('s1'));
    return { user, add };
  }

  it('stands in the row after a refusal, to be corrected and sent again', async () => {
    const { user, add } = await pressAdd();
    await add.refuse(new ApiError('refused', 400));
    expect(screen.getByText('refused')).toBeInTheDocument();
    expect(screen.getByLabelText('Pattern (regex) for route added to s1')).toBeValid();
    expect(screen.getByLabelText('Add route to s1')).toHaveValue('/x');
    expect(screen.getByRole('checkbox', { name: 'Dynamic pattern' })).toBeChecked();
    expect(screen.getByLabelText('Pattern (regex) for route added to s1')).toHaveValue('^/x/');

    await user.type(screen.getByLabelText('Add route to s1'), 'y');
    await user.click(addButton('s1'));
    expect(add.write).toHaveBeenLastCalledWith({ scope_id: 's1', url: '/xy', pattern: '^/x/' });
  });

  describe('refused for its pattern', () => {
    const REFUSAL = "pattern '^/x/' does not compile: missing )";
    const refusal = new ApiError(REFUSAL, 400, undefined, undefined, {
      error: REFUSAL,
      field: 'pattern',
    });

    async function pressRefusedAdd() {
      const { user, add } = await pressAdd();
      await add.refuse(refusal);
      const pattern = screen.getByLabelText('Pattern (regex) for route added to s1');
      return { user, add, pattern };
    }

    it('stands as typed, the refusal said once, under the pattern', async () => {
      const { pattern } = await pressRefusedAdd();
      expect(screen.getAllByText(REFUSAL)).toHaveLength(1);
      expect(pattern).toHaveAccessibleDescription(REFUSAL);
      expect(pattern).toBeInvalid();
      expect(pattern).toHaveValue('^/x/');
      expect(screen.getByLabelText('Add route to s1')).toHaveValue('/x');
      expect(screen.getByRole('checkbox', { name: 'Dynamic pattern' })).toBeChecked();
      expect(addButton('s1')).toBeEnabled();
      expect(addButton('s1')).toHaveFocus();
    });

    it('drops the refusal when the pattern is typed in', async () => {
      const { user, pattern } = await pressRefusedAdd();
      await user.type(pattern, '.');
      expect(screen.queryByText(REFUSAL)).toBeNull();
      expect(pattern).toBeValid();
    });

    it('drops the refusal when the row is sent again', async () => {
      const { user, add } = await pressRefusedAdd();
      await user.click(addButton('s1'));
      expect(add.write).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(REFUSAL)).toBeNull();
    });
  });

  it('leaves the row once it is added', async () => {
    const { add } = await pressAdd();
    expect(screen.getByLabelText('Add route to s1')).toHaveValue('/x');
    await add.land({ scope_id: 's1', url: '/x', emptied_scope: null, rewritten_keys: 0 });
    expect(screen.getByLabelText('Add route to s1')).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'Dynamic pattern' })).not.toBeChecked();
    expect(addButton('s1')).toBeEnabled();
  });

  it('leaves no pattern behind for the next route', async () => {
    const { user, add } = await pressAdd();
    await add.land({ scope_id: 's1', url: '/x', emptied_scope: null, rewritten_keys: 0 });
    await user.click(screen.getByRole('checkbox', { name: 'Dynamic pattern' }));
    expect(screen.getByLabelText('Pattern (regex) for route added to s1')).toHaveValue('');
  });
});
