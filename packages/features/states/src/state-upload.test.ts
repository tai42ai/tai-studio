/**
 * Focused tests for the states upload hook: kind/name resolution off the parsed
 * document, the state vs state-template PUT shapes, a template's `.jq` file riding the
 * same selection, and the 409 handling — only a state-template clash opens the Replace
 * confirm; a state's 409 surfaces loudly.
 */
import { type ApiClient, ApiError, ApiUnauthorizedError } from '@tai42/api-client';
import { ApiProvider } from '@tai42/studio-sdk';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useStateUpload } from './state-upload';

function wrapper(client: Partial<ApiClient>, onMutationError?: (error: unknown) => void) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    mutationCache: new MutationCache({ onError: onMutationError }),
  });
  return ({ children }: { children: ReactNode }): ReactNode =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(ApiProvider, { value: client as ApiClient }, children),
    );
}

/** A `.json` file whose text is the given document. */
function jsonFile(doc: unknown): File {
  return new File([JSON.stringify(doc)], 'upload.json', { type: 'application/json' });
}

/** A `.jq` file with the given text. */
function jqFile(text: string): File {
  return new File([text], 'upload.jq');
}

/** A synthetic file-input change carrying `files`. */
function fileEvent(...files: File[]): { target: { files: File[]; value: string } } {
  return { target: { files, value: '' } };
}

function setup(client: Partial<ApiClient>, onMutationError?: (error: unknown) => void) {
  const onRefetch = vi.fn().mockResolvedValue(undefined);
  const view = renderHook(() => useStateUpload({ onRefetch }), {
    wrapper: wrapper(client, onMutationError),
  });
  return { view, onRefetch };
}

describe('useStateUpload — kind resolution', () => {
  it('PUTs a state document by its declaration shape and refetches', async () => {
    const putState = vi.fn().mockResolvedValue({ name: 'profile' });
    const { view, onRefetch } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state', name: 'profile', description: 'd' })) as never,
      );
    });
    expect(putState).toHaveBeenCalledWith('profile', expect.objectContaining({ name: 'profile' }));
    expect(onRefetch).toHaveBeenCalled();
    expect(view.result.current.uploadError).toBeNull();
  });

  it('PUTs a state-template document with the replace flag off', async () => {
    const putStateTemplate = vi.fn().mockResolvedValue({ name: 't' });
    const { view } = setup({ putStateTemplate });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state-template', name: 't' })) as never,
      );
    });
    expect(putStateTemplate).toHaveBeenCalledWith('t', expect.anything(), false);
  });

  it('PUTs a state-template document together with its .jq file', async () => {
    const putStateTemplate = vi.fn().mockResolvedValue({ name: 't' });
    const { view, onRefetch } = setup({ putStateTemplate });
    const document = { kind: 'state-template', name: 't' };
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile(document), jqFile('def t_n: 1;')) as never,
      );
    });
    expect(putStateTemplate).toHaveBeenCalledWith('t', { document, jq: 'def t_n: 1;' }, false);
    expect(onRefetch).toHaveBeenCalled();
  });

  it('refuses a .jq file with a state document, sending nothing', async () => {
    const putState = vi.fn();
    const { view } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state', name: 'p' }), jqFile('def p: 1;')) as never,
      );
    });
    expect(view.result.current.uploadError).toBe(
      'A .jq file goes with a state-template document, not a state.',
    );
    expect(putState).not.toHaveBeenCalled();
  });

  it('reports a loud error when the document has no name', async () => {
    const { view } = setup({});
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind: 'state' })) as never);
    });
    expect(view.result.current.uploadError).toMatch(/no `name`/);
  });

  it('reports a loud error when the document has no recognised kind', async () => {
    const { view } = setup({});
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ name: 'x' })) as never);
    });
    expect(view.result.current.uploadError).toMatch(/no `kind`/);
  });
});

describe('useStateUpload — 401 handling', () => {
  it.each([
    ['state', 'putState'],
    ['state-template', 'putStateTemplate'],
  ] as const)('a 401 on a %s upload reaches the mutation cache', async (kind, door) => {
    const refusal = new ApiUnauthorizedError();
    const onMutationError = vi.fn();
    const { view, onRefetch } = setup(
      { [door]: vi.fn().mockRejectedValue(refusal) },
      onMutationError,
    );
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind, name: 'p' })) as never);
    });
    expect(onMutationError.mock.calls.map(([error]) => error as unknown)).toEqual([refusal]);
    expect(view.result.current.uploadError).toBe('unauthorized');
    expect(onRefetch).not.toHaveBeenCalled();
  });
});

describe('useStateUpload — 409 handling', () => {
  it('opens a Replace confirm on a state-template 409', async () => {
    const putStateTemplate = vi.fn().mockRejectedValue(new ApiError('exists', 409));
    const getStateTemplate = vi.fn().mockResolvedValue({ document: {}, jq: 'def old: 1;' });
    const { view } = setup({ putStateTemplate, getStateTemplate });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state-template', name: 't' })) as never,
      );
    });
    expect(view.result.current.pendingReplace).toEqual({
      name: 't',
      document: { kind: 'state-template', name: 't' },
      jq: undefined,
      storedJq: true,
    });
    expect(view.result.current.uploadError).toBeNull();
  });

  it('surfaces a failed read of the stored template inline and opens no confirm', async () => {
    const putStateTemplate = vi.fn().mockRejectedValue(new ApiError('exists', 409));
    const getStateTemplate = vi.fn().mockRejectedValue(new Error('store offline'));
    const { view } = setup({ putStateTemplate, getStateTemplate });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state-template', name: 't' })) as never,
      );
    });
    expect(view.result.current.pendingReplace).toBeNull();
    expect(view.result.current.uploadError).toBe(
      "Could not read the stored template 't': store offline",
    );
  });

  it('a confirmed replace sends the jq choice, clears the confirm and refetches', async () => {
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('exists', 409))
      .mockResolvedValueOnce({ name: 't' });
    const getStateTemplate = vi.fn().mockResolvedValue({ document: {}, jq: 'def old: 1;' });
    const { view, onRefetch } = setup({ putStateTemplate, getStateTemplate });
    const document = { kind: 'state-template', name: 't' };
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile(document)) as never);
    });
    const pending = view.result.current.pendingReplace;
    if (pending === null) throw new Error('no pending replace');
    await act(async () => {
      await view.result.current.replaceTemplate(pending, null);
    });
    expect(putStateTemplate).toHaveBeenLastCalledWith('t', { document, jq: null }, true);
    expect(view.result.current.pendingReplace).toBeNull();
    expect(onRefetch).toHaveBeenCalled();
  });

  it('surfaces a state 409 loudly (no replace flag for a declaration)', async () => {
    const putState = vi.fn().mockRejectedValue(new ApiError('narrowing over records', 409));
    const { view } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind: 'state', name: 'p' })) as never);
    });
    expect(view.result.current.pendingReplace).toBeNull();
    await waitFor(() => {
      expect(view.result.current.uploadError).toMatch(/narrowing over records/);
    });
  });
});
