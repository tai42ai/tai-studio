/**
 * The two template upload doors over the shared install: the answer of the last replace is
 * dropped by the next upload attempt, whatever its files are, and a replace refreshes every
 * view of every attached state.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { ApiProvider } from '@tai42/studio-sdk';
import { unheldLineEnds } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { seedSchemaViews } from './schema-views-fixtures';
import { useStateUpload } from './state-upload';
import { useTemplateUpload } from './useTemplateUpload';

const TEMPLATE = JSON.stringify({ kind: 'state-template', name: 'notes', schema: {} });

const doors = [
  { door: 'states list', useDoor: () => useStateUpload(unheldLineEnds) },
  { door: 'template catalog', useDoor: () => useTemplateUpload(unheldLineEnds) },
];

function renderDoor(useDoor: (typeof doors)[number]['useDoor'], over: Partial<ApiClient> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = {
    putStateTemplate: vi
      .fn()
      .mockRejectedValueOnce(new ApiError('exists', 409))
      .mockResolvedValueOnce({ name: 'notes', version: 3, migrated: 2 }),
    getStateTemplate: vi.fn().mockResolvedValue({ document: {}, jq: null }),
    ...over,
  } as Partial<ApiClient> as ApiClient;
  const { result } = renderHook(useDoor, {
    wrapper: ({ children }: { children: ReactNode }): ReactNode =>
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(ApiProvider, { value: client }, children),
      ),
  });
  const upload = (text: string) =>
    act(() =>
      result.current.onFile({
        target: { files: [new File([text], 'upload.json')], value: '' },
      } as never),
    );
  const replace = async (): Promise<void> => {
    await upload(TEMPLATE);
    const pending = result.current.pendingReplace;
    if (pending === null) throw new Error('no pending replace');
    await act(() => result.current.replaceTemplate(pending, undefined, { program: 'del(.draft)' }));
  };
  return { result, queryClient, upload, replace };
}

describe.each(doors)('a template replace from the $door', ({ useDoor }) => {
  it.each([
    ['is not JSON', 'not json'],
    ['has no name', '{}'],
  ])('its answer is dropped by a next file that %s', async (_case, text) => {
    const { result, upload, replace } = renderDoor(useDoor);
    await replace();
    expect(result.current.installed).toMatchObject({ version: 3, migrated: 2 });
    await upload(text);
    expect(result.current.uploadError).not.toBeNull();
    expect(result.current.installed).toBeNull();
  });

  it('refreshes every view of the attached states', async () => {
    const { queryClient, replace } = renderDoor(useDoor);
    const notRefreshed = seedSchemaViews(queryClient, 'profile');
    await replace();
    expect(notRefreshed()).toEqual([]);
  });
});

describe('a state upload from the states list', () => {
  const STATE = JSON.stringify({ kind: 'state', name: 'profile' });

  it.each([
    ['refused', vi.fn().mockRejectedValue(new ApiError('narrowing over records', 409))],
    ['saved', vi.fn().mockResolvedValue({ name: 'profile' })],
  ])('drops the last replace answer when it is %s', async (_case, putState) => {
    const { result, upload, replace } = renderDoor(() => useStateUpload(unheldLineEnds), {
      putState,
    });
    await replace();
    expect(result.current.installed).not.toBeNull();
    await upload(STATE);
    expect(putState).toHaveBeenCalledTimes(1);
    expect(result.current.installed).toBeNull();
  });

  it('refreshes every view of the state it declares', async () => {
    const { queryClient, upload } = renderDoor(() => useStateUpload(unheldLineEnds), {
      putState: vi.fn().mockResolvedValue({ name: 'profile' }),
    });
    const notRefreshed = seedSchemaViews(queryClient, 'profile');
    await upload(STATE);
    expect(notRefreshed()).toEqual([]);
  });
});
